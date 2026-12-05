import { Status } from '@/scripts/interfaces'
import type { AdvancementViewModel, CommentRow, TaskRow } from './advancementViewModel'
import museo500Url from '@/assets/fonts/Museo-500.ttf?url'
import museo500ItalicUrl from '@/assets/fonts/Museo-500Italic.ttf?url'
import museo700Url from '@/assets/fonts/Museo-700.ttf?url'
import museo700ItalicUrl from '@/assets/fonts/Museo-700Italic.ttf?url'
import museo900Url from '@/assets/fonts/Museo-900.ttf?url'

export type PdfLayout = 'table' | 'simple'

export interface PdfLabels {
    title: string;
    idea: string;
    mentee: string;
    mentor: string;
    requirements: string;
    requirement: string;
    tasks: string;
    task: string;
    status: string;
    ideaFragment: string;
    none: string;
    generatedOn: string;
    statuses: Record<Status, string>;
    /** Needed only when the view model includes comments. */
    comments?: CommentLabels;
    /** Needed only when the view model includes reports, versions or an opening date. */
    reports?: ReportLabels;
}

export interface ReportLabels {
    /** "Sprawozdanie" (under a task). */
    report: string;
    /** "Sprawozdania" (appendix heading in the table layout). */
    reports: string;
    attachments: string;
    /** "Poprzednie wersje zadań". */
    versions: string;
    /** "wersja {n}, zmieniona {date}" */
    versionNote: string;
    /** "Wersja {n} (zastąpiona {date})" */
    previousVersion: string;
    reason: string;
    /** "Data otwarcia próby" */
    openedOn: string;
    /** Title of the report document ("Sprawozdanie z próby"). */
    reportTitle?: string;
    /** "Treść zadania" */
    taskContent?: string;
    /** "Zakończone: {completed} · Nieudane: {failed}" */
    reportSummary?: string;
}

const DEFAULT_REPORT_LABELS: ReportLabels = {
    report: 'Sprawozdanie',
    reports: 'Sprawozdania',
    attachments: 'Załączniki',
    versions: 'Poprzednie wersje zadań',
    versionNote: 'wersja {n}, zmieniona {date}',
    previousVersion: 'Wersja {n} (zastąpiona {date})',
    reason: 'Powód zmiany',
    openedOn: 'Data otwarcia próby',
    reportTitle: 'Sprawozdanie z próby',
    taskContent: 'Treść zadania',
    reportSummary: 'Zakończone: {completed} · Nieudane: {failed}',
}

export interface CommentLabels {
    /** Heading above a task's comments ("Uwagi"). */
    title: string;
    /** "Uwagi ogólne". */
    general: string;
    /** Appendix heading in the table layout ("Uwagi"). */
    appendix: string;
    resolved: string;
    mentor: string;
    mentee: string;
    /** "Zad. {n}" */
    taskRef: string;
    /** "Wym. {label}" */
    requirementRef: string;
    /** "Ogólne" */
    generalRef: string;
}

const DEFAULT_COMMENT_LABELS: CommentLabels = {
    title: 'Uwagi',
    general: 'Uwagi ogólne',
    appendix: 'Uwagi',
    resolved: 'załatwione',
    mentor: 'Opiekun',
    mentee: 'Podopieczny',
    taskRef: 'Zad. {n}',
    requirementRef: 'Wym. {label}',
    generalRef: 'Ogólne',
}

export interface PdfOptions {
    layout: PdfLayout;
    labels: PdfLabels;
    /** Use the rank's A4 page artwork as background. */
    background: boolean;
    locale?: string;
    /** pdfmake font family; default: the app's font (Museo), 'Roboto' when it could not be loaded. */
    font?: PdfFont;
}

export interface ReportPdfOptions {
    labels: PdfLabels;
    /** Use the rank's A4 page artwork as background (as in the advancement document). */
    background?: boolean;
    locale?: string;
    font?: PdfFont;
}

/** 'Museo' is the app's font (docs/DESIGN.md); 'Roboto' is pdfmake's built-in fallback. */
export type PdfFont = 'Museo' | 'Roboto'

export interface PdfImages {
    icon?: string;
    background?: string;
    /** Report photos as data URLs (JPEG/PNG), by file hash. Others are listed by name only. */
    attachments?: Record<string, string>;
}

// A4 in PDF points; the background artwork has a coloured band on the right (~7 %)
// and organisation logos at the bottom (~10 %), the margins keep text away from them.
const A4 = { width: 595.28, height: 841.89 }
const MARGINS_WITH_BACKGROUND: [number, number, number, number] = [48, 56, 72, 108]
const MARGINS_PLAIN: [number, number, number, number] = [48, 56, 48, 56]

type Content = Record<string, unknown> | string | Content[]

function ideaParagraph(vm: AdvancementViewModel): Content {
    return {
        text: vm.ideaSegments.map((s) =>
            s.highlighted ? { text: s.text, bold: true, decoration: 'underline', decorationColor: vm.rank.colorHex } : s.text,
        ),
        alignment: 'justify',
        lineHeight: 1.35,
        margin: [0, 4, 0, 0],
    }
}

function commentDate(iso: string, locale: string | undefined): string {
    const d = new Date(iso)
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString(locale ?? 'pl-PL', { year: 'numeric', month: 'short', day: 'numeric' }) : ''
}

function commentBlock(c: CommentRow, labels: PdfLabels, locale: string | undefined): Content {
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    const role = c.role === 'mentor' ? cl.mentor : c.role === 'mentee' ? cl.mentee : ''
    const meta = [role, commentDate(c.date, locale), c.resolved ? cl.resolved : ''].filter(Boolean).join(' · ')
    return {
        stack: [
            { text: [{ text: c.author || labels.none, bold: true }, meta ? { text: ` · ${meta}`, color: '#6b7280' } : ''], fontSize: 8.5 },
            { text: c.content, margin: [0, 1, 0, 0], color: c.resolved ? '#4b5563' : '#111827' },
        ],
        margin: [0, 0, 0, 5],
    }
}

/** Comment groups with a reference label ("Ogólne", "Zad. 2", "Wym. 5"), in page order. */
export function commentEntries(vm: AdvancementViewModel, labels: PdfLabels, withTasks: boolean): { ref: string; rows: CommentRow[] }[] {
    if (!vm.includeComments) return []
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    return [
        { ref: cl.generalRef, rows: vm.generalComments },
        ...(withTasks ? vm.tasks.map((t) => ({ ref: cl.taskRef.replace('{n}', String(t.index)), rows: t.comments })) : []),
        ...vm.requirements.map((r) => ({ ref: cl.requirementRef.replace('{label}', r.label), rows: r.comments })),
    ].filter((e) => e.rows.length > 0)
}

function commentsAppendix(vm: AdvancementViewModel, labels: PdfLabels, withTasks: boolean, locale: string | undefined): Content[] {
    const entries = commentEntries(vm, labels, withTasks)
    if (entries.length === 0) return []
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    return [
        {
            stack: [
                { text: cl.appendix, style: 'h2', margin: [0, 18, 0, 8] },
                {
                    table: {
                        headerRows: 0,
                        dontBreakRows: true,
                        widths: [62, '*'],
                        body: entries.map((e) => [{ text: e.ref, bold: true, fontSize: 9.5 }, { stack: e.rows.map((c) => commentBlock(c, labels, locale)) }]),
                    },
                    layout: {
                        hLineWidth: () => 0.6,
                        vLineWidth: () => 0,
                        hLineColor: () => '#cbd5e1',
                        paddingLeft: () => 4,
                        paddingRight: () => 4,
                        paddingTop: () => 5,
                        paddingBottom: () => 2,
                    },
                    fontSize: 9.5,
                },
            ],
        },
    ]
}

function pdfDate(ts: number, locale: string | undefined): string {
    return new Date(ts).toLocaleDateString(locale ?? 'pl-PL', { year: 'numeric', month: 'short', day: 'numeric' })
}

const fill = (template: string, values: Record<string, string | number>) =>
    template.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? String(values[key]) : m))

const imageKey = (hash: string) => `att_${hash}`

function hasReport(t: TaskRow): boolean {
    return t.report.length > 0 || t.attachments.length > 0
}

/** The report text, the attachment names and the photos (two per row). */
function reportBlock(t: TaskRow, labels: PdfLabels, images: PdfImages, withHeading = true): Content[] {
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    const photos = t.attachments.filter((a) => images.attachments?.[a.hash])
    const rows: Content[] = []
    for (let i = 0; i < photos.length; i += 2) {
        rows.push({
            columns: photos.slice(i, i + 2).map((a) => ({ image: imageKey(a.hash), fit: [228, 200], width: 228 })),
            columnGap: 12,
            margin: [0, 4, 0, 4],
        })
    }
    return [
        ...(withHeading ? [{ text: rl.report, style: 'label', margin: [0, 6, 0, 2] }] : []),
        t.report ? { text: t.report, margin: [0, 0, 0, 4] } : { text: labels.none, color: '#94a3b8' },
        ...(t.attachments.length > 0
            ? [
                  { text: `${rl.attachments}:`, style: 'label', margin: [0, 4, 0, 2] },
                  { ul: t.attachments.map((a) => a.name), fontSize: 9.5, margin: [0, 0, 0, 2] },
                  ...rows,
              ]
            : []),
    ]
}

function versionsBlock(t: TaskRow, labels: PdfLabels, locale: string | undefined): Content[] {
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    return [...t.versions].reverse().map((v) => ({
        margin: [8, 2, 0, 6],
        stack: [
            {
                text: [
                    { text: fill(rl.previousVersion, { n: v.number, date: pdfDate(v.replacedAt, locale) }), bold: true },
                    v.changedByName ? { text: ` · ${v.changedByName}`, color: '#6b7280' } : '',
                ],
                fontSize: 9,
            },
            ...(v.reason ? [{ text: [{ text: `${rl.reason}: `, bold: true }, v.reason], fontSize: 9 }] : []),
            { text: v.content.trim() || labels.none, color: '#374151', fontSize: 9.5, margin: [0, 1, 0, 0] },
            ...(v.ideaFragments.length > 0 ? [{ text: v.ideaFragments.join(' … '), italics: true, fontSize: 9, color: '#4b5563' }] : []),
            ...(v.requirements.length > 0
                ? [{ text: `${labels.requirements}: ${v.requirements.map((r) => r.label).join(', ')}`, fontSize: 9, color: '#4b5563' }]
                : []),
        ],
    }))
}

/** Table layout: reports and previous versions after the requirement table. */
function taskAppendices(vm: AdvancementViewModel, labels: PdfLabels, images: PdfImages, locale: string | undefined): Content[] {
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    const out: Content[] = []
    const withReports = vm.includeReports ? vm.tasks.filter(hasReport) : []
    if (withReports.length > 0) {
        out.push({ text: rl.reports, style: 'h2', margin: [0, 18, 0, 8] })
        for (const t of withReports) {
            out.push({
                margin: [0, 0, 0, 12],
                stack: [
                    { text: `${labels.task} ${t.index}`, style: 'taskTitle' },
                    { text: t.content.trim() || labels.none, color: '#4b5563', fontSize: 9.5, margin: [0, 2, 0, 4] },
                    ...reportBlock(t, labels, images),
                ],
            })
        }
    }
    const withVersions = vm.includeHistory ? vm.tasks.filter((t) => t.versions.length > 0) : []
    if (withVersions.length > 0) {
        out.push({ text: rl.versions, style: 'h2', margin: [0, 18, 0, 8] })
        for (const t of withVersions) {
            out.push({ stack: [{ text: `${labels.task} ${t.index}`, style: 'taskTitle', margin: [0, 0, 0, 2] }, ...versionsBlock(t, labels, locale)] })
        }
    }
    return out
}

function requirementsTable(vm: AdvancementViewModel, labels: PdfLabels): Content {
    const body: Content[] = [
        [
            { text: labels.requirement, style: 'tableHeader' },
            { text: labels.tasks, style: 'tableHeader' },
        ],
    ]
    for (const r of vm.requirements) {
        body.push([
            { text: [{ text: `${r.label}. `, bold: true }, r.content] },
            r.tasks.length > 0
                ? { stack: r.tasks.map((t) => ({ text: t.content.trim() || labels.none, margin: [0, 0, 0, 4] })) }
                : { text: labels.none, color: '#94a3b8' },
        ])
    }
    return {
        table: { headerRows: 1, dontBreakRows: true, widths: ['40%', '60%'], body },
        layout: {
            hLineWidth: () => 0.6,
            vLineWidth: () => 0.6,
            hLineColor: () => '#1f2937',
            vLineColor: () => '#1f2937',
            paddingLeft: () => 6,
            paddingRight: () => 6,
            paddingTop: () => 5,
            paddingBottom: () => 5,
            fillColor: (row: number) => (row === 0 ? '#f1f5f9' : null),
        },
        fontSize: 9.5,
    }
}

function taskList(vm: AdvancementViewModel, labels: PdfLabels, locale?: string, images: PdfImages = {}): Content[] {
    if (vm.tasks.length === 0) return [{ text: labels.none, color: '#94a3b8' }]
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    return vm.tasks.map((t) => ({
        unbreakable: t.content.length + t.report.length < 1200 && t.attachments.length === 0 && t.versions.length === 0,
        margin: [0, 0, 0, 14],
        stack: [
            {
                columns: [
                    { text: `${labels.task} ${t.index}`, style: 'taskTitle', width: '*' },
                    { text: labels.statuses[t.status] ?? t.status, style: 'statusBadge', width: 'auto' },
                ],
            },
            ...(t.version > 1 && t.revisedAt
                ? [{ text: fill(rl.versionNote, { n: t.version, date: pdfDate(t.revisedAt, locale) }), style: 'small', margin: [0, 1, 0, 0] }]
                : []),
            { text: t.content.trim() || labels.none, margin: [0, 4, 0, 6], color: t.content.trim() ? '#111827' : '#94a3b8' },
            ...(t.ideaFragments.length > 0
                ? [
                      { text: labels.ideaFragment, style: 'label' },
                      { text: t.ideaFragments.join(' … '), italics: true, margin: [0, 2, 0, 6] },
                  ]
                : []),
            { text: labels.requirements, style: 'label' },
            t.requirements.length > 0
                ? { ul: t.requirements.map((r) => ({ text: [{ text: `${r.label}. `, bold: true }, r.content] })), margin: [0, 2, 0, 0], fontSize: 9.5 }
                : { text: labels.none, color: '#94a3b8' },
            ...(vm.includeReports && hasReport(t) ? reportBlock(t, labels, images) : []),
            ...(vm.includeHistory && t.versions.length > 0
                ? [{ text: rl.versions, style: 'label', margin: [0, 6, 0, 2] }, ...versionsBlock(t, labels, locale)]
                : []),
            ...(vm.includeComments && t.comments.length > 0
                ? [
                      { text: cl.title, style: 'label', margin: [0, 6, 0, 2] },
                      { stack: t.comments.map((c) => commentBlock(c, labels, locale)), margin: [8, 0, 0, 0], fontSize: 9.5 },
                  ]
                : []),
        ],
    }))
}

/** Pure: view model → pdfmake document definition. */
export function buildDocDefinition(vm: AdvancementViewModel, options: PdfOptions, images: PdfImages = {}): Record<string, unknown> {
    const { labels } = options
    const withBackground = options.background && !!images.background
    const margins = withBackground ? MARGINS_WITH_BACKGROUND : MARGINS_PLAIN
    const generated = vm.generatedAt.toLocaleDateString(options.locale ?? 'pl-PL', { year: 'numeric', month: 'long', day: 'numeric' })
    const personLine = (label: string, name: string) => ({ text: [{ text: `${label}: `, bold: true }, name || labels.none], alignment: 'center', margin: [0, 2, 0, 0] })

    const content: Content[] = [
        ...(images.icon ? [{ image: 'icon', fit: [150, 190], alignment: 'center', margin: [0, 10, 0, 14] }] : []),
        { text: vm.rank.fullName, style: 'title', color: vm.rank.colorHex },
        personLine(labels.mentee, vm.menteeName),
        personLine(labels.mentor, vm.mentorName),
        ...(vm.openedAt ? [personLine((labels.reports ?? DEFAULT_REPORT_LABELS).openedOn, pdfDate(vm.openedAt, options.locale))] : []),
        { text: labels.idea, style: 'h2', margin: [0, 26, 0, 6] },
        ideaParagraph(vm),
        options.layout === 'table'
            ? { stack: [{ text: labels.requirements, style: 'h2' }, requirementsTable(vm, labels)], pageBreak: 'before' }
            : { stack: [{ text: labels.tasks, style: 'h2' }, ...taskList(vm, labels, options.locale, images)], pageBreak: 'before' },
        // table: reports and versions in appendices; list: they sit under their task
        ...(options.layout === 'table' ? taskAppendices(vm, labels, images, options.locale) : []),
        // table: every comment in an appendix; list: task comments sit under their task, the rest here
        ...commentsAppendix(vm, labels, options.layout === 'table', options.locale),
    ]
    return {
        pageSize: 'A4',
        pageMargins: margins,
        info: {
            title: `${labels.title} – ${vm.rank.fullName}${vm.menteeName ? ` – ${vm.menteeName}` : ''}`,
            author: vm.mentorName || undefined,
            subject: vm.rank.fullName,
            creator: 'Droga do sukcesu',
        },
        images: {
            ...(images.icon ? { icon: images.icon } : {}),
            ...(withBackground ? { background: images.background } : {}),
            ...(vm.includeReports ? attachmentImages(vm, images) : {}),
        },
        background: withBackground ? () => ({ image: 'background', width: A4.width, height: A4.height }) : undefined,
        header: (currentPage: number, pageCount: number) => ({
            columns: [
                { text: currentPage === 1 ? '' : `${vm.rank.fullName}${vm.menteeName ? ` · ${vm.menteeName}` : ''}`, width: '*' },
                { text: `${currentPage} / ${pageCount}`, width: 'auto' },
            ],
            margin: [margins[0], 22, margins[2], 0],
            fontSize: 8,
            color: '#6b7280',
        }),
        content: [...content, { text: `${labels.generatedOn}: ${generated}`, style: 'small', margin: [0, 18, 0, 0] }],
        defaultStyle: defaultStyle(options.font ?? 'Museo'),
        styles: pdfStyles(options.font ?? 'Museo'),
    }
}

/** Text styles of both documents; with Museo the titles use its 900 weight, as in the app. */
function pdfStyles(font: PdfFont): Record<string, unknown> {
    const black = font === 'Museo' ? { font: 'MuseoBlack', bold: false } : { bold: true }
    return {
        ...PDF_STYLES,
        title: { ...PDF_STYLES.title, ...black },
        subtitle: { fontSize: 15, bold: true, alignment: 'center', margin: [0, 0, 0, 10] },
    }
}

function defaultStyle(font: PdfFont): Record<string, unknown> {
    return { font, fontSize: font === 'Museo' ? 10 : 10.5, lineHeight: font === 'Museo' ? 1.25 : 1.2, color: '#111827' }
}

const PDF_STYLES = {
    title: { fontSize: 24, bold: true, alignment: 'center', margin: [0, 0, 0, 8] },
    h2: { fontSize: 14, bold: true, margin: [0, 0, 0, 8] },
    label: { fontSize: 9, bold: true, color: '#374151' },
    small: { fontSize: 8, color: '#6b7280' },
    tableHeader: { bold: true, fontSize: 10 },
    taskTitle: { fontSize: 11.5, bold: true },
    statusBadge: { fontSize: 8.5, bold: true, color: '#374151' },
}

function attachmentImages(vm: AdvancementViewModel, images: PdfImages): Record<string, string> {
    return Object.fromEntries(
        vm.tasks.flatMap((t) => t.attachments).flatMap((a) => (images.attachments?.[a.hash] ? [[imageKey(a.hash), images.attachments[a.hash]!]] : [])),
    )
}

/**
 * Pure: view model → pdfmake definition of the report document ("Sprawozdanie z próby"), in the
 * same frame as the advancement document: rank artwork as background, a title page with the rank
 * icon, name and people, then every task with its status, content, report text, attachment names
 * and photos.
 */
export function buildReportDocDefinition(vm: AdvancementViewModel, options: ReportPdfOptions, images: PdfImages = {}): Record<string, unknown> {
    const { labels, locale } = options
    const font = options.font ?? 'Museo'
    const rl = { ...DEFAULT_REPORT_LABELS, ...labels.reports }
    const withBackground = !!options.background && !!images.background
    const margins = withBackground ? MARGINS_WITH_BACKGROUND : MARGINS_PLAIN
    const generated = vm.generatedAt.toLocaleDateString(locale ?? 'pl-PL', { year: 'numeric', month: 'long', day: 'numeric' })
    const personLine = (label: string, name: string) => ({ text: [{ text: `${label}: `, bold: true }, name || labels.none], alignment: 'center', margin: [0, 2, 0, 0] })
    const count = (status: Status) => vm.tasks.filter((t) => t.status === status).length
    const summary = fill(rl.reportSummary ?? DEFAULT_REPORT_LABELS.reportSummary!, { completed: count(Status.COMPLETED), failed: count(Status.FAILED) })
    const title = rl.reportTitle ?? DEFAULT_REPORT_LABELS.reportTitle!

    const tasks: Content[] =
        vm.tasks.length === 0
            ? [{ text: labels.none, color: '#94a3b8' }]
            : vm.tasks.map((t) => ({
                  margin: [0, 0, 0, 14],
                  stack: [
                      {
                          columns: [
                              { text: `${labels.task} ${t.index}`, style: 'taskTitle', width: '*' },
                              { text: labels.statuses[t.status] ?? t.status, style: 'statusBadge', width: 'auto' },
                          ],
                      },
                      { text: rl.taskContent ?? DEFAULT_REPORT_LABELS.taskContent!, style: 'label', margin: [0, 4, 0, 1] },
                      { text: t.content.trim() || labels.none, color: '#4b5563', margin: [0, 0, 0, 2] },
                      ...reportBlock(t, labels, images),
                  ],
              }))

    return {
        pageSize: 'A4',
        pageMargins: margins,
        info: {
            title: `${title} – ${vm.rank.fullName}${vm.menteeName ? ` – ${vm.menteeName}` : ''}`,
            author: vm.menteeName || undefined,
            subject: vm.rank.fullName,
            creator: 'Droga do sukcesu',
        },
        images: {
            ...(images.icon ? { icon: images.icon } : {}),
            ...(withBackground ? { background: images.background } : {}),
            ...attachmentImages(vm, images),
        },
        background: withBackground ? () => ({ image: 'background', width: A4.width, height: A4.height }) : undefined,
        header: (currentPage: number, pageCount: number) => ({
            columns: [
                { text: currentPage === 1 ? '' : `${title} · ${vm.rank.fullName}${vm.menteeName ? ` · ${vm.menteeName}` : ''}`, width: '*' },
                { text: `${currentPage} / ${pageCount}`, width: 'auto' },
            ],
            margin: [margins[0], 22, margins[2], 0],
            fontSize: 8,
            color: '#6b7280',
        }),
        content: [
            ...(images.icon ? [{ image: 'icon', fit: [150, 190], alignment: 'center', margin: [0, 10, 0, 14] }] : []),
            { text: vm.rank.fullName, style: 'title', color: vm.rank.colorHex },
            { text: title, style: 'subtitle' },
            personLine(labels.mentee, vm.menteeName),
            personLine(labels.mentor, vm.mentorName),
            ...(vm.openedAt ? [personLine(rl.openedOn, pdfDate(vm.openedAt, locale))] : []),
            { text: summary, alignment: 'center', color: '#4b5563', margin: [0, 10, 0, 0] },
            { stack: [{ text: labels.tasks, style: 'h2' }, ...tasks], pageBreak: 'before' },
            { text: `${labels.generatedOn}: ${generated}`, style: 'small', margin: [0, 18, 0, 0] },
        ],
        defaultStyle: defaultStyle(font),
        styles: pdfStyles(font),
    }
}

// ---------------------------------------------------------------------------------------------

type FontFiles = { normal: string; bold: string; italics: string; bolditalics: string }

interface PdfMakeLike {
    createPdf(doc: object): { getBlob(cb?: (b: Blob) => void): Promise<Blob> | void };
    addVirtualFileSystem?(vfs: Record<string, string>): void;
    addFonts?(fonts: Record<string, FontFiles>): void;
    vfs?: Record<string, string>;
    fonts?: Record<string, FontFiles>;
}

let pdfMakePromise: Promise<PdfMakeLike> | null = null

/** pdfmake (~1 MB) is loaded on first use only; works with pdfmake 0.2.x and 0.3.x. */
export function loadPdfMake(): Promise<PdfMakeLike> {
    pdfMakePromise ??= (async () => {
        const [pdfMakeModule, fontsModule] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
        const pdfMake = ((pdfMakeModule as { default?: unknown }).default ?? pdfMakeModule) as PdfMakeLike
        const fonts = ((fontsModule as { default?: unknown }).default ?? fontsModule) as Record<string, unknown>
        const vfs = ((fonts.pdfMake as { vfs?: unknown } | undefined)?.vfs ?? fonts.vfs ?? fonts) as Record<string, string>
        if (typeof pdfMake.addVirtualFileSystem === 'function') pdfMake.addVirtualFileSystem(vfs)
        else pdfMake.vfs = vfs
        return pdfMake
    })().catch((e) => {
        pdfMakePromise = null
        throw e
    })
    return pdfMakePromise
}

const MUSEO_FILES: Record<string, string> = {
    'Museo-500.ttf': museo500Url,
    'Museo-500Italic.ttf': museo500ItalicUrl,
    'Museo-700.ttf': museo700Url,
    'Museo-700Italic.ttf': museo700ItalicUrl,
    'Museo-900.ttf': museo900Url,
}

const MUSEO_FONTS: Record<string, FontFiles> = {
    Museo: { normal: 'Museo-500.ttf', bold: 'Museo-700.ttf', italics: 'Museo-500Italic.ttf', bolditalics: 'Museo-700Italic.ttf' },
    MuseoBlack: { normal: 'Museo-900.ttf', bold: 'Museo-900.ttf', italics: 'Museo-900.ttf', bolditalics: 'Museo-900.ttf' },
}

function toBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
}

let museoPromise: Promise<PdfFont> | null = null

/**
 * Registers the app's font (Museo, the same files as the page uses, precached for offline use)
 * with pdfmake. Resolves to the family to use: 'Roboto' when the files could not be loaded.
 */
export function loadPdfFont(pdfMake: PdfMakeLike): Promise<PdfFont> {
    museoPromise ??= (async (): Promise<PdfFont> => {
        const entries = await Promise.all(
            Object.entries(MUSEO_FILES).map(async ([name, url]) => {
                const response = await fetch(url)
                if (!response.ok) throw new Error(`font ${name}: ${response.status}`)
                return [name, toBase64(await response.arrayBuffer())] as const
            }),
        )
        const vfs = Object.fromEntries(entries)
        if (typeof pdfMake.addVirtualFileSystem === 'function') pdfMake.addVirtualFileSystem(vfs)
        else pdfMake.vfs = { ...pdfMake.vfs, ...vfs }
        if (typeof pdfMake.addFonts === 'function') pdfMake.addFonts(MUSEO_FONTS)
        else {
            pdfMake.fonts = {
                Roboto: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Italic.ttf', bolditalics: 'Roboto-MediumItalic.ttf' },
                ...pdfMake.fonts,
                ...MUSEO_FONTS,
            }
        }
        return 'Museo'
    })().catch((e) => {
        console.warn('[pdf] Museo not available, using Roboto', e)
        museoPromise = null
        return 'Roboto'
    })
    return museoPromise
}

function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
    })
}

async function toDataUrl(url: string | undefined): Promise<string | undefined> {
    if (!url) return undefined
    if (url.startsWith('data:')) return url
    try {
        return await blobToDataUrl(await (await fetch(url)).blob())
    } catch {
        return undefined // image is optional
    }
}

function getBlob(doc: ReturnType<PdfMakeLike['createPdf']>): Promise<Blob> {
    return new Promise((resolve, reject) => {
        try {
            const result = doc.getBlob((blob) => resolve(blob)) // 0.2.x
            if (result && typeof (result as Promise<Blob>).then === 'function') (result as Promise<Blob>).then(resolve, reject) // 0.3.x
        } catch (e) {
            reject(e)
        }
    })
}

/** Loads a report photo (JPEG/PNG) by hash, e.g. from the file store; missing ones are skipped. */
export type AttachmentLoader = (hash: string) => Promise<Blob | undefined>

/** Data URLs of the report photos that pdfmake can embed, by hash. */
async function loadPhotos(vm: AdvancementViewModel, loadAttachment: AttachmentLoader | undefined): Promise<Record<string, string>> {
    if (!loadAttachment) return {}
    const photos = vm.tasks.flatMap((t) => t.attachments).filter((a) => a.type === 'image/jpeg' || a.type === 'image/png')
    const entries = await Promise.all(
        photos.map(async (a) => {
            const blob = await loadAttachment(a.hash).catch(() => undefined)
            return [a.hash, blob ? await blobToDataUrl(blob).catch(() => undefined) : undefined] as const
        }),
    )
    const attachments: Record<string, string> = {}
    for (const [hash, url] of entries) if (url) attachments[hash] = url
    return attachments
}

export async function buildAdvancementPdf(
    vm: AdvancementViewModel,
    options: PdfOptions,
    imageUrls: { icon?: string; background?: string },
    loadAttachment?: AttachmentLoader,
): Promise<Blob> {
    const [pdfMake, icon, background, attachments] = await Promise.all([
        loadPdfMake(),
        toDataUrl(imageUrls.icon),
        options.background ? toDataUrl(imageUrls.background) : Promise.resolve(undefined),
        vm.includeReports ? loadPhotos(vm, loadAttachment) : Promise.resolve({}),
    ])
    const font = await loadPdfFont(pdfMake)
    return getBlob(pdfMake.createPdf(buildDocDefinition(vm, { ...options, font }, { icon, background, attachments })))
}

/** The report document ("Sprawozdanie z próby") with the photos embedded. */
export async function buildReportPdf(
    vm: AdvancementViewModel,
    options: ReportPdfOptions,
    imageUrls: { icon?: string; background?: string },
    loadAttachment?: AttachmentLoader,
): Promise<Blob> {
    const [pdfMake, icon, background, attachments] = await Promise.all([
        loadPdfMake(),
        toDataUrl(imageUrls.icon),
        options.background ? toDataUrl(imageUrls.background) : Promise.resolve(undefined),
        loadPhotos(vm, loadAttachment),
    ])
    const font = await loadPdfFont(pdfMake)
    return getBlob(pdfMake.createPdf(buildReportDocDefinition(vm, { ...options, font }, { icon, background, attachments })))
}

/** ASCII file-name part: "Ćwik Łoś" → "cwik-los". */
export function fileSlug(s: string): string {
    return s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/ł/g, 'l')
        .replace(/Ł/g, 'L')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase()
}

export function pdfFileName(vm: AdvancementViewModel): string {
    return [fileSlug(vm.rank.fullName), fileSlug(vm.menteeName)].filter(Boolean).join('-') + '.pdf'
}

/** "sprawozdanie-przewodnik-jan-kowalski" (+ extension). */
export function reportFileBase(vm: AdvancementViewModel, prefix = 'sprawozdanie'): string {
    return [fileSlug(prefix), fileSlug(vm.rank.fullName), fileSlug(vm.menteeName)].filter(Boolean).join('-')
}
