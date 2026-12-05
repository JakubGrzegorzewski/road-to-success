import { Status } from './interfaces'

export function statusLabelKey(status: Status): string {
    return `statusOptions.${status.toLowerCase()}`
}

/** Colour token of a task status: trail waypoints, status pickers and progress bars (docs/DESIGN.md). */
export function statusColor(status: Status | undefined): string {
    switch (status) {
        case Status.IN_PROGRESS:
            return 'var(--status-in-progress)'
        case Status.COMPLETED:
            return 'var(--status-completed)'
        case Status.FAILED:
            return 'var(--status-failed)'
        default:
            return 'var(--status-created)'
    }
}
