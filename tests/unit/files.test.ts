import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { Task } from '@/scripts/database/Task'
import { eventBus, ITypesEnum } from '@/scripts/eventBus'
import { startEventBridge } from '@/scripts/store/events'
import { __resetFileStore, deleteFile, fileIndex, fileUrl, getFile, hasFile, initFileStore, putFile } from '@/scripts/files/fileStore'
import { sha256Hex } from '@/scripts/files/hash'
import { missingFileHashes, startAttachmentJanitor } from '@/scripts/files/attachments'
import { attachmentKind, prepareFile, withExtension } from '@/scripts/files/prepareFile'
import { decodeRtsFile, encodeRtsFile, importRtsFile, previewImport, RTS_FORMAT_VERSION, RTS_FORMAT_VERSION_WITH_FILES, collectBackupFiles } from '@/scripts/export/exportFile'
import { freshDoc, seedAdvancement } from './helpers'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const bytes = (text: string) => new TextEncoder().encode(text)

async function clearFiles() {
    __resetFileStore()
    await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('road-to-success-files')
        req.onsuccess = req.onerror = req.onblocked = () => resolve()
    })
}

describe('file store', () => {
    beforeEach(clearFiles)

    it('stores files by SHA-256 and keeps one copy of identical files', async () => {
        const data = bytes('%PDF-1.4 konspekt')
        const hash = await putFile(data, 'application/pdf')
        expect(hash).toBe(await sha256Hex(data))
        expect(hash).toMatch(/^[0-9a-f]{64}$/)
        expect(await putFile(data.slice(), 'application/pdf')).toBe(hash)
        expect(await hasFile(hash)).toBe(true)
        const stored = await getFile(hash)
        expect(stored).toMatchObject({ hash, type: 'application/pdf', size: data.byteLength })
        expect(new Uint8Array(stored!.data)).toEqual(data)

        // survives a reload of the page (index rebuilt from IndexedDB)
        __resetFileStore()
        await initFileStore()
        expect(fileIndex.hashes.has(hash)).toBe(true)

        await deleteFile(hash)
        expect(await hasFile(hash)).toBe(false)
        expect(await getFile(hash)).toBeUndefined()
    })

    it('shares one preview URL between simultaneous readers and renews it after re-adding a file', async () => {
        const data = bytes('zdjęcie')
        const hash = await putFile(data, 'image/jpeg')
        const [first, second] = await Promise.all([fileUrl(hash), fileUrl(hash)])
        expect(first).toMatch(/^blob:/)
        expect(second).toBe(first)
        await deleteFile(hash)
        expect(await fileUrl(hash)).toBeNull()
        await putFile(data, 'image/jpeg')
        const renewed = await fileUrl(hash)
        expect(renewed).toMatch(/^blob:/)
        expect(renewed).not.toBe(first)
    })

    it('refuses bytes that do not match the expected hash', async () => {
        await expect(putFile(bytes('podmienione'), 'image/jpeg', 'f'.repeat(64))).rejects.toThrow('does not match')
        expect(fileIndex.hashes.size).toBe(0)
    })

    it('recognises photos and PDFs', () => {
        expect(attachmentKind('application/pdf')).toBe('pdf')
        expect(attachmentKind('', 'Konspekt.PDF')).toBe('pdf')
        expect(attachmentKind('image/heic')).toBe('image')
        expect(attachmentKind('', 'IMG_0001.HEIC')).toBe('image')
        expect(attachmentKind('application/msword', 'plan.doc')).toBeNull()
        expect(withExtension('IMG_0001.HEIC', 'jpg')).toBe('IMG_0001.jpg')
    })

    it('stores file names in composed form (macOS gives "a" + combining ogonek)', async () => {
        const prepared = await prepareFile(new File([bytes('%PDF-1.4')], 'Zała\u0328cznik 8.pdf', { type: 'application/pdf' }))
        expect(prepared.name).toBe('Załącznik 8.pdf')
    })
})

describe('attachments and the document', () => {
    beforeEach(clearFiles)
    let stop: (() => void) | undefined
    afterEach(() => stop?.())

    it('lists files referenced in the document but missing on this device', async () => {
        freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const here = await putFile(bytes('jest'), 'image/jpeg')
        await Task.addAttachment(t.id, { name: 'a.jpg', type: 'image/jpeg', size: 4, hash: here })
        await Task.addAttachment(t.id, { name: 'b.pdf', type: 'application/pdf', size: 4, hash: 'c'.repeat(64) })
        await initFileStore()
        expect(missingFileHashes()).toEqual(['c'.repeat(64)])
    })

    it('deletes a file once no attachment uses it, also after a deletion on another device', async () => {
        const doc = freshDoc()
        const { rip } = await seedAdvancement(0)
        const t1 = await Task.add(rip.id)
        const t2 = await Task.add(rip.id)
        const shared = await putFile(bytes('to samo zdjęcie'), 'image/jpeg')
        const single = await putFile(bytes('konspekt'), 'application/pdf')
        const a1 = await Task.addAttachment(t1.id, { name: 'a.jpg', type: 'image/jpeg', size: 1, hash: shared })
        await Task.addAttachment(t2.id, { name: 'a.jpg', type: 'image/jpeg', size: 1, hash: shared })
        const leftAlone = await putFile(bytes('kopia sprzed dołączenia do pokoju'), 'image/jpeg')
        await Task.addAttachment(t1.id, { name: 'k.pdf', type: 'application/pdf', size: 1, hash: single })
        await wait(5)
        stop = startAttachmentJanitor(doc, 10, 0)

        await Task.removeAttachment(t1.id, a1.id)
        await wait(40)
        expect(await hasFile(shared)).toBe(true) // still used by task 2

        // another device deletes task 1 → its PDF goes; the photo of task 2 stays
        const remote = new Y.Doc()
        Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc))
        freshDoc(remote)
        await Task.deleteObject(t1.id)
        freshDoc(doc)
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote))
        await wait(40)
        expect(await hasFile(single)).toBe(false)
        expect(await hasFile(shared)).toBe(true)
        // never referenced while the app ran (e.g. kept from before joining a room): left alone
        expect(await hasFile(leftAlone)).toBe(true)
    })
})

describe('reports in the event bridge', () => {
    it('reports typed into a task refresh task views', async () => {
        const doc = freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const stop = startEventBridge(doc, 10)
        const seen: ITypesEnum[] = []
        const handler = ({ type }: { type: ITypesEnum }) => seen.push(type)
        eventBus.on('db-update', handler)
        try {
            await Task.setReport(t.id, 'Raport')
            await wait(30)
            expect(seen).toEqual([ITypesEnum.ETask])
        } finally {
            eventBus.off('db-update', handler)
            stop()
        }
    })
})

describe('.rts backups with attachment files', () => {
    beforeEach(clearFiles)

    it('keeps format 1 when there are no files', () => {
        const bytes = encodeRtsFile(freshDoc())
        expect(bytes[6]).toBe(RTS_FORMAT_VERSION)
        expect(decodeRtsFile(bytes).files).toEqual([])
    })

    it('carries the files of the document and restores them on another device', async () => {
        freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const photo = new Uint8Array(70_000).map((_, i) => i % 251)
        const hash = await putFile(photo, 'image/jpeg')
        await Task.addAttachment(t.id, { name: 'zdjecie.jpg', type: 'image/jpeg', size: photo.byteLength, hash })
        await Task.setReport(t.id, 'Raport z biwaku')
        // referenced but not on this device yet: skipped
        await Task.addAttachment(t.id, { name: 'brak.pdf', type: 'application/pdf', size: 3, hash: 'd'.repeat(64) })

        const files = await collectBackupFiles()
        expect(files.map((f) => f.hash)).toEqual([hash])
        const backup = encodeRtsFile(
            (await import('@/scripts/store/doc')).getDoc(),
            new Date('2026-12-04T12:00:00Z'),
            files,
        )
        expect(backup[6]).toBe(RTS_FORMAT_VERSION_WITH_FILES)
        const decoded = decodeRtsFile(backup)
        expect(decoded.header.files).toBe(1)
        expect(decoded.files[0]!.data).toEqual(photo)

        // a fresh device
        await clearFiles()
        freshDoc()
        const { preview } = await previewImport(backup)
        expect(preview.files).toBe(1)
        expect(await hasFile(hash)).toBe(false) // preview changes nothing
        await importRtsFile(backup)
        expect(await hasFile(hash)).toBe(true)
        const task = await Task.getById(t.id)
        expect(task.report).toBe('Raport z biwaku')
        expect(task.attachments.map((a) => a.name)).toEqual(['zdjecie.jpg', 'brak.pdf'])
    })

    it('rejects a truncated backup and skips a damaged file', async () => {
        freshDoc()
        const good = { hash: await sha256Hex(bytes('dobry')), type: 'image/png', data: bytes('dobry') }
        const bad = { hash: 'e'.repeat(64), type: 'image/png', data: bytes('zły') }
        const backup = encodeRtsFile(freshDoc(), new Date(), [good, bad])
        expect(() => decodeRtsFile(backup.slice(0, backup.length - 2))).toThrow()
        await importRtsFile(backup)
        expect(await hasFile(good.hash)).toBe(true)
        expect(await hasFile(bad.hash)).toBe(false)
    })
})
