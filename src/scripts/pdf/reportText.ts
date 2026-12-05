/**
 * The report text as paragraphs, lists and runs, shared by the report PDF and its screen preview.
 *
 * The report is written in a plain text field, so formatting is a small, forgiving subset of
 * Markdown:
 * - every line is a paragraph (blank lines are ignored),
 * - a line that starts with "- ", "– ", "• " or "* " is a list item,
 * - `**pogrubienie**` is bold, `*wyróżnienie*` is the emphasis (bold in a lighter shade of the rank colour),
 * - http(s) addresses become links.
 * Anything else, including a lone asterisk, stays as typed.
 */

export interface TextRun {
    text: string;
    bold?: boolean;
    /** `*text*`: bold in a lighter shade of the rank colour (no italic face in the app's font). */
    emphasis?: boolean;
    link?: string;
}

export type TextBlock = { kind: 'paragraph'; runs: TextRun[] } | { kind: 'list'; items: TextRun[][] }

const BULLET = /^[-–•*]\s+/
const INLINE = /\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=[^\s*])([^*]+?)(?<=\S)\*|(https?:\/\/[^\s<>"]+)/g
/** Characters that end a sentence rather than the address it follows. */
const URL_TAIL = /[.,;:!?)\]}"'”»]+$/

/**
 * Polish typesetting: a one-letter word (a, i, o, u, w, z) is not left at the end of a line, it
 * is tied to the next word with a no-break space, as the sample report does by hand.
 */
export function tieSingleLetters(text: string): string {
    return text.replace(/(?<=^|[\s(„"«])([aiouwzAIOUWZ]) +/g, '$1 ')
}

function plainRuns(text: string, style: Omit<TextRun, 'text'> = {}): TextRun[] {
    return text ? [{ text: tieSingleLetters(text), ...style }] : []
}

/** One line → runs of plain, bold, emphasised and linked text. */
export function parseInline(line: string): TextRun[] {
    const runs: TextRun[] = []
    let last = 0
    for (const match of line.matchAll(INLINE)) {
        const start = match.index ?? 0
        runs.push(...plainRuns(line.slice(last, start)))
        const [whole, bold, emphasis, url] = match
        if (bold !== undefined) runs.push(...plainRuns(bold, { bold: true }))
        else if (emphasis !== undefined) runs.push(...plainRuns(emphasis, { emphasis: true }))
        else if (url !== undefined) {
            const tail = url.match(URL_TAIL)?.[0] ?? ''
            const href = url.slice(0, url.length - tail.length)
            runs.push({ text: href, link: href })
            runs.push(...plainRuns(tail))
        }
        last = start + whole.length
    }
    runs.push(...plainRuns(line.slice(last)))
    return runs
}

export function parseReportText(text: string): TextBlock[] {
    const blocks: TextBlock[] = []
    for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
        const line = raw.trim()
        if (!line) continue
        const bullet = line.match(BULLET)
        if (!bullet) {
            blocks.push({ kind: 'paragraph', runs: parseInline(line) })
            continue
        }
        const item = parseInline(line.slice(bullet[0].length))
        const previous = blocks[blocks.length - 1]
        if (previous?.kind === 'list') previous.items.push(item)
        else blocks.push({ kind: 'list', items: [item] })
    }
    return blocks
}

/** "konspekt-zbiorki.pdf" → "konspekt-zbiorki": the attachment as named in the report. */
export function attachmentTitle(name: string): string {
    return name.replace(/\.[^./\\\s]{1,5}$/, '') || name
}

/** A lighter shade of the rank colour for emphasis: phm #467A78 → #5c9996 (as in the sample report). */
export function emphasisColor(hex: string): string {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
    if (!m) return hex
    const [r, g, b] = [m[1], m[2], m[3]].map((c) => parseInt(c!, 16) / 255) as [number, number, number]
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const l = (max + min) / 2
    const d = max - min
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
    let h = 0
    if (d !== 0) {
        if (max === r) h = ((g - b) / d) % 6
        else if (max === g) h = (b - r) / d + 2
        else h = (r - g) / d + 4
    }
    h = (h * 60 + 360) % 360
    const lighter = Math.min(l + 0.1, 0.85)
    const c = (1 - Math.abs(2 * lighter - 1)) * s
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
    const base = lighter - c / 2
    const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
    const hex2 = (v: number) =>
        Math.round((v + base) * 255)
            .toString(16)
            .padStart(2, '0')
    return `#${hex2(r1)}${hex2(g1)}${hex2(b1)}`
}
