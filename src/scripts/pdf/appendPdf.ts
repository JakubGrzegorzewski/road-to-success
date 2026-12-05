/**
 * Puts the attachments after the report, so that it is a single PDF file: photo pages (made by
 * pdfmake in the report's frame) and attached PDF files, in the order of their numbers.
 * pdf-lib (~0.5 MB) is loaded only when a report with attachments is made.
 */

/** One attachment after the report: a page of the photo document, or a whole PDF file. */
export type AppendedPart = { number: number; page: number } | { number: number; pdf: Uint8Array }

export async function appendPdfParts(
    report: Uint8Array,
    photoPages: Uint8Array | null,
    parts: readonly AppendedPart[],
): Promise<{ bytes: Uint8Array; failed: number }> {
    if (parts.length === 0) return { bytes: report, failed: 0 }
    const { PDFDocument } = await import('pdf-lib')
    const out = await PDFDocument.load(report)
    const photos = photoPages ? await PDFDocument.load(photoPages) : null
    let failed = 0
    for (const part of parts) {
        try {
            // a password-protected file is refused here: its pages could not be read anyway
            const source = 'pdf' in part ? await PDFDocument.load(part.pdf) : photos
            if (!source) throw new Error('no photo pages')
            const pages = await out.copyPages(source, 'pdf' in part ? source.getPageIndices() : [part.page])
            for (const page of pages) out.addPage(page)
        } catch (e) {
            console.warn(`[report] attachment ${part.number} not appended`, e)
            failed++
        }
    }
    return { bytes: await out.save(), failed }
}
