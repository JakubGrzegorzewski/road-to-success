import * as Y from 'yjs'
import { isStatus, Status, type IAttachment, type IRequirement, type ITask, type ITaskDefinition, type ITaskVersion } from '../interfaces'
import {
    ensureNestedMap,
    ensureNestedText,
    getDoc,
    getMaps,
    LOCAL_ORIGIN,
    readNumber,
    readString,
    readReport,
    readStringArray,
    REPORT_PREFIX,
    reportText,
    type RecordMap,
} from '../store/doc'
import { newId } from '../store/ids'
import { storeReady } from '../store/persistence'
import { applyStringToYText } from '../store/yText'
import { Rank } from './Rank'
import { Requirement } from './Requirement'

export function readTaskRequirementIds(m: RecordMap): number[] {
    const set = m.get('requirementIds')
    if (set instanceof Y.Map) {
        return [...set.keys()]
            .map(Number)
            .filter((n) => Number.isFinite(n))
            .sort((a, b) => a - b)
    }
    return []
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const numbers = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [])
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function readAttachment(id: string, v: unknown): (IAttachment & { taskId: string }) | null {
    if (!isRecord(v) || !/^[0-9a-f]{64}$/.test(str(v.hash)) || !str(v.taskId)) return null
    return {
        id,
        taskId: str(v.taskId),
        name: str(v.name) || 'plik',
        type: str(v.type) || 'application/octet-stream',
        size: num(v.size),
        hash: str(v.hash),
        createdAt: num(v.createdAt),
        ...(num(v.width) > 0 && num(v.height) > 0 ? { width: num(v.width), height: num(v.height) } : {}),
    }
}

function readVersion(v: unknown): (ITaskVersion & { taskId: string }) | null {
    if (!isRecord(v) || !str(v.taskId)) return null
    return {
        taskId: str(v.taskId),
        number: 0,
        content: str(v.content),
        requirementIds: numbers(v.requirementIds),
        partIdea: strings(v.partIdea),
        replacedAt: num(v.replacedAt),
        reason: str(v.reason),
        ...(str(v.changedById) ? { changedById: str(v.changedById) } : {}),
        ...(str(v.changedByName) ? { changedByName: str(v.changedByName) } : {}),
    }
}

export interface TaskExtras {
    attachments: Map<string, IAttachment[]>;
    versions: Map<string, ITaskVersion[]>;
}

/**
 * Attachments and previous versions grouped by task, in one pass over their maps.
 * Malformed entries from other devices are skipped. Attachments are oldest first; versions are
 * numbered by date (two devices changing a task at the same time both archive a version).
 */
export function collectTaskExtras(maps = getMaps(), onlyTask?: string): TaskExtras {
    const attachments = new Map<string, IAttachment[]>()
    const versions = new Map<string, ITaskVersion[]>()
    maps.attachments.forEach((v, id) => {
        const a = readAttachment(id, v)
        if (!a || (onlyTask && a.taskId !== onlyTask)) return
        const { taskId, ...attachment } = a
        const list = attachments.get(taskId) ?? []
        list.push(attachment)
        attachments.set(taskId, list)
    })
    maps.taskVersions.forEach((v) => {
        const r = readVersion(v)
        if (!r || (onlyTask && r.taskId !== onlyTask)) return
        const { taskId, ...version } = r
        const list = versions.get(taskId) ?? []
        list.push(version)
        versions.set(taskId, list)
    })
    for (const list of attachments.values()) list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    for (const list of versions.values()) {
        list.sort((a, b) => a.replacedAt - b.replacedAt || a.content.localeCompare(b.content) || a.reason.localeCompare(b.reason))
        list.forEach((v, i) => (v.number = i + 1))
    }
    return { attachments, versions }
}

function read(id: string, m: RecordMap, extras: TaskExtras = collectTaskExtras(getMaps(), id)): ITask {
    const status = m.get('status')
    const revisedAt = readNumber(m, 'revisedAt')
    return {
        id,
        rankInProgressId: readString(m, 'rankInProgressId'),
        requirementIds: readTaskRequirementIds(m),
        content: readString(m, 'content'),
        status: isStatus(status) ? status : Status.CREATED,
        partIdea: readStringArray(m, 'partIdea'),
        order: readNumber(m, 'order'),
        createdAt: readNumber(m, 'createdAt'),
        report: readReport(id, m.doc ?? getDoc()),
        attachments: extras.attachments.get(id) ?? [],
        versions: extras.versions.get(id) ?? [],
        ...(revisedAt > 0 ? { revisedAt } : {}),
    }
}

/** True when a task says nothing yet (no text, no requirements, no idea fragment chosen). */
export function isDefinitionEmpty(d: ITaskDefinition, ideaWordCount?: number): boolean {
    const wholeIdea = ideaWordCount !== undefined && d.partIdea.length === ideaWordCount
    return d.content.trim() === '' && d.requirementIds.length === 0 && (d.partIdea.length === 0 || wholeIdea)
}

export function sameDefinition(a: ITaskDefinition, b: ITaskDefinition): boolean {
    const ids = (x: number[]) => [...x].sort((p, q) => p - q).join(',')
    return a.content === b.content && ids(a.requirementIds) === ids(b.requirementIds) && JSON.stringify(a.partIdea) === JSON.stringify(b.partIdea)
}

/** Every attachment hash used by a task of an existing advancement. */
export function collectAttachmentHashes(maps = getMaps()): Set<string> {
    const out = new Set<string>()
    maps.attachments.forEach((v, id) => {
        const a = readAttachment(id, v)
        const task = a ? maps.tasks.get(a.taskId) : undefined
        if (a && task && maps.ranksInProgress.has(readString(task, 'rankInProgressId'))) out.add(a.hash)
    })
    return out
}

export type TaskTextField = 'content' | 'report'

const byOrder = (a: ITask, b: ITask) => a.order - b.order || a.createdAt - b.createdAt || a.id.localeCompare(b.id)

/** Must run inside a transaction: deletes matching tasks with their comments, attachments, versions and reports. */
export function deleteTasksWhere(predicate: (task: RecordMap, id: string) => boolean): void {
    const { tasks, comments, attachments, taskVersions } = getMaps()
    const taskIds: string[] = []
    tasks.forEach((t, id) => {
        if (predicate(t, id)) taskIds.push(id)
    })
    if (taskIds.length === 0) return
    const doomed = new Set(taskIds)
    const commentIds: string[] = []
    comments.forEach((c, id) => {
        if (doomed.has(readString(c, 'taskId'))) commentIds.push(id)
    })
    commentIds.forEach((id) => comments.delete(id))
    for (const map of [attachments, taskVersions]) {
        const ids: string[] = []
        map.forEach((v, id) => {
            if (isRecord(v) && doomed.has(str(v.taskId))) ids.push(id)
        })
        ids.forEach((id) => map.delete(id))
    }
    // root-level texts cannot be removed, only emptied
    const doc = getDoc()
    for (const id of taskIds) {
        if (!doc.share.has(REPORT_PREFIX + id)) continue
        const text = reportText(id)
        if (text.length > 0) text.delete(0, text.length)
    }
    taskIds.forEach((id) => tasks.delete(id))
}

function taskMap(id: string | undefined): RecordMap {
    if (!id) throw new Error('task id is undefined')
    const m = getMaps().tasks.get(id)
    if (!m) throw new Error(`task with id ${id} not found`)
    return m
}

/** Tasks of an advancement — `tasks` map of the Yjs document. */
export class Task {
    /** All tasks whose advancement still exists (orphans from concurrent deletes are hidden). */
    static async getAll(): Promise<ITask[]> {
        await storeReady()
        const maps = getMaps()
        const { tasks, ranksInProgress } = maps
        const extras = collectTaskExtras(maps)
        const out: ITask[] = []
        tasks.forEach((m, id) => {
            const task = read(id, m, extras)
            if (ranksInProgress.has(task.rankInProgressId)) out.push(task)
        })
        return out.sort(byOrder)
    }

    static async findById(id: string | undefined | null): Promise<ITask | undefined> {
        await storeReady()
        if (!id) return undefined
        const m = getMaps().tasks.get(id)
        return m ? read(id, m) : undefined
    }

    static async getById(id: string): Promise<ITask> {
        const task = await Task.findById(id)
        if (!task) throw new Error(`task with id ${id} not found`)
        return task
    }

    static async getByRankInProgressId(id: string): Promise<ITask[]> {
        await storeReady()
        const maps = getMaps()
        const extras = collectTaskExtras(maps)
        const out: ITask[] = []
        maps.tasks.forEach((m, taskId) => {
            if (readString(m, 'rankInProgressId') === id) out.push(read(taskId, m, extras))
        })
        return out.sort(byOrder)
    }

    static async getRequirementStatus(id: string, rankId: number): Promise<{ isCompleted: boolean; requirement: IRequirement }[]> {
        const task = await Task.getById(id)
        return Requirement.findByRankId(rankId).map((requirement) => ({
            isCompleted: task.requirementIds.includes(requirement.id),
            requirement,
        }))
    }

    /** New task; `partIdea` starts as the whole idea (= nothing selected yet). */
    static async add(rankInProgressId: string | undefined): Promise<ITask> {
        if (rankInProgressId === undefined) throw new Error('rankInProgressId is undefined')
        await storeReady()
        const { ranksInProgress, tasks } = getMaps()
        const rip = ranksInProgress.get(rankInProgressId)
        if (!rip) throw new Error(`rankInProgress with id ${rankInProgressId} not found`)
        const rank = Rank.find(readNumber(rip, 'rankId', Rank.default().id))
        if (!rank) throw new Error(`rank with id ${readNumber(rip, 'rankId')} not found`)

        let order = 0
        tasks.forEach((t) => {
            if (readString(t, 'rankInProgressId') === rankInProgressId) order = Math.max(order, readNumber(t, 'order') + 1)
        })
        const task: ITask = {
            id: newId(),
            rankInProgressId,
            requirementIds: [],
            content: '',
            status: Status.CREATED,
            partIdea: rank.idea.split(' '),
            order,
            createdAt: Date.now(),
            report: '',
            attachments: [],
            versions: [],
        }
        getDoc().transact(() => {
            const m = new Y.Map<unknown>()
            tasks.set(task.id, m)
            m.set('rankInProgressId', task.rankInProgressId)
            m.set('content', new Y.Text())
            m.set('status', task.status)
            m.set('requirementIds', new Y.Map<unknown>())
            m.set('partIdea', task.partIdea)
            m.set('order', task.order)
            m.set('createdAt', task.createdAt)
        }, LOCAL_ORIGIN)
        return task
    }

    /**
     * Compatibility API: writes only what differs from the document — content as a text diff,
     * requirements as set additions/removals — so concurrent edits from other devices survive.
     */
    static async update(task: ITask | undefined): Promise<ITask | undefined> {
        if (task === undefined) throw new Error('While trying to update task, passed undefined')
        await storeReady()
        const m = getMaps().tasks.get(task.id)
        if (!m) return undefined
        getDoc().transact(() => {
            if (task.status !== m.get('status')) m.set('status', task.status)
            applyStringToYText(ensureNestedText(m, 'content'), task.content, LOCAL_ORIGIN)
            const set = ensureNestedMap(m, 'requirementIds')
            const wanted = new Set(task.requirementIds.map(String))
            for (const key of [...set.keys()]) if (!wanted.has(key)) set.delete(key)
            for (const key of wanted) if (!set.has(key)) set.set(key, true)
            if (JSON.stringify(readStringArray(m, 'partIdea')) !== JSON.stringify(task.partIdea)) m.set('partIdea', [...task.partIdea])
            if (task.order !== m.get('order')) m.set('order', task.order)
        }, LOCAL_ORIGIN)
        return task
    }

    static async setStatus(id: string, status: Status): Promise<void> {
        await storeReady()
        const m = taskMap(id)
        if (m.get('status') !== status) getDoc().transact(() => m.set('status', status), LOCAL_ORIGIN)
    }

    static async setContent(id: string, content: string): Promise<void> {
        await storeReady()
        const m = taskMap(id)
        getDoc().transact(() => applyStringToYText(ensureNestedText(m, 'content'), content, LOCAL_ORIGIN), LOCAL_ORIGIN)
    }

    /** Adds/removes a requirement; with `selected` omitted it toggles. */
    static async toggleRequirement(id: string, requirementId: number, selected?: boolean): Promise<boolean> {
        await storeReady()
        const m = taskMap(id)
        const key = String(requirementId)
        let result = false
        getDoc().transact(() => {
            const set = ensureNestedMap(m, 'requirementIds')
            result = selected ?? !set.has(key)
            if (result) set.set(key, true)
            else set.delete(key)
        }, LOCAL_ORIGIN)
        return result
    }

    /** Stored atomically (last writer wins). */
    static async setPartIdea(id: string, partIdea: string[]): Promise<void> {
        await storeReady()
        const m = taskMap(id)
        getDoc().transact(() => m.set('partIdea', [...partIdea]), LOCAL_ORIGIN)
    }

    /**
     * Shared text of the task (its content or its report), for collaborative editing
     * (CollaborativeTextarea). Only valid after storeReady().
     */
    static sharedText(id: string, field: TaskTextField = 'content'): Y.Text | undefined {
        const m = getMaps().tasks.get(id)
        if (!m) return undefined
        if (field === 'report') return reportText(id)
        const current = m.get(field)
        if (current instanceof Y.Text) return current
        let created: Y.Text | undefined
        getDoc().transact(() => {
            created = ensureNestedText(m, field)
        }, LOCAL_ORIGIN)
        return created
    }

    static contentText(id: string): Y.Text | undefined {
        return Task.sharedText(id, 'content')
    }

    static async setReport(id: string, report: string): Promise<void> {
        await storeReady()
        taskMap(id)
        getDoc().transact(() => applyStringToYText(reportText(id), report, LOCAL_ORIGIN), LOCAL_ORIGIN)
    }

    /** Adds file metadata to the task's report (the bytes must already be in the file store). */
    static async addAttachment(
        taskId: string,
        file: Omit<IAttachment, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
    ): Promise<IAttachment> {
        await storeReady()
        taskMap(taskId)
        const { attachments } = getMaps()
        // Attachments are listed by createdAt. Files added in one go can land in the same
        // millisecond, so keep the time after the task's newest attachment to preserve their order.
        let createdAt = file.createdAt ?? Date.now()
        if (file.createdAt === undefined) {
            for (const v of attachments.values()) {
                if (isRecord(v) && v.taskId === taskId && num(v.createdAt) >= createdAt) createdAt = num(v.createdAt) + 1
            }
        }
        const attachment: IAttachment = { ...file, id: file.id ?? newId(), createdAt }
        const { id, ...value } = attachment
        getDoc().transact(() => attachments.set(id, { taskId, ...value }), LOCAL_ORIGIN)
        return attachment
    }

    static async removeAttachment(taskId: string, attachmentId: string): Promise<void> {
        await storeReady()
        const { attachments } = getMaps()
        const value = attachments.get(attachmentId)
        if (isRecord(value) && value.taskId === taskId) getDoc().transact(() => attachments.delete(attachmentId), LOCAL_ORIGIN)
    }

    /**
     * Changes a task during an opened advancement: the current version is archived (unless it was
     * still empty) and `next` becomes the current one, in one transaction.
     * Returns false when nothing changed.
     */
    static async revise(
        id: string,
        next: ITaskDefinition,
        options: { reason?: string; by?: { id: string; name: string } | null; now?: number } = {},
    ): Promise<boolean> {
        await storeReady()
        const m = taskMap(id)
        const current = read(id, m)
        if (sameDefinition(current, next)) return false
        const now = options.now ?? Date.now()
        const rip = getMaps().ranksInProgress.get(current.rankInProgressId)
        const rank = Rank.find(rip ? readNumber(rip, 'rankId', Rank.default().id) : undefined)
        const archive = !isDefinitionEmpty(current, rank?.idea.split(' ').length)
        getDoc().transact(() => {
            if (archive) {
                getMaps().taskVersions.set(newId(), {
                    taskId: id,
                    content: current.content,
                    requirementIds: [...current.requirementIds],
                    partIdea: [...current.partIdea],
                    replacedAt: now,
                    reason: (options.reason ?? '').trim(),
                    ...(options.by ? { changedById: options.by.id, changedByName: options.by.name } : {}),
                })
                m.set('revisedAt', now)
            }
            applyStringToYText(ensureNestedText(m, 'content'), next.content, LOCAL_ORIGIN)
            const set = ensureNestedMap(m, 'requirementIds')
            const wanted = new Set(next.requirementIds.map(String))
            for (const key of [...set.keys()]) if (!wanted.has(key)) set.delete(key)
            for (const key of wanted) if (!set.has(key)) set.set(key, true)
            if (JSON.stringify(current.partIdea) !== JSON.stringify(next.partIdea)) m.set('partIdea', [...next.partIdea])
        }, LOCAL_ORIGIN)
        return true
    }

    /** Deletes the task and its comments. */
    static async deleteObject(id: string | undefined): Promise<void> {
        if (id === undefined) throw new Error(`id ${id} not found`)
        await storeReady()
        if (!getMaps().tasks.has(id)) throw new Error(`task with id ${id} not found`)
        getDoc().transact(() => deleteTasksWhere((_t, taskId) => taskId === id), LOCAL_ORIGIN)
    }
}
