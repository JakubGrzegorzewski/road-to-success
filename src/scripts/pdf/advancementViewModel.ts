import { getIdeaSegments, taskIdeaFragments, type IdeaSegment } from '@/scripts/helperFunctions'
import type { IComment, IRank, IRankInProgress, IRequirement, ITask, IUser, Status } from '@/scripts/interfaces'
import { requirementLabel } from '@/scripts/database/Requirement'
import { authorRole, groupByTarget } from '@/scripts/database/Comment'

/** Which comments go into the report. */
export type CommentScope = 'open' | 'all'

export interface CommentRow {
    id: string;
    author: string;
    role: 'mentor' | 'mentee' | null;
    /** ISO date of writing. */
    date: string;
    content: string;
    resolved: boolean;
    edited: boolean;
}

export interface RequirementRow {
    id: number;
    label: string;
    content: string;
    tasks: { id: string; content: string; status: Status }[];
    comments: CommentRow[];
}

export interface AttachmentRow {
    id: string;
    /** "Załącznik {number}": 1, 2, 3… through every task, in task order. */
    number: number;
    name: string;
    type: string;
    size: number;
    hash: string;
}

export interface VersionRow {
    number: number;
    content: string;
    ideaFragments: string[];
    requirements: { id: number; label: string; content: string }[];
    replacedAt: number;
    reason: string;
    changedByName: string;
}

export interface TaskRow {
    id: string;
    index: number;
    content: string;
    status: Status;
    ideaFragments: string[];
    requirements: { id: number; label: string; content: string }[];
    comments: CommentRow[];
    /** Current version number (1 when the task was never changed after opening). */
    version: number;
    /** When the current version replaced the previous one. */
    revisedAt: number | null;
    /** Empty unless reports were requested. */
    report: string;
    attachments: AttachmentRow[];
    /** Previous versions, oldest first; empty unless requested. */
    versions: VersionRow[];
}

/** Everything a report needs, independent of how it is rendered (screen preview or PDF). */
export interface AdvancementViewModel {
    rankInProgressId: string;
    rank: {
        id: number;
        fullName: string;
        genitiveName: string;
        shortName: string;
        colorHex: string;
        idea: string;
        startRequirements: string[];
        endRequirements: string[];
    };
    menteeName: string;
    mentorName: string;
    ideaSegments: IdeaSegment[];
    requirements: RequirementRow[];
    tasks: TaskRow[];
    /** False when comments were not requested (the rows then have empty `comments`). */
    includeComments: boolean;
    /** "Uwagi ogólne" (comments on the advancement itself). */
    generalComments: CommentRow[];
    /** When the advancement was opened, null while it is planned. */
    openedAt: number | null;
    /** False when reports were not requested (the rows then have empty `report`/`attachments`). */
    includeReports: boolean;
    /** False when previous versions were not requested. */
    includeHistory: boolean;
    generatedAt: Date;
}

export interface AdvancementViewModelInput {
    rankInProgress: IRankInProgress;
    tasks: readonly ITask[];
    requirements: readonly IRequirement[];
    rank: IRank;
    person?: IUser | null;
    mentor?: IUser | null;
    /** Comments of the advancement; omit to leave them out of the report. */
    comments?: readonly IComment[];
    /** People for author names (falls back to the name stored with the comment). */
    people?: readonly IUser[];
    commentScope?: CommentScope;
    /** Put the tasks' reports and attachment lists into the report. */
    includeReports?: boolean;
    /** Put the tasks' previous versions into the report. */
    includeHistory?: boolean;
    now?: Date;
}

/**
 * Text in composed form (NFC). File names from macOS and text pasted from some PDFs come decomposed
 * ("a" + combining ogonek); Museo has no combining marks, so "ą" would print as "a" and an empty box.
 */
export function nfc(text: string): string {
    return text.normalize('NFC')
}

/** Pure function: (advancement, tasks, requirements, rank, mentee, mentor) → view model. */
export function buildAdvancementViewModel(input: AdvancementViewModelInput): AdvancementViewModel {
    const { rankInProgress, rank } = input
    const requirements = input.requirements.filter((r) => r.rankId === rank.id)
    const tasks = [...input.tasks]
        .filter((t) => t.rankInProgressId === rankInProgress.id)
        .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    const labels = new Map(requirements.map((r) => [r.id, requirementLabel(r, requirements)]))

    const includeComments = input.comments !== undefined
    const includeReports = input.includeReports === true
    const includeHistory = input.includeHistory === true
    const requirementRows = (ids: readonly number[]) =>
        requirements.filter((r) => ids.includes(r.id)).map((r) => ({ id: r.id, label: labels.get(r.id) ?? r.number, content: nfc(r.content) }))
    const names = new Map((input.people ?? []).map((p) => [p.id, nfc(p.fullName.trim())]))
    const groups = groupByTarget(
        (input.comments ?? []).filter((c) => c.rankInProgressId === rankInProgress.id && (input.commentScope !== 'open' || !c.resolved)),
    )
    const rows = (key: Parameters<typeof groups.get>[0]): CommentRow[] =>
        (groups.get(key) ?? []).map((c) => ({
            id: c.id,
            author: names.get(c.authorId) || nfc(c.authorName),
            role: authorRole(c.authorId, rankInProgress),
            date: c.date,
            content: nfc(c.content),
            resolved: c.resolved,
            edited: !!c.editedAt,
        }))

    let attachmentNumber = 0

    return {
        rankInProgressId: rankInProgress.id,
        rank: {
            id: rank.id,
            fullName: rank.fullName,
            genitiveName: rank.genitiveName,
            shortName: rank.shortName,
            colorHex: rank.colorHex,
            idea: rank.idea,
            startRequirements: [...rank.startRequirements],
            endRequirements: [...rank.endRequirements],
        },
        menteeName: nfc(input.person?.fullName?.trim() ?? ''),
        mentorName: nfc(input.mentor?.fullName?.trim() ?? ''),
        ideaSegments: getIdeaSegments(rank.idea, tasks),
        requirements: requirements.map((r) => ({
            id: r.id,
            label: labels.get(r.id) ?? r.number,
            content: nfc(r.content),
            tasks: tasks
                .filter((t) => t.requirementIds.includes(r.id))
                .map((t) => ({ id: t.id, content: nfc(t.content), status: t.status })),
            comments: rows(`req:${r.id}`),
        })),
        tasks: tasks.map((t, i) => ({
            id: t.id,
            index: i + 1,
            content: nfc(t.content),
            status: t.status,
            ideaFragments: taskIdeaFragments(t, rank.idea),
            requirements: requirementRows(t.requirementIds),
            comments: rows(`task:${t.id}`),
            version: (t.versions?.length ?? 0) + 1,
            revisedAt: t.revisedAt ?? null,
            report: includeReports ? nfc((t.report ?? '').trim()) : '',
            attachments: includeReports
                ? (t.attachments ?? []).map((a) => ({ id: a.id, number: ++attachmentNumber, name: nfc(a.name), type: a.type, size: a.size, hash: a.hash }))
                : [],
            versions: includeHistory
                ? (t.versions ?? []).map((v) => ({
                      number: v.number,
                      content: nfc(v.content),
                      ideaFragments: taskIdeaFragments(v, rank.idea),
                      requirements: requirementRows(v.requirementIds),
                      replacedAt: v.replacedAt,
                      reason: nfc(v.reason),
                      changedByName: nfc(v.changedByName ?? ''),
                  }))
                : [],
        })),
        includeComments,
        generalComments: rows('adv'),
        openedAt: rankInProgress.openedAt ?? null,
        includeReports,
        includeHistory,
        generatedAt: input.now ?? new Date(),
    }
}
