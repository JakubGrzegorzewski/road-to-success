import { ALL_STATUSES } from '@/scripts/interfaces'
import { statusLabelKey } from '@/scripts/statusStyle'
import type { PdfLabels } from './buildAdvancementPdf'

/** Both PDF exports use the current UI language. The builder fills numbered references later. */
export function pdfLabels(t: (key: string, values?: Record<string, string>) => string): PdfLabels {
    return {
        title: t('pdf.title'),
        idea: t('advancement.idea'),
        mentee: t('advancement.mentee'),
        mentor: t('advancement.mentor'),
        requirements: t('advancement.requirements'),
        requirement: t('requirement.requirement'),
        tasks: t('advancement.task.tasks'),
        task: t('advancement.task.task'),
        status: t('status'),
        ideaFragment: t('pdf.ideaFragment'),
        none: '—',
        generatedOn: t('pdf.generatedOn'),
        statuses: Object.fromEntries(ALL_STATUSES.map(status => [status, t(statusLabelKey(status))])) as PdfLabels['statuses'],
        comments: {
            title: t('pdf.comments'),
            general: t('advancement.comment.general'),
            appendix: t('pdf.commentsAppendix'),
            resolved: t('advancement.comment.resolved'),
            mentor: t('advancement.comment.roleMentor'),
            mentee: t('advancement.comment.roleMentee'),
            taskRef: t('pdf.taskRef', { n: '{n}' }),
            requirementRef: t('pdf.requirementRef', { label: '{label}' }),
            generalRef: t('pdf.generalRef'),
        },
        reports: {
            report: t('pdf.report'),
            reports: t('pdf.reports'),
            attachments: t('pdf.attachments'),
            versions: t('pdf.versions'),
            versionNote: t('pdf.versionNote', { n: '{n}', date: '{date}' }),
            previousVersion: t('pdf.previousVersion', { n: '{n}', date: '{date}' }),
            reason: t('pdf.reason'),
            openedOn: t('pdf.openedOn'),
            reportTitle: t('advancement.reportTab.title'),
            taskContent: t('advancement.reportTab.taskContent'),
            reportSummary: t('advancement.reportTab.pdfSummary', { completed: '{completed}', failed: '{failed}' }),
        },
    }
}
