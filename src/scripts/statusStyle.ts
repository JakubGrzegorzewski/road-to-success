import { Status } from './interfaces'

/** Colour token of a task status: trail waypoints, status pickers and progress bars (docs/DESIGN.md). */
export function statusColor(status: Status | undefined): string {
    switch (status) {
        case Status.IN_PROGRESS:
            return 'var(--status-in-progress)'
        case Status.PENDING:
            return 'var(--status-pending)'
        case Status.COMPLETED:
            return 'var(--status-completed)'
        case Status.FAILED:
            return 'var(--status-failed)'
        default:
            return 'var(--status-created)'
    }
}
