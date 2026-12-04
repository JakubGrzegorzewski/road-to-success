import type * as Y from 'yjs'
import type { IAttachment } from '@/scripts/interfaces'
import { collectAttachmentHashes, Task } from '@/scripts/database/Task'
import { getMaps } from '@/scripts/store/doc'
import { deleteFile, fileIndex, onFileChange, putFile } from './fileStore'
import { prepareFile, PrepareFileError } from './prepareFile'

export interface AddFilesResult {
    added: IAttachment[];
    failed: PrepareFileError[];
}

/** Picked files → stored on this device → attached to the task's report (metadata syncs). */
export async function addFilesToTask(taskId: string, files: readonly File[]): Promise<AddFilesResult> {
    const result: AddFilesResult = { added: [], failed: [] }
    for (const file of files) {
        try {
            const prepared = await prepareFile(file)
            const hash = await putFile(prepared.bytes, prepared.type)
            justStored.set(hash, Date.now())
            result.added.push(
                await Task.addAttachment(taskId, {
                    name: prepared.name,
                    type: prepared.type,
                    size: prepared.bytes.byteLength,
                    hash,
                    ...(prepared.width && prepared.height ? { width: prepared.width, height: prepared.height } : {}),
                }),
            )
        } catch (e) {
            result.failed.push(e instanceof PrepareFileError ? e : new PrepareFileError('unreadable', file.name))
        }
    }
    return result
}

/** Hashes referenced in the document whose bytes are not on this device yet. */
export function missingFileHashes(doc?: Y.Doc): string[] {
    return [...collectAttachmentHashes(doc ? getMaps(doc) : undefined)].filter((h) => !fileIndex.hashes.has(h))
}

// ---------------------------------------------------------------- clean-up

/** Files stored a moment ago whose attachment may not be in the document yet. */
const justStored = new Map<string, number>()
const GRACE_MS = 30_000

/**
 * Deletes a file from this device when the last attachment using it disappears from the
 * document (deleted here, on another device, or with its task/advancement). Files that were
 * never referenced while the app ran (e.g. a copy kept from before joining a room) are left alone.
 */
export function startAttachmentJanitor(doc: Y.Doc, delayMs = 1_000, graceMs = GRACE_MS): () => void {
    const maps = getMaps(doc)
    let referenced = collectAttachmentHashes(maps)
    let timer: ReturnType<typeof setTimeout> | undefined

    const sweep = () => {
        timer = undefined
        const now = collectAttachmentHashes(maps)
        const t = Date.now()
        for (const [hash, at] of justStored) if (t - at >= graceMs) justStored.delete(hash)
        for (const hash of referenced) {
            if (!now.has(hash) && !justStored.has(hash) && fileIndex.hashes.has(hash)) void deleteFile(hash).catch(() => undefined)
        }
        referenced = now
    }
    const schedule = () => {
        if (timer === undefined) timer = setTimeout(sweep, delayMs)
    }
    maps.attachments.observe(schedule)
    maps.tasks.observe(schedule)
    maps.ranksInProgress.observe(schedule)
    const off = onFileChange((hash, present) => {
        if (present) justStored.set(hash, Date.now())
    })
    return () => {
        maps.attachments.unobserve(schedule)
        maps.tasks.unobserve(schedule)
        maps.ranksInProgress.unobserve(schedule)
        off()
        if (timer !== undefined) clearTimeout(timer)
    }
}

export function formatFileSize(bytes: number, locale = 'pl-PL'): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ['kB', 'MB', 'GB']
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit++
    }
    return `${value.toLocaleString(locale, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`
}
