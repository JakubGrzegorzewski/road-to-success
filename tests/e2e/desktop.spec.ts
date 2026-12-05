import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import { addTask, attachToReport, createFirstAdvancement, openReportTab, PDF_FILE, PHOTO, setStatus } from './helpers'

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

test('a task changed after opening keeps its old version, the report can be written at any time', async ({ page }) => {
    await createFirstAdvancement(page)
    // the report tab is there from the start; with no tasks yet it says where to add them
    await openReportTab(page)
    await expect(page.locator('.report-empty')).toContainText('Nie ma jeszcze zadań.')
    await page.locator('.view-tab.tasks-tab').click()
    await addTask(page, 'Poprowadzę zbiórkę zastępu.')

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

    // the report opens while the task is still open: no lock, no counter
    await expect(page.locator('.view-tab.report-tab')).toHaveText('Sprawozdanie')
    await openReportTab(page)
    await expect(page.locator('.task-report')).toContainText('Poprowadzę dwie zbiórki zastępu.')
    await page.locator('.view-tab.tasks-tab').click()
    // no "Wysłane" status any more
    await page.locator('.task-header [role=combobox]').click()
    await expect(page.locator('article.task').getByRole('option')).toHaveText(['Stworzone', 'W trakcie', 'Zakończone', 'Nieudane'])
    await page.keyboard.press('Escape')
    await setStatus(page, 'Zakończone')
    await openReportTab(page)
    await expect(page.locator('.task-report')).toContainText('Poprowadzę dwie zbiórki zastępu.')

    // report: text + attachments, kept after a reload (files live in IndexedDB on the device)
    const report = await attachToReport(page, [PHOTO, PDF_FILE])
    await report.getByLabel('Treść sprawozdania').fill('Zbiórka odbyła się 12 listopada.')
    await expect(report.locator('.written')).toHaveText('napisane')
    await page.reload()
    await expect(page.getByLabel('Treść sprawozdania')).toHaveValue('Zbiórka odbyła się 12 listopada.')
    await expect(page.locator('.attachment img')).toHaveAttribute('src', /^blob:/)
    await expect(page.locator('.attachment').nth(1)).toContainText('konspekt.pdf')
    await page.locator('.attachment button.thumb').click()
    await expect(page.locator('.lightbox img')).toBeVisible()
    await page.keyboard.press('Escape')

    // unsupported files are refused with a message
    await page.locator('.task-report input[type=file]').setInputFiles({ name: 'plan.docx', mimeType: 'application/msword', buffer: Buffer.from('x') })
    await expect(page.getByRole('alert')).toContainText('plan.docx: można dodać tylko zdjęcia i pliki PDF.')

    // a preview of the report document, like the advancement document's preview
    await page.getByRole('button', { name: 'Podgląd sprawozdania' }).click()
    const reportPreview = page.locator('.report-document')
    await expect(reportPreview.locator('h1')).toHaveText('Podsumowanie próby na stopień przewodnika')
    await expect(reportPreview).toContainText('Zbiórka odbyła się 12 listopada.')
    await expect(reportPreview.locator('.attachment-list')).toContainText('Załącznik 2 – konspekt')
    // by default the attachments follow the list, in the same file
    await expect(reportPreview.locator('.attachment-photo')).toHaveCount(1)
    await page.getByRole('button', { name: 'Wróć do edycji' }).click()

    // the report as files: a PDF, and a ZIP with that PDF and the original attachments
    const [pdfDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Pobierz sprawozdanie (PDF)' }).click()])
    expect(pdfDownload.suggestedFilename()).toBe('sprawozdanie-przewodnik-pwd-jan-kowalski-ho.pdf')
    const reportPdf = await readFile((await pdfDownload.path())!)
    expect(reportPdf.subarray(0, 5).toString()).toBe('%PDF-')
    // title page, the task, the list of attachments, then the photo and the attached PDF's page
    expect((await PDFDocument.load(reportPdf)).getPageCount()).toBe(5)
    // only the app's font (Museo 500 text, 700 headings), no fallback font
    expect(await fontNames(reportPdf)).toEqual(['Museo-500', 'Museo-700'])
    await page.getByRole('radio', { name: 'Osobno (ZIP)' }).click()
    const [zipDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Pobierz z załącznikami (ZIP)' }).click()])
    expect(zipDownload.suggestedFilename()).toBe('sprawozdanie-przewodnik-pwd-jan-kowalski-ho.zip')
    const zip = unzipSync(new Uint8Array(await readFile((await zipDownload.path())!)))
    expect(Object.keys(zip).sort()).toEqual([
        'sprawozdanie-przewodnik-pwd-jan-kowalski-ho.pdf',
        'zalaczniki/zadanie-1/konspekt.pdf',
        'zalaczniki/zadanie-1/zbiorka.png',
    ])
    expect(Buffer.from(zip['zalaczniki/zadanie-1/konspekt.pdf']!)).toEqual(PDF_FILE.buffer)

    // reopening a task keeps the report open, with everything written so far
    await page.locator('.view-tab.tasks-tab').click()
    await setStatus(page, 'W trakcie')
    await page.goto(page.url() + '/sprawozdanie')
    await expect(page).toHaveURL(/sprawozdanie$/)
    await expect(page.getByLabel('Treść sprawozdania')).toHaveValue('Zbiórka odbyła się 12 listopada.')
    await page.locator('.view-tab.tasks-tab').click()
    await setStatus(page, 'Nieudane')

    // the advancement PDF can still include the reports and the previous version
    await page.getByRole('button', { name: 'Podgląd dokumentu' }).click()
    await page.getByRole('radio', { name: 'Lista zadań' }).click()
    await page.getByLabel('Dołącz sprawozdania').check()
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
    expect(await fontNames(pdf)).toEqual(['Museo-500', 'Museo-700'])
})

/** Fonts embedded in a PDF, without the subset prefix ("ABCDEF+Museo-500" → "Museo-500"). */
async function fontNames(bytes: Uint8Array): Promise<string[]> {
    const names = new Set<string>()
    for (const [, object] of (await PDFDocument.load(bytes)).context.enumerateIndirectObjects()) {
        if (!(object instanceof PDFDict) || object.get(PDFName.of('Type')) !== PDFName.of('Font')) continue
        const base = object.get(PDFName.of('BaseFont'))
        if (base instanceof PDFName) names.add(base.decodeText().replace(/^[A-Z]{6}\+/, ''))
    }
    return [...names].sort()
}
