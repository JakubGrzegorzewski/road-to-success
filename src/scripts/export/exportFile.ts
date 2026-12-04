import * as Y from 'yjs'
import { countRecords, docSchemaVersion, getDoc, getMaps, IMPORT_ORIGIN, readNumber, readReport, readString, SCHEMA_VERSION, type RecordCounts } from '@/scripts/store/doc'
import { storeReady } from '@/scripts/store/persistence'
import { collectAttachmentHashes, collectTaskExtras, readTaskRequirementIds } from '@/scripts/database/Task'
import { getFile, putFile } from '@/scripts/files/fileStore'
import { isSha256Hex } from '@/scripts/files/hash'
import { Rank } from '@/scripts/database/Rank'
import { Requirement } from '@/scripts/database/Requirement'
import { isCommentVisible, readComment } from '@/scripts/database/Comment'
import type { IComment } from '@/scripts/interfaces'

/**
 * `.rts` backup file:
 *   bytes 0..5   magic "RTSDOC"
 *   byte  6      container format version (1 or 2)
 *   bytes 7..10  header length (uint32, little endian)
 *   header       UTF-8 JSON {@link RtsHeader}
 * version 1:
 *   rest         Yjs update = Y.encodeStateAsUpdate(doc)
 * version 2 (written only when there are attachment files, so older apps can still read
 * backups without them):
 *   uint32       update length, then the Yjs update
 *   uint32       number of files, then for each: uint32 meta length, meta JSON {hash, type, size}, bytes
 *
 * Importing is Y.applyUpdate, which merges: it is commutative and idempotent, so importing the
 * same file twice is harmless and importing a file from another device IS a synchronisation.
 * Files are stored by hash, so importing them twice is harmless too.
 */
export const RTS_MAGIC = new Uint8Array([0x52, 0x54, 0x53, 0x44, 0x4f, 0x43]) // "RTSDOC"
export const RTS_FORMAT_VERSION = 1
export const RTS_FORMAT_VERSION_WITH_FILES = 2
export const RTS_EXTENSION = 'rts'
export const RTS_MIME = 'application/octet-stream'

export interface RtsHeader {
    app: 'road-to-success';
    schemaVersion: number;
    appVersion: string;
    exportedAt: string;
    counts: RecordCounts;
    /** Attachment files in the backup (format 2). */
    files?: number;
}

/** An attachment file inside a backup. */
export interface RtsFile {
    hash: string;
    type: string;
    data: Uint8Array;
}

export type RtsErrorCode = 'not-rts' | 'unsupported-format' | 'newer-schema' | 'corrupt'

export class RtsFileError extends Error {
    constructor(
        readonly code: RtsErrorCode,
        message: string,
        readonly details: { schemaVersion?: number } = {},
    ) {
        super(message)
        this.name = 'RtsFileError'
    }
}

const appVersion = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev')

function u32(value: number): Uint8Array {
    const out = new Uint8Array(4)
    new DataView(out.buffer).setUint32(0, value, true)
    return out
}

/** The backup as a list of byte parts (so a large backup can become a Blob without one big copy). */
export function encodeRtsParts(doc: Y.Doc, now = new Date(), files: readonly RtsFile[] = []): Uint8Array[] {
    const update = Y.encodeStateAsUpdate(doc)
    const header: RtsHeader = {
        app: 'road-to-success',
        schemaVersion: docSchemaVersion(doc),
        appVersion: appVersion(),
        exportedAt: now.toISOString(),
        counts: countRecords(doc),
        ...(files.length > 0 ? { files: files.length } : {}),
    }
    const encoder = new TextEncoder()
    const headerBytes = encoder.encode(JSON.stringify(header))
    const version = files.length > 0 ? RTS_FORMAT_VERSION_WITH_FILES : RTS_FORMAT_VERSION
    const parts: Uint8Array[] = [RTS_MAGIC, new Uint8Array([version]), u32(headerBytes.length), headerBytes]
    if (version === RTS_FORMAT_VERSION) return [...parts, update]
    parts.push(u32(update.length), update, u32(files.length))
    for (const file of files) {
        const meta = encoder.encode(JSON.stringify({ hash: file.hash, type: file.type, size: file.data.byteLength }))
        parts.push(u32(meta.length), meta, file.data)
    }
    return parts
}

export function encodeRtsFile(doc: Y.Doc, now = new Date(), files: readonly RtsFile[] = []): Uint8Array {
    const parts = encodeRtsParts(doc, now, files)
    const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0))
    let offset = 0
    for (const part of parts) {
        out.set(part, offset)
        offset += part.byteLength
    }
    return out
}

export function decodeRtsFile(bytes: Uint8Array): { header: RtsHeader; update: Uint8Array; files: RtsFile[] } {
    if (bytes.length < RTS_MAGIC.length + 5 || !RTS_MAGIC.every((b, i) => bytes[i] === b)) {
        throw new RtsFileError('not-rts', 'This is not a Road To Success backup file')
    }
    const version = bytes[RTS_MAGIC.length]
    if (version !== RTS_FORMAT_VERSION && version !== RTS_FORMAT_VERSION_WITH_FILES) {
        throw new RtsFileError('unsupported-format', `Unsupported file format version ${version}`)
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const headerLength = view.getUint32(RTS_MAGIC.length + 1, true)
    const headerStart = RTS_MAGIC.length + 5
    if (headerStart + headerLength > bytes.length) throw new RtsFileError('corrupt', 'Truncated file header')
    let header: RtsHeader
    try {
        header = JSON.parse(new TextDecoder().decode(bytes.subarray(headerStart, headerStart + headerLength))) as RtsHeader
    } catch {
        throw new RtsFileError('corrupt', 'Unreadable file header')
    }
    if (header?.app !== 'road-to-success' || typeof header.schemaVersion !== 'number') {
        throw new RtsFileError('corrupt', 'Invalid file header')
    }
    if (header.schemaVersion > SCHEMA_VERSION) {
        throw new RtsFileError('newer-schema', 'The file was created by a newer version of the app', { schemaVersion: header.schemaVersion })
    }
    let offset = headerStart + headerLength
    if (version === RTS_FORMAT_VERSION) return { header, update: bytes.slice(offset), files: [] }

    const need = (n: number) => {
        if (offset + n > bytes.length) throw new RtsFileError('corrupt', 'Truncated file')
    }
    const readU32 = () => {
        need(4)
        const v = view.getUint32(offset, true)
        offset += 4
        return v
    }
    const updateLength = readU32()
    need(updateLength)
    const update = bytes.slice(offset, offset + updateLength)
    offset += updateLength
    const count = readU32()
    const files: RtsFile[] = []
    for (let i = 0; i < count; i++) {
        const metaLength = readU32()
        need(metaLength)
        let meta: { hash?: unknown; type?: unknown; size?: unknown }
        try {
            meta = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, offset + metaLength)))
        } catch {
            throw new RtsFileError('corrupt', 'Unreadable file entry')
        }
        offset += metaLength
        const size = typeof meta.size === 'number' && Number.isInteger(meta.size) && meta.size >= 0 ? meta.size : -1
        if (!isSha256Hex(meta.hash) || size < 0) throw new RtsFileError('corrupt', 'Invalid file entry')
        need(size)
        files.push({ hash: meta.hash, type: typeof meta.type === 'string' ? meta.type : '', data: bytes.slice(offset, offset + size) })
        offset += size
    }
    return { header, update, files }
}

export interface ImportPreview {
    header: RtsHeader;
    /** Records in the file. */
    incoming: RecordCounts;
    /** Records on this device after merging. */
    after: RecordCounts;
    /** Records on this device before merging. */
    before: RecordCounts;
    /** Attachment files in the backup. */
    files: number;
}

export interface PendingImport {
    preview: ImportPreview;
    update: Uint8Array;
    files: RtsFile[];
}

/**
 * Validates the file and computes what a merge would produce, on a scratch copy of the
 * document (nothing is changed yet).
 */
export async function previewImport(bytes: Uint8Array): Promise<PendingImport> {
    await storeReady()
    const { header, update, files } = decodeRtsFile(bytes)
    const incomingDoc = new Y.Doc()
    try {
        Y.applyUpdate(incomingDoc, update)
    } catch {
        throw new RtsFileError('corrupt', 'The file content is damaged')
    }
    if (docSchemaVersion(incomingDoc) > SCHEMA_VERSION) {
        throw new RtsFileError('newer-schema', 'The file was created by a newer version of the app', { schemaVersion: docSchemaVersion(incomingDoc) })
    }
    const merged = new Y.Doc()
    Y.applyUpdate(merged, Y.encodeStateAsUpdate(getDoc()))
    Y.applyUpdate(merged, update)
    return {
        update,
        files,
        preview: { header, incoming: countRecords(incomingDoc), before: countRecords(getDoc()), after: countRecords(merged), files: files.length },
    }
}

/**
 * Merges a validated update into the local document and stores the backup's files (each checked
 * against its hash; a damaged file is skipped, the rest of the import goes on).
 */
export async function applyImport(update: Uint8Array, files: readonly RtsFile[] = []): Promise<{ filesSkipped: number }> {
    await storeReady()
    let filesSkipped = 0
    for (const file of files) {
        try {
            await putFile(file.data, file.type, file.hash)
        } catch {
            filesSkipped++
        }
    }
    Y.applyUpdate(getDoc(), update, IMPORT_ORIGIN)
    return { filesSkipped }
}

export async function importRtsFile(bytes: Uint8Array): Promise<ImportPreview> {
    const { preview, update, files } = await previewImport(bytes)
    await applyImport(update, files)
    return preview
}

/** Attachment files of the document that are stored on this device (missing ones are skipped). */
export async function collectBackupFiles(doc: Y.Doc = getDoc()): Promise<RtsFile[]> {
    const out: RtsFile[] = []
    for (const hash of collectAttachmentHashes(getMaps(doc))) {
        const file = await getFile(hash)
        if (file) out.push({ hash, type: file.type, data: new Uint8Array(file.data) })
    }
    return out
}

export async function exportRtsFile(now = new Date()): Promise<Blob> {
    await storeReady()
    const parts = encodeRtsParts(getDoc(), now, await collectBackupFiles())
    return new Blob(parts as BlobPart[], { type: RTS_MIME })
}

/** Human-readable snapshot (not importable – use .rts for backups). */
export function buildJsonExport(doc: Y.Doc = getDoc(), now = new Date()) {
    const m = getMaps(doc)
    const extras = collectTaskExtras(m)
    const people: { id: string; fullName: string }[] = []
    m.people.forEach((p, id) => people.push({ id, fullName: readString(p, 'fullName') }))
    const name = (id: string) => people.find((p) => p.id === id)?.fullName ?? null
    const allComments: IComment[] = []
    m.comments.forEach((c, commentId) => {
        const comment = readComment(commentId, c, m)
        if (isCommentVisible(comment, m)) allComments.push(comment)
    })
    allComments.sort((a, b) => a.date.localeCompare(b.date))
    const exportComment = (c: IComment) => ({
        id: c.id,
        author: name(c.authorId) ?? (c.authorName || null),
        date: c.date,
        content: c.content,
        resolved: c.resolved,
        ...(c.editedAt ? { editedAt: c.editedAt } : {}),
        ...(c.resolved && c.resolvedAt ? { resolvedAt: c.resolvedAt, resolvedBy: c.resolvedById ? name(c.resolvedById) : null } : {}),
    })
    const advancements: object[] = []
    m.ranksInProgress.forEach((r, id) => {
        const rankId = readNumber(r, 'rankId')
        const ripComments = allComments.filter((c) => c.rankInProgressId === id)
        const tasks: object[] = []
        m.tasks.forEach((t, taskId) => {
            if (readString(t, 'rankInProgressId') !== id) return
            const comments = ripComments.filter((c) => c.targetType === 'task' && c.targetId === taskId).map(exportComment)
            tasks.push({
                id: taskId,
                order: readNumber(t, 'order'),
                status: readString(t, 'status'),
                content: readString(t, 'content'),
                requirementIds: readTaskRequirementIds(t),
                partIdea: t.get('partIdea') ?? [],
                report: readReport(taskId, doc),
                attachments: (extras.attachments.get(taskId) ?? []).map((a) => ({
                    name: a.name,
                    type: a.type,
                    size: a.size,
                    sha256: a.hash,
                    addedAt: new Date(a.createdAt).toISOString(),
                })),
                previousVersions: (extras.versions.get(taskId) ?? []).map((v) => ({
                    number: v.number,
                    content: v.content,
                    requirementIds: v.requirementIds,
                    partIdea: v.partIdea,
                    replacedAt: new Date(v.replacedAt).toISOString(),
                    reason: v.reason,
                    changedBy: v.changedByName ?? null,
                })),
                comments,
            })
        })
        tasks.sort((a, b) => (a as { order: number }).order - (b as { order: number }).order)
        const requirements = Requirement.findByRankId(rankId)
            .map((req) => ({
                id: req.id,
                number: req.number,
                comments: ripComments.filter((c) => c.targetType === 'requirement' && c.targetId === String(req.id)).map(exportComment),
            }))
            .filter((req) => req.comments.length > 0)
        advancements.push({
            id,
            rankId,
            rank: Rank.find(rankId)?.fullName ?? null,
            mentee: name(readString(r, 'personId')),
            mentor: name(readString(r, 'mentorId')),
            createdAt: new Date(readNumber(r, 'createdAt')).toISOString(),
            openedAt: readNumber(r, 'openedAt') > 0 ? new Date(readNumber(r, 'openedAt')).toISOString() : null,
            comments: ripComments.filter((c) => c.targetType === 'advancement').map(exportComment),
            requirements,
            tasks,
        })
    })
    return {
        format: 'road-to-success/json',
        schemaVersion: docSchemaVersion(doc),
        appVersion: appVersion(),
        exportedAt: now.toISOString(),
        people,
        advancements,
    }
}

export async function exportJsonFile(now = new Date()): Promise<Blob> {
    await storeReady()
    return new Blob([JSON.stringify(buildJsonExport(getDoc(), now), null, 2)], { type: 'application/json' })
}

export function exportFileName(extension: string, now = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `road-to-success-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.${extension}`
}
