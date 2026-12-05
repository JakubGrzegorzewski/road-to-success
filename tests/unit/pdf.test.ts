import { describe, expect, it } from 'vitest'
import { buildAttachmentPagesDocDefinition, buildDocDefinition, buildReportDocDefinition, pdfFileName, reportFileBase, type PdfLabels } from '@/scripts/pdf/buildAdvancementPdf'
import { emphasisColor } from '@/scripts/pdf/reportText'
import { archiveEntries, buildReportArchive } from '@/scripts/export/reportArchive'
import { unzipSync } from 'fflate'
import { buildAdvancementViewModel } from '@/scripts/pdf/advancementViewModel'
import { Requirement } from '@/scripts/database/Requirement'
import { Rank } from '@/scripts/database/Rank'
import { Status, type IComment, type ITask } from '@/scripts/interfaces'

const labels: PdfLabels = {
    title: 'Próba',
    idea: 'Idea stopnia',
    mentee: 'Podopieczny',
    mentor: 'Opiekun',
    requirements: 'Wymagania',
    requirement: 'Wymaganie',
    tasks: 'Zadania',
    task: 'Zadanie',
    ideaFragment: 'Idea stopnia realizowana zadaniem',
    none: '—',
}

function vm() {
    const rank = Rank.find(0)!
    const task: ITask = {
        id: 't1',
        rankInProgressId: 'r',
        requirementIds: [1001],
        content: 'Zbiórka o Prawie Harcerskim',
        status: Status.IN_PROGRESS,
        partIdea: ['Jest wzorem dla harcerzy.'],
        order: 0,
        createdAt: 0,
        report: '',
        attachments: [],
        versions: [],
    }
    return buildAdvancementViewModel({
        rankInProgress: { id: 'r', rankId: 0, personId: 'p', mentorId: 'm', createdAt: 0, openedAt: null },
        tasks: [task],
        requirements: Requirement.list(),
        rank,
        person: { id: 'p', fullName: 'Łukasz Żółć' },
        mentor: { id: 'm', fullName: 'hm. Anna' },
        now: new Date('2026-10-18T12:00:00Z'),
    })
}

describe('PDF document definition', () => {
    it('builds the requirement matrix with the rank artwork', () => {
        const def = buildDocDefinition(vm(), { layout: 'table', labels, background: true }, { icon: 'data:image/png;base64,AA==', background: 'data:image/png;base64,BB==' })
        const json = JSON.stringify(def)
        expect(json).toContain('Przewodnik')
        expect(json).toContain('Łukasz Żółć')
        expect(def.background).toBeInstanceOf(Function)
        // the sample report's 2.54 cm margins, a little more at the bottom for the logos
        expect(def.pageMargins).toEqual([72, 72, 72, 80])
        const content = def.content as Array<Record<string, unknown>>
        const section = content.find((c) => c.pageBreak === 'before') as { stack: Array<{ table?: { body: unknown[] } }> }
        expect(section.stack[1]!.table!.body).toHaveLength(Requirement.findByRankId(0).length + 1)
        // highlighted idea fragment
        expect(json).toContain('"decoration":"underline"')
    })

    it('uses the app font (Museo) and no italics, which Museo has no face for here', () => {
        const def = buildDocDefinition(vm(), { layout: 'table', labels, background: false })
        expect(def.defaultStyle).toMatchObject({ font: 'Museo' })
        expect(JSON.stringify(def)).not.toContain('"italics"')
    })

    it('builds the task list without background when not requested', () => {
        const def = buildDocDefinition(vm(), { layout: 'simple', labels, background: false }, { background: 'data:,x' })
        expect(def.background).toBeUndefined()
        expect(def.pageMargins).toEqual([72, 72, 72, 72])
        const json = JSON.stringify(def)
        expect(json).toContain('Zadanie 1')
        expect(json).toContain('Jest wzorem dla harcerzy.')
        // no task statuses, no running header, no "generated on" line
        expect(json).not.toContain('IN_PROGRESS')
        expect(def.header).toBeUndefined()
        expect(json).not.toContain('Wygenerowano')
    })

    it('numbers the pages in the bottom-right corner, in the app font, except the title page', () => {
        for (const background of [true, false]) {
            const def = buildDocDefinition(vm(), { layout: 'simple', labels, background }, { background: 'data:,x' })
            const footer = def.footer as (page: number, count: number) => Record<string, unknown> | null
            expect(footer(1, 3)).toBeNull()
            expect(footer(2, 3)).toMatchObject({ text: '2', alignment: 'right' })
            const right = (footer(2, 3)!.margin as number[])[2]!
            // with the artwork: between the logos (up to 519 pt) and the coloured band (from 555 pt)
            expect(595.28 - right).toBeGreaterThan(background ? 530 : 520)
            expect(595.28 - right).toBeLessThan(background ? 555 : 525)
        }
        expect(buildDocDefinition(vm(), { layout: 'simple', labels, background: false }).defaultStyle).toMatchObject({ font: 'Museo', fontSize: 12 })
    })

    it('makes ASCII file names', () => {
        expect(pdfFileName(vm())).toBe('przewodnik-lukasz-zolc.pdf')
    })
})

describe('comments in the report', () => {
    const rank = Rank.find(0)!
    const task: ITask = {
        id: 't1',
        rankInProgressId: 'r',
        requirementIds: [1001],
        content: 'Zbiórka',
        status: Status.CREATED,
        partIdea: rank.idea.split(' '),
        order: 0,
        createdAt: 0,
        report: '',
        attachments: [],
        versions: [],
    }
    const comment = (id: string, extra: Partial<IComment>): IComment => ({
        id,
        rankInProgressId: 'r',
        targetType: 'advancement',
        targetId: '',
        authorId: 'm',
        authorName: 'stara nazwa',
        date: '2026-10-01T10:00:00.000Z',
        content: id,
        resolved: false,
        ...extra,
    })
    const comments = [
        comment('ogólna', {}),
        comment('do zadania', { targetType: 'task', targetId: 't1', taskId: 't1' }),
        comment('załatwiona', { targetType: 'task', targetId: 't1', taskId: 't1', resolved: true, authorId: 'p' }),
        comment('do wymagania', { targetType: 'requirement', targetId: '1003' }),
        comment('inna próba', { rankInProgressId: 'x' }),
    ]
    const build = (extra: object = {}) =>
        buildAdvancementViewModel({
            rankInProgress: { id: 'r', rankId: 0, personId: 'p', mentorId: 'm', createdAt: 0, openedAt: null },
            tasks: [task],
            requirements: Requirement.list(),
            rank,
            person: { id: 'p', fullName: 'Jan' },
            mentor: { id: 'm', fullName: 'hm. Anna' },
            ...extra,
        })

    it('leaves comments out unless asked', () => {
        const model = build()
        expect(model.includeComments).toBe(false)
        expect(model.tasks[0]!.comments).toEqual([])
        const json = JSON.stringify(buildDocDefinition(model, { layout: 'table', labels, background: false }))
        expect(json).not.toContain('do zadania')
    })

    it('groups comments by target, with role, current author name and scope', () => {
        const all = build({ comments, people: [{ id: 'm', fullName: 'hm. Anna' }, { id: 'p', fullName: 'Jan' }], commentScope: 'all' })
        expect(all.generalComments.map((c) => c.content)).toEqual(['ogólna'])
        expect(all.tasks[0]!.comments).toMatchObject([
            { content: 'do zadania', author: 'hm. Anna', role: 'mentor', resolved: false },
            { content: 'załatwiona', author: 'Jan', role: 'mentee', resolved: true },
        ])
        expect(all.requirements.find((r) => r.id === 1003)!.comments.map((c) => c.content)).toEqual(['do wymagania'])
        const open = build({ comments, commentScope: 'open' })
        expect(open.tasks[0]!.comments.map((c) => c.content)).toEqual(['do zadania'])
        expect(open.tasks[0]!.comments[0]!.author).toBe('stara nazwa')
    })

    it('table layout: appendix with references; list layout: under the task', () => {
        const model = build({ comments, commentScope: 'all' })
        const table = JSON.stringify(buildDocDefinition(model, { layout: 'table', labels, background: false }))
        expect(table).toContain('"Uwagi"')
        expect(table).toContain('Zad. 1')
        expect(table).toContain('Wym. ')
        expect(table).toContain('Ogólne')
        expect(table).toContain('załatwione')
        expect(table).not.toContain('inna próba')

        const list = buildDocDefinition(model, { layout: 'simple', labels, background: false })
        const content = list.content as Array<Record<string, unknown>>
        const tasksSection = JSON.stringify(content.find((c) => c.pageBreak === 'before'))
        expect(tasksSection).toContain('do zadania')
        expect(tasksSection).not.toContain('do wymagania')
        expect(JSON.stringify(list)).toContain('do wymagania')
    })
})

describe('reports and task versions in the report', () => {
    const rank = Rank.find(0)!
    const HASH = 'a'.repeat(64)
    const task: ITask = {
        id: 't1',
        rankInProgressId: 'r',
        requirementIds: [1001],
        content: 'Dwie zbiórki',
        status: Status.COMPLETED,
        partIdea: rank.idea.split(' '),
        order: 0,
        createdAt: 0,
        report: '  Zbiórki się odbyły.  ',
        attachments: [
            { id: 'a1', name: 'zbiorka.jpg', type: 'image/jpeg', size: 10, hash: HASH, createdAt: 1 },
            { id: 'a2', name: 'konspekt.pdf', type: 'application/pdf', size: 10, hash: 'b'.repeat(64), createdAt: 2 },
        ],
        versions: [
            { number: 1, content: 'Jedna zbiórka', requirementIds: [1002], partIdea: [], replacedAt: Date.UTC(2026, 11, 3, 12), reason: 'zgoda kapituły', changedByName: 'hm. Anna' },
        ],
        revisedAt: Date.UTC(2026, 11, 3, 12),
    }
    const build = (extra: object = {}) =>
        buildAdvancementViewModel({
            rankInProgress: { id: 'r', rankId: 0, personId: 'p', mentorId: 'm', createdAt: 0, openedAt: Date.UTC(2026, 10, 1, 12) },
            tasks: [task],
            requirements: Requirement.list(),
            rank,
            person: { id: 'p', fullName: 'Jan' },
            mentor: null,
            ...extra,
        })

    it('leaves reports and versions out unless asked, but always marks a changed task', () => {
        const model = build()
        expect(model.includeReports).toBe(false)
        expect(model.tasks[0]).toMatchObject({ report: '', attachments: [], versions: [], version: 2 })
        const json = JSON.stringify(buildDocDefinition(model, { layout: 'simple', labels, background: false }))
        expect(json).not.toContain('Zbiórki się odbyły.')
        expect(json).toContain('wersja 2, zmieniona')
    })

    it('puts reports with photos under tasks (list) or in an appendix (table)', () => {
        const model = build({ includeReports: true, includeHistory: true })
        expect(model.tasks[0]!.report).toBe('Zbiórki się odbyły.')
        expect(model.tasks[0]!.versions[0]).toMatchObject({ number: 1, content: 'Jedna zbiórka', reason: 'zgoda kapituły', requirements: [{ id: 1002 }] })
        const images = { attachments: { [HASH]: 'data:image/jpeg;base64,AA==' } }

        const list = buildDocDefinition(model, { layout: 'simple', labels, background: false }, images)
        const listJson = JSON.stringify(list)
        expect(listJson).toContain('Zbiórki się odbyły.')
        expect(listJson).toContain('konspekt.pdf')
        expect(listJson).toContain(`"image":"att_${HASH}"`)
        expect(listJson).toContain('Jedna zbiórka')
        expect((list.images as Record<string, string>)[`att_${HASH}`]).toBe('data:image/jpeg;base64,AA==')
        // the PDF is listed by name only
        expect(listJson).not.toContain(`att_${'b'.repeat(64)}`)

        const table = JSON.stringify(buildDocDefinition(model, { layout: 'table', labels, background: false }, images))
        expect(table).toContain('"Sprawozdania"')
        expect(table).toContain('"Poprzednie wersje zadań"')
        expect(table).toContain('Wersja 1 (zastąpiona')
    })

    it('builds the report document after the sample report: title page, a page per task, the list of attachments', () => {
        const second: ITask = {
            ...task,
            id: 't2',
            order: 1,
            status: Status.FAILED,
            content: 'Zaplanuję biwak:\n- trasa\n- budżet',
            report: 'Pierwszy akapit z **ważnym** i *wyróżnionym* fragmentem.\n\nDrugi akapit, więcej na https://natropie.zhp.pl/tekst.\n- punkt listy',
            attachments: [{ id: 'c1', name: 'plan.pdf', type: 'application/pdf', size: 3, hash: 'c'.repeat(64), createdAt: 3 }],
        }
        const model = build({ includeReports: true, tasks: [task, second] })
        expect(model.tasks.flatMap((t) => t.attachments.map((a) => a.number))).toEqual([1, 2, 3])
        const def = buildReportDocDefinition(model, { labels, background: true }, { background: 'data:image/png;base64,BB==', icon: 'data:,i' })
        const json = JSON.stringify(def)
        const content = def.content as Array<Record<string, unknown>>

        // the frame: rank artwork, the app's font, headings in the rank colour, page numbers
        expect((def.images as Record<string, string>).background).toBe('data:image/png;base64,BB==')
        expect(def.pageMargins).toEqual([72, 72, 72, 80])
        expect(def.defaultStyle).toMatchObject({ font: 'Museo', fontSize: 12 })
        expect(json).not.toContain('"italics"')
        const styles = def.styles as Record<string, Record<string, unknown>>
        expect(styles.title).toMatchObject({ fontSize: 28, bold: true, color: model.rank.colorHex })
        expect(styles.h3).toMatchObject({ fontSize: 14, bold: true, color: model.rank.colorHex })
        expect((def.footer as (n: number) => unknown)(2)).toMatchObject({ text: '2', alignment: 'right' })

        // title page: "Podsumowanie próby na stopień przewodnika" and the people, nothing else
        expect(content.find((c) => c.style === 'title')!.text).toBe('Podsumowanie próby na stopień przewodnika')
        expect(json).toContain('"text":"Podopieczny: Jan"')
        expect(json).not.toContain('Data otwarcia próby')
        expect(json).not.toContain('Zakończone')
        expect(json).not.toContain('Nieudane')

        // every task on its own page, its content as the heading (no "Zadanie 1", no status)
        const pages = content.filter((c) => c.pageBreak === 'before')
        expect(pages).toHaveLength(3)
        const [first, other, list] = pages.map((p) => p.stack as Array<Record<string, unknown>>)
        expect(first![0]).toMatchObject({ text: ['Dwie zbiórki'], style: 'h3' })
        expect(json).not.toContain('Zadanie 1')
        expect(json).not.toContain('Treść zadania')
        // the task's lines: a heading paragraph and a heading list
        expect(other![0]).toMatchObject({ text: ['Zaplanuję biwak:'], style: 'h3' })
        expect(other![1]).toMatchObject({ style: 'h3', ul: [{ text: ['trasa'] }, { text: ['budżet'] }] })
        // the report: a justified paragraph per line, bold, emphasis in a lighter rank colour, links, lists
        const report = other!.slice(2)
        expect(report[0]).toMatchObject({ alignment: 'justify' })
        expect(report[0]!.text).toEqual([
            'Pierwszy akapit z\u00a0',
            { text: 'ważnym', bold: true },
            ' i\u00a0',
            { text: 'wyróżnionym', bold: true, color: emphasisColor(model.rank.colorHex) },
            ' fragmentem.',
        ])
        expect(report[1]!.text).toContainEqual({ text: 'https://natropie.zhp.pl/tekst', link: 'https://natropie.zhp.pl/tekst', color: model.rank.colorHex, decoration: 'underline' })
        expect(report[2]).toMatchObject({ ul: [{ text: ['punkt listy'] }] })
        // attachments: numbered through the tasks under each task, and listed together at the end
        expect(JSON.stringify(first)).toContain('Załącznik 1 – zbiorka')
        expect(JSON.stringify(first)).toContain('Załącznik 2 – konspekt')
        expect(JSON.stringify(other)).toContain('Załącznik 3 – plan')
        expect(list![0]).toMatchObject({ text: 'Lista załączników', style: 'h2' })
        expect(list!.slice(1).map((l) => l.text)).toEqual(['Załącznik 1 – zbiorka', 'Załącznik 2 – konspekt', 'Załącznik 3 – plan'])
        // the photos are not in the report itself: at the end of the file or in the ZIP
        expect(json).not.toContain('"image":"att_')
        expect(reportFileBase(model)).toBe('sprawozdanie-przewodnik-jan')
    })

    it('prints decomposed Polish letters (file names from macOS) as single characters', () => {
        // "a" + combining ogonek: Museo has no glyph for the ogonek alone, it printed as an empty box
        const decomposed = 'Zała\u0328cznik 8.pdf'
        expect(decomposed).not.toBe('Załącznik 8.pdf')
        const model = build({
            includeReports: true,
            tasks: [{ ...task, content: 'Zbio\u0301rka', report: 'Zbio\u0301rka sie\u0328 odbyła', attachments: [{ ...task.attachments![0]!, name: decomposed }] }],
            person: { id: 'p', fullName: 'Lukasz Z\u0307o\u0301łc\u0301' },
        })
        expect(model.tasks[0]!.attachments[0]!.name).toBe('Załącznik 8.pdf')
        expect(model.tasks[0]!.content).toBe('Zbiórka')
        expect(model.tasks[0]!.report).toBe('Zbiórka się odbyła')
        expect(model.menteeName).toBe('Lukasz Żółć')
        const json = JSON.stringify(buildReportDocDefinition(model, { labels }))
        expect(json).toContain('Załącznik 1 – Załącznik 8')
        expect(json).not.toMatch(/[\u0300-\u036f]/)
    })

    it('makes the photo pages that go after the report when it is a single file', () => {
        const model = build({ includeReports: true })
        const { definition, numbers } = buildAttachmentPagesDocDefinition(model, { labels, background: true }, {
            background: 'data:image/png;base64,BB==',
            attachments: { [HASH]: 'data:image/jpeg;base64,AA==' },
        })
        // the PDF file is not a photo; it is appended page by page as it is
        expect(numbers).toEqual([1])
        expect(definition.footer).toBeUndefined()
        expect((definition.images as Record<string, string>)[`att_${HASH}`]).toBe('data:image/jpeg;base64,AA==')
        expect(JSON.stringify(definition.content)).toContain('Załącznik 1 – zbiorka')
    })

    it('packs the report PDF and the original attachments into a ZIP, with safe unique names', async () => {
        const many: ITask = {
            ...task,
            id: 't2',
            order: 1,
            attachments: [
                { id: 'b1', name: 'plan/zbiórki.pdf', type: 'application/pdf', size: 3, hash: 'c'.repeat(64), createdAt: 1 },
                { id: 'b2', name: 'Plan/zbiórki.pdf', type: 'application/pdf', size: 3, hash: 'd'.repeat(64), createdAt: 2 },
                { id: 'b3', name: '...', type: 'image/jpeg', size: 3, hash: 'e'.repeat(64), createdAt: 3 },
            ],
        }
        const model = build({ includeReports: true, tasks: [task, many] })
        const entries = archiveEntries(model, { folder: 'załączniki', task: 'zadanie' })
        expect(entries.map((e) => e.path)).toEqual([
            'zalaczniki/zadanie-1/zbiorka.jpg',
            'zalaczniki/zadanie-1/konspekt.pdf',
            'zalaczniki/zadanie-2/plan_zbiórki.pdf',
            'zalaczniki/zadanie-2/Plan_zbiórki (2).pdf',
            'zalaczniki/zadanie-2/plik',
        ])

        const files: Record<string, Uint8Array> = { [HASH]: new Uint8Array([1, 2, 3]), ['c'.repeat(64)]: new Uint8Array([4]) }
        const pdf = { blob: new Blob([new Uint8Array([37, 80, 68, 70])]), name: 'sprawozdanie.pdf' }
        const archive = await buildReportArchive(model, pdf, { folder: 'zalaczniki', task: 'zadanie' }, async (hash) => files[hash])
        expect(archive.missing).toBe(3)
        expect(archive.blob.type).toBe('application/zip')
        const unzipped = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()))
        expect(Object.keys(unzipped).sort()).toEqual(['sprawozdanie.pdf', 'zalaczniki/zadanie-1/zbiorka.jpg', 'zalaczniki/zadanie-2/plan_zbiórki.pdf'])
        expect([...unzipped['zalaczniki/zadanie-1/zbiorka.jpg']!]).toEqual([1, 2, 3])
        expect(new TextDecoder().decode(unzipped['sprawozdanie.pdf'])).toBe('%PDF')
    })
})
