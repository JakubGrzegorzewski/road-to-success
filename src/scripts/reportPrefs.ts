import { ref, watch } from 'vue'

/**
 * How the report file carries the attachments (per device, like the PDF options):
 * - 'merge': photos and PDF files at the end of the report, a single PDF file,
 * - 'separate': the report names them, a ZIP has the report and the original files.
 */
export type ReportAttachmentMode = 'merge' | 'separate'

const KEY = 'rts.reportAttachments'

function read(): ReportAttachmentMode {
    try {
        return localStorage.getItem(KEY) === 'separate' ? 'separate' : 'merge'
    } catch {
        return 'merge'
    }
}

/** Shared by the file buttons and the report preview, which shows the attachments only when merged. */
export const reportAttachmentMode = ref<ReportAttachmentMode>(read())

watch(reportAttachmentMode, (mode) => {
    try {
        localStorage.setItem(KEY, mode)
    } catch {
        /* ignore */
    }
})
