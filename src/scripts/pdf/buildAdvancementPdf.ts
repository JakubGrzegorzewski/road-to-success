import { formatCalendarDate } from '@/scripts/dates'
import type { AdvancementViewModel, AttachmentRow, CommentRow, TaskRow } from './advancementViewModel'
import { attachmentTitle, emphasisColor, parseReportText, type TextBlock, type TextRun } from './reportText'
import { appendPdfParts, type AppendedPart } from './appendPdf'
import museo500Url from '@/assets/fonts/Museo-500.ttf?url'
import museo500ItalicUrl from '@/assets/fonts/Museo-500Italic.ttf?url'
import museo700Url from '@/assets/fonts/Museo-700.ttf?url'
import museo700ItalicUrl from '@/assets/fonts/Museo-700Italic.ttf?url'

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
    ideaFragment: string;
    none: string;
    /** Needed only when the view model includes comments. */
    comments?: CommentLabels;
    /** Needed only when the view model includes reports or versions, and for the report document. */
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
    /** Title of the report document: "Podsumowanie próby na stopień {rankGenitive}" ({rank}: the rank's name). */
    reportTitle?: string;
    /** "Lista załączników" */
    attachmentList?: string;
    /** "Załącznik {n} – {name}" */
    attachmentEntry?: string;
}

const DEFAULT_REPORT_LABELS: Required<ReportLabels> = {
    report: 'Sprawozdanie',
    reports: 'Sprawozdania',
    attachments: 'Załączniki',
    versions: 'Poprzednie wersje zadań',
    versionNote: 'wersja {n}, zmieniona {date}',
    previousVersion: 'Wersja {n} (zastąpiona {date})',
    reason: 'Powód zmiany',
    reportTitle: 'Podsumowanie próby na stopień {rankGenitive}',
    attachmentList: 'Lista załączników',
    attachmentEntry: 'Załącznik {n} – {name}',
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
    /**
     * Put the attachments themselves (photos and PDF files) after the list of attachments, so that
     * the report is a single file. Otherwise the report only names them (they go in the ZIP).
     */
    appendAttachments?: boolean;
}

/** 'Museo' is the app's font (docs/DESIGN.md); 'Roboto' is pdfmake's built-in fallback. */
export type PdfFont = 'Museo' | 'Roboto'

export interface PdfImages {
    icon?: string;
    background?: string;
    /** Report photos as data URLs (JPEG/PNG), by file hash. Others are listed by name only. */
    attachments?: Record<string, string>;
}

type Content = Record<string, unknown> | string | Content[]
type Margins = [number, number, number, number]

// The frame of both documents follows the sample report: A4 with 2.54 cm margins, headings in the
// rank colour, 12 pt text. The rank artwork has a coloured band on the right (from 555 pt) and the
// organisation logos at the bottom (from 772 pt, up to 519 pt from the left), so with it the bottom
// margin is a little larger and the page number sits in the corner between the logos and the band.
const A4 = { width: 595.28, height: 841.89 }
const MARGINS_WITH_BACKGROUND: Margins = [72, 72, 72, 80]
const MARGINS_PLAIN: Margins = [72, 72, 72, 72]
/** Page number: distance from the right edge and from the top of the bottom margin. */
const PAGE_NUMBER_WITH_BACKGROUND = { right: 47, top: 26 }
const PAGE_NUMBER_PLAIN = { right: 72, top: 22 }
/** The sample report's grey for the people on the title page and the page number. */
const GREY = '#595959'
const MUTED = '#94a3b8'
/** Content box of an A4 page with the margins above. */
const CONTENT_WIDTH = A4.width - 144

/** Page size, margins, rank artwork and the page number (bottom right, none on the title page). */
function pageFrame(withBackground: boolean, numbered = true): Record<string, unknown> {
    const at = withBackground ? PAGE_NUMBER_WITH_BACKGROUND : PAGE_NUMBER_PLAIN
    return {
        pageSize: 'A4',
        pageMargins: withBackground ? MARGINS_WITH_BACKGROUND : MARGINS_PLAIN,
        background: withBackground ? () => ({ image: 'background', width: A4.width, height: A4.height }) : undefined,
        footer: numbered
            ? (currentPage: number) =>
                  currentPage === 1 ? null : { text: String(currentPage), alignment: 'right', fontSize: 10, color: GREY, margin: [0, at.top, at.right, 0] }
            : undefined,
    }
}

/** Title page: the rank icon, the title in the rank colour and the people, as in the sample report. */
function titlePage(title: string, vm: AdvancementViewModel, labels: PdfLabels, images: PdfImages, centred: boolean): Content[] {
    // the report's title page has nothing below the people, so it sits lower, as in the sample
    const iconTop = centred ? 66 : 0
    return [
        ...(images.icon
            ? [{ image: 'icon', fit: [185, 257], alignment: 'center', margin: [0, iconTop, 0, 12] }]
            : centred
              ? [{ text: '', margin: [0, iconTop + 200, 0, 0] }]
              : []),
        { text: title, style: 'title' },
        { text: `${labels.mentee}: ${vm.menteeName || labels.none}`, style: 'person', margin: [0, 22, 0, 8] },
        { text: `${labels.mentor}: ${vm.mentorName || labels.none}`, style: 'person' },
    ]
}

function ideaParagraph(vm: AdvancementViewModel): Content {
    return {
        text: vm.ideaSegments.map((s) =>
            s.highlighted ? { text: s.text, bold: true, decoration: 'underline', decorationColor: vm.rank.colorHex } : s.text,
        ),
        alignment: 'justify',
        margin: [0, 4, 0, 0],
    }
}

function commentBlock(c: CommentRow, labels: PdfLabels, locale: string | undefined): Content {
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    const role = c.role === 'mentor' ? cl.mentor : c.role === 'mentee' ? cl.mentee : ''
    const meta = [role, formatCalendarDate(c.date, locale), c.resolved ? cl.resolved : ''].filter(Boolean).join(' · ')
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

const fill = (template: string, values: Record<string, string | number>) =>
    template.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? String(values[key]) : m))

const imageKey = (hash: string) => `att_${hash}`

function hasReport(t: TaskRow): boolean {
    return t.report.length > 0 || t.attachments.length > 0
}

/** The report text, the attachment names and the photos (two per row), as in the advancement document. */
function reportBlock(t: TaskRow, labels: PdfLabels, images: PdfImages, withHeading = true): Content[] {
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    const photos = t.attachments.filter((a) => images.attachments?.[a.hash])
    const rows: Content[] = []
    for (let i = 0; i < photos.length; i += 2) {
        rows.push({
            columns: photos.slice(i, i + 2).map((a) => ({ image: imageKey(a.hash), fit: [216, 200], width: 216 })),
            columnGap: 12,
            margin: [0, 4, 0, 4],
        })
    }
    return [
        ...(withHeading ? [{ text: rl.report, style: 'label', margin: [0, 6, 0, 2] }] : []),
        t.report ? { text: t.report, margin: [0, 0, 0, 4] } : { text: labels.none, color: MUTED },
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
                    { text: fill(rl.previousVersion, { n: v.number, date: formatCalendarDate(v.replacedAt, locale) }), bold: true },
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
                : { text: labels.none, color: MUTED },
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
    if (vm.tasks.length === 0) return [{ text: labels.none, color: MUTED }]
    const cl = labels.comments ?? DEFAULT_COMMENT_LABELS
    const rl = labels.reports ?? DEFAULT_REPORT_LABELS
    return vm.tasks.map((t) => ({
        unbreakable: t.content.length + t.report.length < 1200 && t.attachments.length === 0 && t.versions.length === 0,
        margin: [0, 0, 0, 14],
        stack: [
            { text: `${labels.task} ${t.index}`, style: 'taskTitle' },
            ...(t.version > 1 && t.revisedAt
                ? [{ text: fill(rl.versionNote, { n: t.version, date: formatCalendarDate(t.revisedAt, locale) }), style: 'small', margin: [0, 1, 0, 0] }]
                : []),
            { text: t.content.trim() || labels.none, margin: [0, 4, 0, 6], color: t.content.trim() ? undefined : MUTED },
            ...(t.ideaFragments.length > 0
                ? [
                      { text: labels.ideaFragment, style: 'label' },
                      { text: t.ideaFragments.join(' … '), italics: true, margin: [0, 2, 0, 6] },
                  ]
                : []),
            { text: labels.requirements, style: 'label' },
            t.requirements.length > 0
                ? { ul: t.requirements.map((r) => ({ text: [{ text: `${r.label}. `, bold: true }, r.content] })), margin: [0, 2, 0, 0], fontSize: 9.5 }
                : { text: labels.none, color: MUTED },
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

    const content: Content[] = [
        ...titlePage(vm.rank.fullName, vm, labels, images, false),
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
        ...pageFrame(withBackground),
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
        content,
        defaultStyle: defaultStyle(options.font ?? 'Museo'),
        styles: pdfStyles(vm.rank.colorHex),
    }
}

/** Text styles of both documents, after the sample report (Museo 500 text, Museo 700 headings). */
function pdfStyles(rankColor: string): Record<string, unknown> {
    return {
        title: { fontSize: 28, bold: true, alignment: 'center', characterSpacing: -0.5, color: rankColor },
        person: { fontSize: 14, bold: true, alignment: 'center', characterSpacing: 0.75, color: GREY },
        h2: { fontSize: 16, bold: true, color: rankColor, margin: [0, 0, 0, 8] },
        h3: { fontSize: 14, bold: true, color: rankColor, alignment: 'justify' },
        taskTitle: { fontSize: 14, bold: true, color: rankColor },
        label: { fontSize: 9, bold: true, color: '#374151' },
        small: { fontSize: 8, color: '#6b7280' },
        tableHeader: { bold: true, fontSize: 10 },
    }
}

function defaultStyle(font: PdfFont): Record<string, unknown> {
    return { font, fontSize: 12, lineHeight: 1.16, color: '#000000' }
}

function attachmentImages(vm: AdvancementViewModel, images: PdfImages): Record<string, string> {
    return Object.fromEntries(
        vm.tasks.flatMap((t) => t.attachments).flatMap((a) => (images.attachments?.[a.hash] ? [[imageKey(a.hash), images.attachments[a.hash]!]] : [])),
    )
}

/** "Podsumowanie próby na stopień podharcmistrza". */
export function reportTitle(vm: AdvancementViewModel, labels: PdfLabels): string {
    const template = labels.reports?.reportTitle ?? DEFAULT_REPORT_LABELS.reportTitle
    return fill(template, { rank: vm.rank.fullName, rankGenitive: vm.rank.genitiveName || vm.rank.fullName })
}

/** "Załącznik 3 – konspekt". */
export function attachmentLine(a: AttachmentRow, labels: PdfLabels): string {
    return fill(labels.reports?.attachmentEntry ?? DEFAULT_REPORT_LABELS.attachmentEntry, { n: a.number, name: attachmentTitle(a.name) })
}

function pdfRuns(runs: TextRun[], rankColor: string): Content[] {
    const emphasis = emphasisColor(rankColor)
    return runs.map((r) => {
        if (r.link) return { text: r.text, link: r.link, color: rankColor, decoration: 'underline' }
        if (r.emphasis) return { text: r.text, bold: true, italics: true, color: emphasis }
        if (r.bold) return { text: r.text, bold: true }
        return r.text
    })
}

/**
 * Paragraphs and lists of the report text. The task's content is the heading of its part
 * (style 'h3'), the report under it is justified text with a gap between paragraphs.
 */
function textBlocks(blocks: TextBlock[], rankColor: string, heading: boolean): Content[] {
    const gap = heading ? 4 : 10
    const out: Content[] = blocks.map((b) =>
        b.kind === 'paragraph'
            ? { text: pdfRuns(b.runs, rankColor), ...(heading ? { style: 'h3' } : { alignment: 'justify' }), margin: [0, 0, 0, gap] }
            : { ul: b.items.map((runs) => ({ text: pdfRuns(runs, rankColor) })), ...(heading ? { style: 'h3' } : {}), margin: [0, 0, 0, gap] },
    )
    // the first paragraph of the report sits 10 pt below the heading
    const last = out[out.length - 1] as Record<string, unknown> | undefined
    if (heading && last) last.margin = [0, 0, 0, 10]
    return out
}

/**
 * Pure: view model → pdfmake definition of the report document, after the sample report: a title
 * page ("Podsumowanie próby na stopień …", the rank icon and the people), then every task on its own
 * page with its content as the heading and the report below, and the list of attachments at the end.
 * The rank artwork is the background of every page, the page number is in the bottom-right corner.
 */
export function buildReportDocDefinition(vm: AdvancementViewModel, options: ReportPdfOptions, images: PdfImages = {}): Record<string, unknown> {
    const { labels } = options
    const font = options.font ?? 'Museo'
    const rl = { ...DEFAULT_REPORT_LABELS, ...labels.reports }
    const rankColor = vm.rank.colorHex
    const withBackground = !!options.background && !!images.background
    const title = reportTitle(vm, labels)
    const attachments = vm.tasks.flatMap((t) => t.attachments)

    const task = (t: TaskRow): Content[] => [
        ...(t.content.trim() ? textBlocks(parseReportText(t.content), rankColor, true) : [{ text: labels.none, style: 'h3', margin: [0, 0, 0, 10] }]),
        ...(t.report ? textBlocks(parseReportText(t.report), rankColor, false) : [{ text: labels.none, color: MUTED }]),
        ...(t.attachments.length > 0
            ? [
                  { text: `${rl.attachments}:`, bold: true, margin: [0, 4, 0, 4] },
                  ...t.attachments.map((a) => ({ text: attachmentLine(a, labels), margin: [0, 0, 0, 4] })),
              ]
            : []),
    ]

    return {
        ...pageFrame(withBackground),
        info: {
            title: `${title}${vm.menteeName ? ` – ${vm.menteeName}` : ''}`,
            author: vm.menteeName || undefined,
            subject: vm.rank.fullName,
            creator: 'Droga do sukcesu',
        },
        images: {
            ...(images.icon ? { icon: images.icon } : {}),
            ...(withBackground ? { background: images.background } : {}),
        },
        content: [
            ...titlePage(title, vm, labels, images, true),
            ...(vm.tasks.length === 0
                ? [{ text: labels.none, color: MUTED, pageBreak: 'before' }]
                : vm.tasks.map((t) => ({ stack: task(t), pageBreak: 'before' }))),
            ...(attachments.length > 0
                ? [
                      {
                          stack: [
                              { text: rl.attachmentList, style: 'h2' },
                              ...attachments.map((a) => ({ text: attachmentLine(a, labels), margin: [0, 0, 0, 8] })),
                          ],
                          pageBreak: 'before',
                      },
                  ]
                : []),
        ],
        defaultStyle: defaultStyle(font),
        styles: pdfStyles(rankColor),
    }
}

/**
 * Pure: the photos of the report as pages of their own ("Załącznik 3 – zbiorka" and the photo), in
 * the report's frame but without page numbers: they go after the report, between attached PDF files,
 * when the report is a single file. `images.attachments` holds the photos that are on this device.
 */
export function buildAttachmentPagesDocDefinition(
    vm: AdvancementViewModel,
    options: ReportPdfOptions,
    images: PdfImages,
): { definition: Record<string, unknown>; numbers: number[] } {
    const withBackground = !!options.background && !!images.background
    const photos = vm.tasks.flatMap((t) => t.attachments).filter((a) => images.attachments?.[a.hash])
    const margins = withBackground ? MARGINS_WITH_BACKGROUND : MARGINS_PLAIN
    const height = A4.height - margins[1] - margins[3] - 40
    return {
        numbers: photos.map((a) => a.number),
        definition: {
            ...pageFrame(withBackground, false),
            images: {
                ...(withBackground ? { background: images.background } : {}),
                ...Object.fromEntries(photos.map((a) => [imageKey(a.hash), images.attachments![a.hash]!])),
            },
            content: photos.map((a, i) => ({
                stack: [
                    { text: attachmentLine(a, options.labels), style: 'h3', margin: [0, 0, 0, 10] },
                    { image: imageKey(a.hash), fit: [CONTENT_WIDTH, height], alignment: 'center' },
                ],
                ...(i > 0 ? { pageBreak: 'before' } : {}),
            })),
            defaultStyle: defaultStyle(options.font ?? 'Museo'),
            styles: pdfStyles(vm.rank.colorHex),
        },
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
}

const MUSEO_FONTS: Record<string, FontFiles> = {
    Museo: { normal: 'Museo-500.ttf', bold: 'Museo-700.ttf', italics: 'Museo-500Italic.ttf', bolditalics: 'Museo-700Italic.ttf' },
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

export interface ReportPdfResult {
    blob: Blob;
    /** Attachments that should have been appended but are not on this device yet. */
    missing: number;
    /** Attachments that could not be appended (a damaged or password-protected PDF, another image type). */
    failed: number;
}

async function toBytes(blob: Blob): Promise<Uint8Array> {
    return new Uint8Array(await blob.arrayBuffer())
}

/**
 * The report document. With `appendAttachments` the attachments follow the list of attachments, in
 * their order: photos as pages of their own ("Załącznik 3 – …" and the photo), PDF files page by
 * page as they are. Otherwise the report only names them (the ZIP carries the files).
 */
export async function buildReportPdf(
    vm: AdvancementViewModel,
    options: ReportPdfOptions,
    imageUrls: { icon?: string; background?: string },
    loadAttachment?: AttachmentLoader,
): Promise<ReportPdfResult> {
    const [pdfMake, icon, background] = await Promise.all([
        loadPdfMake(),
        toDataUrl(imageUrls.icon),
        options.background ? toDataUrl(imageUrls.background) : Promise.resolve(undefined),
    ])
    const font = await loadPdfFont(pdfMake)
    const withFont = { ...options, font }
    const report = await getBlob(pdfMake.createPdf(buildReportDocDefinition(vm, withFont, { icon, background })))
    const attachments = vm.tasks.flatMap((t) => t.attachments)
    if (!options.appendAttachments || attachments.length === 0) return { blob: report, missing: 0, failed: 0 }

    const files = await Promise.all(attachments.map(async (a) => (loadAttachment ? await loadAttachment(a.hash).catch(() => undefined) : undefined)))
    const photos: Record<string, string> = {}
    const parts: AppendedPart[] = []
    let missing = 0
    let failed = 0
    for (const [i, a] of attachments.entries()) {
        const file = files[i]
        if (!file) missing++
        else if (a.type === 'image/jpeg' || a.type === 'image/png') {
            const url = await blobToDataUrl(file).catch(() => undefined)
            if (url) photos[a.hash] = url
            else failed++
        } else if (a.type === 'application/pdf') parts.push({ number: a.number, pdf: await toBytes(file) })
        else failed++
    }
    const pages = buildAttachmentPagesDocDefinition(vm, withFont, { background, attachments: photos })
    pages.numbers.forEach((number, page) => parts.push({ number, page }))
    parts.sort((a, b) => a.number - b.number)
    const photoPages = pages.numbers.length > 0 ? await toBytes(await getBlob(pdfMake.createPdf(pages.definition))) : null
    const merged = await appendPdfParts(await toBytes(report), photoPages, parts)
    return { blob: new Blob([merged.bytes as BlobPart], { type: 'application/pdf' }), missing, failed: failed + merged.failed }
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
