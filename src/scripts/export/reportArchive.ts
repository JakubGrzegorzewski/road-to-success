import type { AdvancementViewModel } from '@/scripts/pdf/advancementViewModel'
import { fileSlug } from '@/scripts/pdf/buildAdvancementPdf'

/**
 * The report as a ZIP archive: the report PDF plus every attachment in its original form
 * (PDF files cannot be embedded in the report PDF itself):
 *
 *   sprawozdanie-przewodnik-jan-kowalski.pdf
 *   zalaczniki/zadanie-1/konspekt.pdf
 *   zalaczniki/zadanie-2/zdjecie.jpg
 *
 * Files are stored without compression: photos and PDFs are compressed already.
 */

export interface ArchiveNames {
    /** Folder with the attachments ("zalaczniki"). */
    folder: string;
    /** Task folder prefix ("zadanie" → "zadanie-2"). */
    task: string;
}

export interface ArchiveEntry {
    hash: string;
    path: string;
}

/** A file name that is safe inside a ZIP on every system. */
function safeName(name: string): string {
    // eslint-disable-next-line no-control-regex
    const cleaned = name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '')
    return cleaned || 'plik'
}

function withSuffix(name: string, n: number): string {
    const dot = name.lastIndexOf('.')
    return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

/** Where each attachment goes in the archive; names are unique within a task folder. */
export function archiveEntries(vm: AdvancementViewModel, names: ArchiveNames): ArchiveEntry[] {
    const folder = fileSlug(names.folder) || 'zalaczniki'
    const task = fileSlug(names.task) || 'zadanie'
    const out: ArchiveEntry[] = []
    for (const t of vm.tasks) {
        const used = new Set<string>()
        for (const a of t.attachments) {
            const base = safeName(a.name)
            let name = base
            for (let n = 2; used.has(name.toLowerCase()); n++) name = withSuffix(base, n)
            used.add(name.toLowerCase())
            out.push({ hash: a.hash, path: `${folder}/${task}-${t.index}/${name}` })
        }
    }
    return out
}

export interface ReportArchive {
    blob: Blob;
    /** Attachments that are not on this device yet (left out). */
    missing: number;
}

export async function buildReportArchive(
    vm: AdvancementViewModel,
    pdf: { blob: Blob; name: string },
    names: ArchiveNames,
    loadFile: (hash: string) => Promise<Uint8Array | undefined>,
): Promise<ReportArchive> {
    const { zipSync } = await import('fflate')
    const files: Record<string, [Uint8Array, { level: 0; mtime: Date }]> = {}
    const mtime = vm.generatedAt
    files[pdf.name] = [new Uint8Array(await pdf.blob.arrayBuffer()), { level: 0, mtime }]
    let missing = 0
    for (const entry of archiveEntries(vm, names)) {
        const data = await loadFile(entry.hash).catch(() => undefined)
        if (data) files[entry.path] = [data, { level: 0, mtime }]
        else missing++
    }
    const zipped = zipSync(files)
    return { blob: new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), missing }
}
