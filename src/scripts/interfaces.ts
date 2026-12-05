// ==========================================
// 1. ENUMS
// ==========================================

export enum Status {
    DRAFT = 'DRAFT',
    CREATED = 'CREATED',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
}

export const ALL_STATUSES: readonly Status[] = Object.values(Status)

export function isStatus(value: unknown): value is Status {
    return typeof value === 'string' && (ALL_STATUSES as readonly string[]).includes(value)
}

/**
 * Status of a stored task. "PENDING" ("Wysłane") was removed; tasks that still have it (older
 * data, backups, devices with an older version) count as in progress. Unknown values: created.
 */
export function normalizeStatus(value: unknown): Status {
    if (isStatus(value)) return value
    if (value === 'PENDING') return Status.IN_PROGRESS
    return Status.CREATED
}

/** A task is closed when it is completed or failed; only then can the report be written. */
export function isClosedStatus(status: Status): boolean {
    return status === Status.COMPLETED || status === Status.FAILED
}

// ==========================================
// 2. STATIC CATALOG (bundled JSON, never synchronised)
// ==========================================

export interface IRank {
    id: number;
    fullName: string;
    /** Lower-case genitive for "próba na stopień …" ("podharcmistrza"). */
    genitiveName: string;
    shortName: string;
    idea: string;
    startRequirements: string[];
    endRequirements: string[];
    colorHex: string;
}

export interface IRequirement {
    id: number;
    number: string;
    content: string;
    rankId: number;
}

// ==========================================
// 3. USER DATA (stored in the Yjs document, ids are UUIDs)
// ==========================================

/** A person: mentee (harcerz) or mentor (opiekun). Stored in the `people` map. */
export interface IUser {
    id: string;
    fullName: string;
}

export interface IRankInProgress {
    id: string;
    rankId: number;
    /** Mentee working on the rank. */
    personId: string;
    mentorId: string;
    createdAt: number;
    /**
     * When the advancement was opened (start of the "próba"), or null while it is being planned.
     * After opening, a task is changed with "Zmień zadanie" and the previous version is archived.
     */
    openedAt: number | null;
}

export interface ITask {
    id: string;
    rankInProgressId: string;
    requirementIds: number[];
    content: string;
    status: Status;
    /**
     * Selected fragments of the rank idea. The full idea split into words means
     * "nothing selected yet" (kept for compatibility with data created before 2.0).
     */
    partIdea: string[];
    order: number;
    createdAt: number;
    /** The task's report ("sprawozdanie"), written while or after doing the task. */
    report: string;
    /** Files attached to the report, oldest first. */
    attachments: IAttachment[];
    /** Archived versions, oldest first; the current version is number `versions.length + 1`. */
    versions: ITaskVersion[];
    /** When the current version replaced the previous one (absent for version 1). */
    revisedAt?: number;
}

/** What a task says; the part of a task that is versioned. */
export interface ITaskDefinition {
    content: string;
    requirementIds: number[];
    partIdea: string[];
}

/** A previous version of a task, kept when the task was changed during the advancement. */
export interface ITaskVersion extends ITaskDefinition {
    /** 1-based version number. */
    number: number;
    /** When this version was replaced. */
    replacedAt: number;
    /** Why it was replaced (optional, written by the person making the change). */
    reason: string;
    /** Who made the change ("Piszę jako" on that device), if chosen. */
    changedById?: string;
    changedByName?: string;
}

export interface ITaskComment {
    id: string;
    taskId: string;
    authorId: string;
    date: string;
    content: string;
}

/** What a comment is pinned to: a task, a requirement (within one advancement) or the advancement itself. */
export type CommentTargetType = 'task' | 'requirement' | 'advancement'

export type CommentTarget =
    | { type: 'task'; id: string }
    | { type: 'requirement'; id: number }
    | { type: 'advancement' }

/**
 * A mentor's note or a mentee's reply. Stored in the `comments` map; records written before
 * comments had targets are read as task comments (see Comment.ts).
 */
export interface IComment extends Omit<ITaskComment, 'taskId'> {
    rankInProgressId: string;
    targetType: CommentTargetType;
    /** Task uuid, requirement id as a string, or '' for the advancement. */
    targetId: string;
    /** Set for task comments (compatibility with versions that only knew task comments). */
    taskId?: string;
    /** Author's name when the comment was written (shown if the person is deleted later). */
    authorName: string;
    /** ISO date of the last content edit. */
    editedAt?: string;
    resolved: boolean;
    resolvedAt?: string;
    resolvedById?: string;
}

/**
 * A file attached to a task's report. Only this metadata lives in the synchronised document;
 * the bytes are stored on each device by content hash (src/scripts/files) and copied between
 * devices on their own channel.
 */
export interface IAttachment {
    id: string;
    name: string;
    /** MIME type: image/* or application/pdf. */
    type: string;
    /** Bytes. */
    size: number;
    /** SHA-256 of the bytes (hex): the key of the file on every device. */
    hash: string;
    createdAt: number;
    width?: number;
    height?: number;
}
