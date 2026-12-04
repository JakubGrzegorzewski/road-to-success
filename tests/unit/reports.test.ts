import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { collectAttachmentHashes, Task } from '@/scripts/database/Task'
import { RankInProgress } from '@/scripts/database/RankInProgress'
import { Rank } from '@/scripts/database/Rank'
import { getMaps } from '@/scripts/store/doc'
import { ALL_STATUSES, isClosedStatus, normalizeStatus, Status } from '@/scripts/interfaces'
import { buildJsonExport } from '@/scripts/export/exportFile'
import { freshDoc, seedAdvancement, syncDocs } from './helpers'

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

describe('task reports', () => {
    beforeEach(() => {
        freshDoc()
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('stores the report as shared text and attachment metadata on the task', async () => {
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        expect(t).toMatchObject({ report: '', attachments: [], versions: [] })

        await Task.setReport(t.id, 'Zbiórka się odbyła.')
        const photo = await Task.addAttachment(t.id, { name: 'zbiorka.jpg', type: 'image/jpeg', size: 1200, hash: HASH_A, width: 800, height: 600, createdAt: 1 })
        await Task.addAttachment(t.id, { name: 'konspekt.pdf', type: 'application/pdf', size: 300, hash: HASH_B, createdAt: 2 })

        const read = await Task.getById(t.id)
        expect(read.report).toBe('Zbiórka się odbyła.')
        expect(read.attachments.map((a) => a.name)).toEqual(['zbiorka.jpg', 'konspekt.pdf'])
        expect(read.attachments[0]).toMatchObject({ hash: HASH_A, width: 800, height: 600 })
        expect(Task.sharedText(t.id, 'report')?.toString()).toBe('Zbiórka się odbyła.')

        await Task.removeAttachment(t.id, photo.id)
        expect((await Task.getById(t.id)).attachments.map((a) => a.name)).toEqual(['konspekt.pdf'])
    })

    it('keeps the order of files added in the same millisecond', async () => {
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        vi.spyOn(Date, 'now').mockReturnValue(1_000)
        const names = ['1.jpg', '2.jpg', '3.pdf', '4.jpg', '5.pdf', '6.jpg']
        for (const name of names) await Task.addAttachment(t.id, { name, type: 'image/jpeg', size: 1, hash: HASH_A })
        const read = await Task.getById(t.id)
        expect(read.attachments.map((a) => a.name)).toEqual(names)
        expect(read.attachments.map((a) => a.createdAt)).toEqual([1_000, 1_001, 1_002, 1_003, 1_004, 1_005])
    })

    it('skips malformed attachments from other devices', async () => {
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const { attachments } = getMaps()
        attachments.set('x', { taskId: t.id, name: 'bez hasha' })
        attachments.set('y', 'nonsense')
        attachments.set('z', { name: 'bez zadania', hash: HASH_A })
        expect((await Task.getById(t.id)).attachments).toEqual([])
    })

    it('two devices starting the same report offline keep both texts', async () => {
        const a = freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const b = new Y.Doc()
        syncDocs(a, b)

        await Task.setReport(t.id, 'Z telefonu.')
        freshDoc(b)
        await Task.setReport(t.id, 'Z laptopa.')
        syncDocs(a, b)
        const report = (await Task.getById(t.id)).report
        expect(report).toContain('Z telefonu.')
        expect(report).toContain('Z laptopa.')
    })

    it('two devices adding attachments to the same report keep both', async () => {
        const a = freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const b = new Y.Doc()
        syncDocs(a, b)

        await Task.addAttachment(t.id, { name: 'z-telefonu.jpg', type: 'image/jpeg', size: 1, hash: HASH_A })
        freshDoc(b)
        await Task.addAttachment(t.id, { name: 'z-laptopa.pdf', type: 'application/pdf', size: 1, hash: HASH_B })
        syncDocs(a, b)
        freshDoc(a)
        expect((await Task.getById(t.id)).attachments.map((x) => x.name).sort()).toEqual(['z-laptopa.pdf', 'z-telefonu.jpg'])
    })

    it('deleting a task or its advancement removes its report, attachments and versions', async () => {
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const other = await Task.add(rip.id)
        await Task.setContent(t.id, 'Zbiórka')
        await Task.setReport(t.id, 'Raport')
        await Task.addAttachment(t.id, { name: 'a.jpg', type: 'image/jpeg', size: 1, hash: HASH_A })
        await Task.addAttachment(other.id, { name: 'b.pdf', type: 'application/pdf', size: 1, hash: HASH_B })
        await Task.revise(t.id, { content: 'Dwie zbiórki', requirementIds: [], partIdea: [] })
        expect(collectAttachmentHashes()).toEqual(new Set([HASH_A, HASH_B]))

        await Task.deleteObject(t.id)
        const maps = getMaps()
        expect(maps.attachments.size).toBe(1)
        expect(maps.taskVersions.size).toBe(0)
        expect((await Task.getById(other.id)).attachments).toHaveLength(1)
        expect(collectAttachmentHashes()).toEqual(new Set([HASH_B]))

        await RankInProgress.deleteObject(rip.id)
        expect(maps.attachments.size).toBe(0)
        expect(collectAttachmentHashes()).toEqual(new Set())
    })
})

describe('opening an advancement and task versions', () => {
    beforeEach(() => {
        freshDoc()
    })

    it('opens and un-opens an advancement', async () => {
        const { rip } = await seedAdvancement(0)
        expect(rip.openedAt).toBeNull()
        await RankInProgress.setOpened(rip.id, 1_700_000_000_000)
        expect((await RankInProgress.getById(rip.id)).openedAt).toBe(1_700_000_000_000)
        await RankInProgress.setOpened(rip.id, null)
        expect((await RankInProgress.getById(rip.id)).openedAt).toBeNull()
    })

    it('archives the previous version when a task is changed', async () => {
        const { rip, mentor } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        await Task.setContent(t.id, 'Zbiórka')
        await Task.toggleRequirement(t.id, 1001, true)
        await Task.setPartIdea(t.id, ['Jest wzorem dla harcerzy.'])
        await Task.setReport(t.id, 'Sprawozdanie zostaje')

        const changed = await Task.revise(
            t.id,
            { content: 'Dwie zbiórki', requirementIds: [1001, 1005], partIdea: ['Jest wzorem dla harcerzy.'] },
            { reason: '  zgoda kapituły  ', by: { id: mentor.id, name: mentor.fullName }, now: 1000 },
        )
        expect(changed).toBe(true)
        const read = await Task.getById(t.id)
        expect(read.content).toBe('Dwie zbiórki')
        expect(read.requirementIds).toEqual([1001, 1005])
        expect(read.report).toBe('Sprawozdanie zostaje')
        expect(read.revisedAt).toBe(1000)
        expect(read.versions).toEqual([
            {
                number: 1,
                content: 'Zbiórka',
                requirementIds: [1001],
                partIdea: ['Jest wzorem dla harcerzy.'],
                replacedAt: 1000,
                reason: 'zgoda kapituły',
                changedById: mentor.id,
                changedByName: mentor.fullName,
            },
        ])

        await Task.revise(t.id, { content: 'Trzy zbiórki', requirementIds: [1005], partIdea: [] }, { now: 2000 })
        const versions = (await Task.getById(t.id)).versions
        expect(versions.map((v) => [v.number, v.content])).toEqual([
            [1, 'Zbiórka'],
            [2, 'Dwie zbiórki'],
        ])
    })

    it('does nothing when the draft equals the task, and archives nothing for an empty task', async () => {
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        const idea = Rank.find(0)!.idea.split(' ')
        expect(await Task.revise(t.id, { content: '', requirementIds: [], partIdea: idea })).toBe(false)

        // a task added after opening: its first text is version 1, nothing to archive
        expect(await Task.revise(t.id, { content: 'Nowe zadanie', requirementIds: [], partIdea: idea })).toBe(true)
        const read = await Task.getById(t.id)
        expect(read.content).toBe('Nowe zadanie')
        expect(read.versions).toEqual([])
        expect(read.revisedAt).toBeUndefined()
    })

    it('changes made at the same time on two devices both keep the old version', async () => {
        const a = freshDoc()
        const { rip } = await seedAdvancement(0)
        const t = await Task.add(rip.id)
        await Task.setContent(t.id, 'Biwak')
        const b = new Y.Doc()
        syncDocs(a, b)

        await Task.revise(t.id, { content: 'Biwak zastępu', requirementIds: [], partIdea: t.partIdea }, { now: 10 })
        freshDoc(b)
        await Task.revise(t.id, { content: 'Biwak w lesie', requirementIds: [], partIdea: t.partIdea }, { reason: 'deszcz', now: 20 })
        syncDocs(a, b)
        const fromB = await Task.getById(t.id)
        freshDoc(a)
        const fromA = await Task.getById(t.id)
        expect(fromA).toEqual(fromB)
        expect(fromA.versions.map((v) => [v.number, v.content, v.reason])).toEqual([
            [1, 'Biwak', ''],
            [2, 'Biwak', 'deszcz'],
        ])
    })

    it('JSON export lists reports, attachments and previous versions', async () => {
        const { rip } = await seedAdvancement(0)
        await RankInProgress.setOpened(rip.id, Date.UTC(2026, 11, 1, 12))
        const t = await Task.add(rip.id)
        await Task.setContent(t.id, 'Zbiórka')
        await Task.setReport(t.id, 'Było super')
        await Task.addAttachment(t.id, { name: 'a.jpg', type: 'image/jpeg', size: 10, hash: HASH_A, createdAt: Date.UTC(2026, 11, 2) })
        await Task.revise(t.id, { content: 'Dwie zbiórki', requirementIds: [], partIdea: t.partIdea }, { reason: 'więcej czasu', now: Date.UTC(2026, 11, 3) })

        const json = buildJsonExport() as { advancements: { openedAt: string; tasks: Record<string, unknown>[] }[] }
        expect(json.advancements[0]!.openedAt).toBe('2026-12-01T12:00:00.000Z')
        expect(json.advancements[0]!.tasks[0]).toMatchObject({
            content: 'Dwie zbiórki',
            report: 'Było super',
            attachments: [{ name: 'a.jpg', type: 'image/jpeg', size: 10, sha256: HASH_A, addedAt: '2026-12-02T00:00:00.000Z' }],
            previousVersions: [{ number: 1, content: 'Zbiórka', reason: 'więcej czasu', replacedAt: '2026-12-03T00:00:00.000Z' }],
        })
    })
})

describe('task statuses', () => {
    beforeEach(() => {
        freshDoc()
    })

    it('reads the removed "Wysłane" (PENDING) status as in progress, unknown ones as created', async () => {
        const { rip } = await seedAdvancement(0)
        const a = await Task.add(rip.id)
        const b = await Task.add(rip.id)
        const { tasks } = getMaps()
        ;(tasks.get(a.id) as Y.Map<unknown>).set('status', 'PENDING')
        ;(tasks.get(b.id) as Y.Map<unknown>).set('status', 'SOMETHING_NEW')
        const read = await Task.getByRankInProgressId(rip.id)
        expect(read.map((t) => t.status)).toEqual([Status.IN_PROGRESS, Status.CREATED])
        expect(normalizeStatus('COMPLETED')).toBe(Status.COMPLETED)
        expect(ALL_STATUSES).not.toContain('PENDING')
        expect([Status.COMPLETED, Status.FAILED].every(isClosedStatus)).toBe(true)
        expect([Status.CREATED, Status.IN_PROGRESS, Status.DRAFT].some(isClosedStatus)).toBe(false)
    })
})
