/** Calendar day in the display language, shared by the screen preview and PDF. */
export function formatCalendarDate(value: number | string | Date, locale = 'pl-PL', month: 'short' | 'long' = 'short'): string {
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString(locale, { year: 'numeric', month, day: 'numeric' }) : ''
}

/** Local YYYY-MM-DD for date inputs and filenames. */
export function localIsoDay(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
