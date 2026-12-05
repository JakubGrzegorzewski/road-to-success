---
title: Reports and task changes
summary: The Report tab with text, photos and PDF files for every task, a PDF and ZIP of the report, opening the advancement, changing a task during it and the archive of previous versions.
category: proba
order: 25
keywords: [report, tab, closing, attachment, photo, photos, pdf, zip, file, download, opening, opened, change, version, archive, history, board]
related: [zadania, pdf, synchronizacja, kopie-zapasowe]
---

The advancement report has its own tab. Every task has its part in it: text and any number of attachments (photos and PDF files). The report can be turned into a PDF or a ZIP file. After the advancement is opened, a task is changed on purpose, with “Change task”, and the previous version stays in an archive.

## The Report tab {#zakladka-sprawozdanie}

Below the advancement header there are two tabs: **Tasks** and **Report**. The Report tab is always visible, but it opens only when **every task is completed or failed**. Until then it shows a lock and a counter, e.g. “3 of 5” (closed tasks out of all). Choosing it shows a notification listing the tasks that are still open.

When all tasks are closed, the tab shows “ready”. If someone later sets a task back, e.g. to “In progress”, the tab locks again. Written reports and attachments stay.

## A report for a task {#sprawozdanie-do-zadania}

In the **Report** tab every task has a card with its number, status and content. Below the content describe how the task went. Next to the number you can see whether the report is written.

The text saves itself with every character, like the task content. Two people can write the report at the same time on two devices. Writing the report does not create new task versions.

## Attachments: photos and PDF {#zalaczniki-zdjecia-i-pdf}

Choose **Add photos or PDF** and select one or more files. On a computer you can also drag files onto the task card.

- You can add **photos** (JPG, PNG, HEIC and others) and **PDF files**, up to 20 MB each. Save other files, e.g. Word documents, as PDF first.
- Large photos are scaled down (longer side up to 2048 px), so reports sync quickly and take little space.
- Tap a photo thumbnail to enlarge it. A PDF file opens in a new tab. **Download** saves the file on the device.
- **Delete** removes the attachment after confirmation, also on connected devices.

## Attachments on other devices {#zalaczniki-na-innych-urzadzeniach}

Attachments are stored on the device, like the rest of the data, and sent directly between the devices in the [sync](/pomoc/synchronizacja) room. The server does not see them.

On the other device a new attachment appears right away; the file itself arrives when both devices are online at the same time. Until then you see “Waiting to be received from another device” instead of a thumbnail. Every file is checked when received, so a damaged file is not saved.

> [!NOTE]
> Attachments are also in the `.rts` [backup](/pomoc/kopie-zapasowe), so they can be moved without syncing.

## The report as a file {#plik-ze-sprawozdania}

At the top of the **Report** tab there are two buttons:

- **Download the report (PDF)** creates the document “Advancement report” in the same frame as the advancement document (rank background and icon, the app's font): mentee, mentor, opening date and the number of completed and failed tasks on the first page, then every task with its status, content, report, list of attachments and photos.
- **Download with attachments (ZIP)** (when there are attachments) creates an archive with that PDF and the original attachment files in the folders `attachments/task-1`, `attachments/task-2` and so on. This is useful when PDF files were attached, because those cannot be pasted into the document.

**Report preview** (bottom right; on a phone the eye icon) shows the document before you download it, like the advancement document preview. There you can also turn off **Rank background in PDF** and download the file.

On a phone the file goes to the share menu, on a computer it is downloaded. If an attachment has not reached this device yet, the file is made without it and a note appears below the buttons.

## Opening the advancement {#otwarcie-proby}

At first the advancement is being **planned**: you change tasks freely and nothing is archived.

When the advancement starts, choose **Open the advancement** in its header and give the opening date (e.g. from the order). From then on:

- task text, requirements and idea fragments are changed with **Change task**, and the previous version goes to the archive,
- statuses, reports and comments work as before,
- the opening date is in the PDF document.

**Undo opening** goes back to planning, e.g. after a mistake. The archive of earlier versions stays.

## Changing a task during the advancement {#zmiana-zadania-w-trakcie-proby}

1. On the task card choose **Change task**.
2. Change the text, requirements or idea fragment. Nothing changes on other devices until you save.
3. Optionally write the **reason for the change**, e.g. “approved by the board on 3 December”.
4. Choose **Save change**. The previous version goes to the task's archive and the task shows “Version 2”.

**Cancel** drops the changes. A new task added after opening opens for editing straight away. Its first version is not archived, because there is nothing to archive.

## Previous versions {#poprzednie-wersje}

Under a changed task, expand **Previous versions**. Every version has its number, the date it was replaced, the reason, the text, the idea fragment and the requirements. If a person is chosen in “Writing as” on the device, you also see who changed the task.

When two people change the same task at the same time, both previous versions stay in the archive.

## Reports and versions in the PDF {#sprawozdania-i-wersje-w-pdf}

The report has its own file (see [The report as a file](#plik-ze-sprawozdania)). It can also be added to the advancement document: in the [document preview](/pomoc/pdf#sprawozdania-i-poprzednie-wersje) tick **Include reports** to add the report texts, the list of attachments and the photos. **Previous task versions** adds the archive of changes. PDF attachments are not pasted into the document, only listed by name.
