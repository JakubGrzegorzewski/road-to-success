import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { attachmentTitle, emphasisColor, parseInline, parseReportText, tieSingleLetters } from '@/scripts/pdf/reportText'
import { appendPdfParts } from '@/scripts/pdf/appendPdf'

describe('report text', () => {
    it('makes a paragraph of every line and a list of "- " lines', () => {
        expect(parseReportText('Pierwszy.\n\n\nDrugi.\r\n- jeden\n– dwa\n• trzy\n* cztery\nKoniec.')).toEqual([
            { kind: 'paragraph', runs: [{ text: 'Pierwszy.' }] },
            { kind: 'paragraph', runs: [{ text: 'Drugi.' }] },
            { kind: 'list', items: [[{ text: 'jeden' }], [{ text: 'dwa' }], [{ text: 'trzy' }], [{ text: 'cztery' }]] },
            { kind: 'paragraph', runs: [{ text: 'Koniec.' }] },
        ])
        // a numbered name is not a list
        expect(parseReportText('64. Radomska Drużyna')).toEqual([{ kind: 'paragraph', runs: [{ text: '64. Radomska Drużyna' }] }])
    })

    it('reads **bold**, *emphasis* and links, and leaves lone asterisks alone', () => {
        expect(parseInline('**Gruby** tekst, *wyróżnienie*, 5 * 3 * 2 oraz https://natropie.zhp.pl/sluzba/.')).toEqual([
            { text: 'Gruby', bold: true },
            { text: ' tekst, ' },
            { text: 'wyróżnienie', emphasis: true },
            { text: ', 5 * 3 * 2 oraz ' },
            { text: 'https://natropie.zhp.pl/sluzba/', link: 'https://natropie.zhp.pl/sluzba/' },
            { text: '.' },
        ])
    })

    it('ties one-letter words to the next word, as in Polish typesetting', () => {
        expect(tieSingleLetters('Byłem w lesie i z drużyną, a potem (w domu) „i tak”.')).toBe(
            'Byłem w lesie i z drużyną, a potem (w domu) „i tak”.',
        )
        expect(tieSingleLetters('Ala ma kota')).toBe('Ala ma kota')
    })

    it('names attachments without the extension and derives the emphasis colour from the rank', () => {
        expect(attachmentTitle('Konspekt „Iskra” 2024.pdf')).toBe('Konspekt „Iskra” 2024')
        expect(attachmentTitle('zdjęcie')).toBe('zdjęcie')
        // the sample report: headings #547978-ish, emphasis #5C9996 for the phm colour #467A78
        expect(emphasisColor('#467A78')).toBe('#599a98')
        expect(emphasisColor('nie kolor')).toBe('nie kolor')
    })
})

async function pdfWithPages(sizes: [number, number][]): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    for (const size of sizes) doc.addPage(size)
    return doc.save()
}

describe('attachments appended to the report', () => {
    it('puts photo pages and PDF files after the report, in the order of their numbers', async () => {
        const report = await pdfWithPages([[595, 842], [595, 842]])
        const photos = await pdfWithPages([[595, 841], [595, 840]])
        const konspekt = await pdfWithPages([[300, 200], [300, 201], [300, 202]])
        const result = await appendPdfParts(report, photos, [
            { number: 1, page: 1 },
            { number: 2, pdf: konspekt },
            { number: 3, pdf: new Uint8Array([1, 2, 3]) },
            { number: 4, page: 0 },
        ])
        // the damaged file is skipped and counted
        expect(result.failed).toBe(1)
        const merged = await PDFDocument.load(result.bytes)
        expect(merged.getPages().map((p) => Math.round(p.getHeight()))).toEqual([842, 842, 840, 200, 201, 202, 841])
    })

    it('leaves the report as it is when there is nothing to append', async () => {
        const report = await pdfWithPages([[595, 842]])
        expect((await appendPdfParts(report, null, [])).bytes).toBe(report)
    })
})
