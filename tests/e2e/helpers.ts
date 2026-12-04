import { expect, type Page } from '@playwright/test'

/** Elements sticking out of the viewport (horizontal scrolling) — must be empty on phones. */
export async function horizontalOverflow(page: Page): Promise<string[]> {
    return page.evaluate(() => {
        const html = document.documentElement
        const body = document.body
        const saved = [html.style.overflowX, body.style.overflowX]
        html.style.overflowX = 'visible'
        body.style.overflowX = 'visible'
        const vw = window.innerWidth
        const offenders: string[] = []
        for (const el of Array.from(document.querySelectorAll('body *'))) {
            const r = el.getBoundingClientRect()
            const style = getComputedStyle(el)
            if (r.width === 0 || style.position === 'fixed' || el.closest('.v-ripple__container')) continue
            if (r.right > vw + 1) offenders.push(`${el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')} → ${Math.round(r.right)}px`)
        }
        ;[html.style.overflowX, body.style.overflowX] = saved
        return offenders.slice(0, 10)
    })
}

export async function expectNoHorizontalScroll(page: Page) {
    expect(await horizontalOverflow(page)).toEqual([])
}

/** Fresh start: welcome screen → first person → first advancement. */
export async function createFirstAdvancement(page: Page, person = 'pwd. Jan Kowalski HO') {
    await page.goto('/')
    await page.getByRole('button', { name: 'Dodaj pierwszą osobę' }).click()
    await page.locator('#person-name').fill(person)
    await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
    await page.getByRole('button', { name: 'OK' }).click()
    await page.getByRole('button', { name: 'Dodaj nową próbę' }).click()
    await expect(page).toHaveURL(/\/stopien\//)
    await expect(page.getByRole('heading', { name: 'Przewodnik' })).toBeVisible()
}

export async function addTask(page: Page, content: string) {
    await page.getByRole('button', { name: 'Dodaj zadanie' }).click()
    const textarea = page.locator('textarea').last()
    await textarea.fill(content)
    return textarea
}

/** A small valid PNG and PDF for attachment tests. */
export const PHOTO = {
    name: 'zbiorka.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAALklEQVR4nO3NMQEAMAgAoLkgxjGYya3g5wMFiOx6F/7JKhaLxWKxWCwWi8XilQFzxAEi40yV+wAAAABJRU5ErkJggg==',
        'base64',
    ),
}

export const PDF_FILE = {
    name: 'konspekt.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(
        '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
            '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    ),
}

/** Sets the status of the n-th task (0-based) in the tasks tab. */
export async function setStatus(page: Page, status: 'Stworzone' | 'W trakcie' | 'Zakończone' | 'Nieudane', n = 0) {
    const card = page.locator('article.task').nth(n)
    await card.locator('.task-header [role=combobox]').click()
    await card.getByRole('option', { name: status }).click()
}

/** Opens the report tab (every task must be completed or failed). */
export async function openReportTab(page: Page) {
    const tab = page.locator('.view-tab.report-tab')
    await expect(tab).toContainText('gotowe')
    await tab.click()
    await expect(page).toHaveURL(/\/sprawozdanie$/)
    await expect(page.getByRole('heading', { name: 'Sprawozdanie z próby' })).toBeVisible()
}

/** Attaches files to the report of the n-th task (0-based) in the report tab. */
export async function attachToReport(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[], n = 0) {
    const report = page.locator('.task-report').nth(n)
    await report.locator('input[type=file]').setInputFiles(files)
    await expect(report.locator('.attachment')).toHaveCount(files.length)
    return report
}
