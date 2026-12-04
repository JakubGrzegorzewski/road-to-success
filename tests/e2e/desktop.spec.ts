import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { addTask, attachToReport, createFirstAdvancement, PDF_FILE, PHOTO } from './helpers'

test('backup exported in one browser merges into another', async ({ browser }) => {
    const first = await browser.newContext()
    const a = await first.newPage()
    await createFirstAdvancement(a, 'hm. Anna Nowak')
    await addTask(a, 'Zadanie z pierwszej przeglądarki')
    await a.getByRole('link', { name: 'Ustawienia' }).click()
    const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Eksportuj kopię (.rts)' }).click()])
    const file = await download.path()
    expect((await readFile(file!)).subarray(0, 6).toString()).toBe('RTSDOC')

    const second = await browser.newContext()
    const b = await second.newPage()
    await b.goto('/')
    const chooser = b.waitForEvent('filechooser')
    await b.getByRole('button', { name: 'Importuj kopię zapasową' }).click()
    await (await chooser).setFiles(file!)
    await expect(b.getByText('Scalić kopię z danymi na tym urządzeniu?')).toBeVisible()
    await b.getByRole('button', { name: 'Scal' }).click()
    await b.getByRole('button', { name: 'OK' }).click()
    await expect(b.getByText('hm. Anna Nowak').first()).toBeVisible()

    // importing the same file again changes nothing
    await b.getByRole('link', { name: 'Ustawienia' }).click()
    const chooser2 = b.waitForEvent('filechooser')
    await b.getByRole('button', { name: 'Importuj / scal kopię' }).click()
    await (await chooser2).setFiles(file!)
    await expect(b.getByText(/osoby 1, próby 1, zadania 1\.$/)).toBeVisible()
    await first.close()
    await second.close()
})

test('preview shows the requirement table on wide screens', async ({ page }) => {
    await createFirstAdvancement(page)
    await addTask(page, 'Zbiórka')
    await page.getByRole('button', { name: '1', exact: true }).click()
    await page.getByRole('button', { name: 'Podgląd dokumentu' }).click()
    await expect(page.locator('table.matrix-table')).toBeVisible()
    await expect(page.locator('table.matrix-table tbody tr').first()).toContainText('Zbiórka')
    await page.getByRole('radio', { name: 'Lista zadań' }).click()
    await expect(page.getByText('Zadanie 1')).toBeVisible()
})

test('report with photos and PDFs, then a task changed after opening keeps its old version', async ({ page }) => {
    await createFirstAdvancement(page)
    await addTask(page, 'Poprowadzę zbiórkę zastępu.')

    // report: text + attachments, kept after a reload (files live in IndexedDB on the device)
    const report = await attachToReport(page, [PHOTO, PDF_FILE])
    await report.getByLabel('Treść sprawozdania').fill('Zbiórka odbyła się 12 listopada.')
    await expect(report.locator('summary')).toContainText('napisane · 2 załączniki')
    await page.reload()
    await page.locator('details.report summary').click()
    await expect(page.getByLabel('Treść sprawozdania')).toHaveValue('Zbiórka odbyła się 12 listopada.')
    await expect(page.locator('.attachment img')).toHaveAttribute('src', /^blob:/)
    await expect(page.locator('.attachment').nth(1)).toContainText('konspekt.pdf')
    await page.locator('.attachment button.thumb').click()
    await expect(page.locator('.lightbox img')).toBeVisible()
    await page.keyboard.press('Escape')

    // unsupported files are refused with a message
    await page.locator('details.report input[type=file]').setInputFiles({ name: 'plan.docx', mimeType: 'application/msword', buffer: Buffer.from('x') })
    await expect(page.getByRole('alert')).toContainText('plan.docx: można dodać tylko zdjęcia i pliki PDF.')

    // open the advancement: the task becomes read-only and is changed on purpose
    await page.getByRole('button', { name: 'Otwórz próbę' }).click()
    await page.locator('.modal-card').getByRole('button', { name: 'Otwórz próbę' }).click()
    await expect(page.getByText(/^Próba otwarta/)).toBeVisible()
    await expect(page.locator('.task-text')).toHaveText('Poprowadzę zbiórkę zastępu.')
    await page.getByRole('button', { name: 'Zmień zadanie' }).click()
    await page.locator('textarea.draft-text').fill('Poprowadzę dwie zbiórki zastępu.')
    await page.getByPlaceholder('np. zgoda kapituły').fill('Zgoda kapituły')
    await page.getByRole('button', { name: 'Zapisz zmianę' }).click()
    await expect(page.locator('.task-text')).toHaveText('Poprowadzę dwie zbiórki zastępu.')
    await expect(page.locator('.version-pill')).toHaveText('Wersja 2')
    await page.getByText('Poprzednie wersje (1)').click()
    await expect(page.locator('.task-version')).toContainText('Poprowadzę zbiórkę zastępu.')
    await expect(page.locator('.task-version')).toContainText('Powód zmiany: Zgoda kapituły')
    // the report was not touched by the change
    await expect(page.locator('details.report summary')).toContainText('2 załączniki')

    // preview and PDF with the report and the previous version
    await page.getByRole('button', { name: 'Podgląd dokumentu' }).click()
    await page.getByRole('radio', { name: 'Lista zadań' }).click()
    await page.getByLabel('Poprzednie wersje zadań').check()
    const preview = page.locator('#print-capture-target')
    await expect(preview).toContainText('Zbiórka odbyła się 12 listopada.')
    await expect(preview).toContainText('konspekt.pdf')
    await expect(preview).toContainText('Wersja 1 (zastąpiona')
    await expect(preview.locator('.photos img')).toHaveCount(1)
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Pobierz PDF' }).click()])
    const pdf = await readFile((await download.path())!)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(20_000)
})
