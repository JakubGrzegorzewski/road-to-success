<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import { Status, type IRank, type IRankInProgress, type IRequirement, type ITask, type IUser } from "@/scripts/interfaces";
import { buildAdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { buildReportPdf, loadPdfMake, reportFileBase, type PdfLabels } from "@/scripts/pdf/buildAdvancementPdf";
import { deliverFile } from "@/scripts/pdf/deliverPdf";
import { fileIndex, getFile } from "@/scripts/files/fileStore";
import { rankBackgroundUrl, rankIconUrl } from "@/scripts/rankAssets";

/**
 * "Download the report (PDF)" and "Download with attachments (ZIP)": used in the report tab and
 * in the report preview toolbar.
 */
const props = withDefaults(defineProps<{
  rankInProgress: IRankInProgress;
  rank: IRank;
  tasks: ITask[];
  requirements: IRequirement[];
  mentee?: IUser;
  mentor?: IUser;
  /** The rank's A4 artwork as page background (as in the advancement document). */
  background?: boolean;
  /** Toolbar layout: no hint text below the buttons. */
  compact?: boolean;
}>(), { background: true, compact: false });

const { t, locale } = useI18n();

const attachmentCount = computed(() => props.tasks.reduce((n, task) => n + task.attachments.length, 0));
const missingCount = computed(() =>
    props.tasks.flatMap(task => task.attachments).filter(a => !fileIndex.hashes.has(a.hash)).length);

const busy = ref<'pdf' | 'zip' | null>(null);
const failed = ref(false);
const notice = ref('');
const ready = ref<{ blob: Blob; name: string } | null>(null);

function viewModel() {
  return buildAdvancementViewModel({
    rankInProgress: props.rankInProgress,
    tasks: props.tasks,
    requirements: props.requirements,
    rank: props.rank,
    person: props.mentee,
    mentor: props.mentor,
    includeReports: true,
  });
}

function labels(): PdfLabels {
  return {
    title: t('pdf.title'),
    idea: t('advancement.idea'),
    mentee: t('advancement.mentee'),
    mentor: t('advancement.mentor'),
    requirements: t('advancement.requirements'),
    requirement: t('requirement.requirement'),
    tasks: t('advancement.task.tasks'),
    task: t('advancement.task.task'),
    status: t('status'),
    ideaFragment: t('pdf.ideaFragment'),
    none: '—',
    generatedOn: t('pdf.generatedOn'),
    reports: {
      report: t('pdf.report'),
      reports: t('pdf.reports'),
      attachments: t('pdf.attachments'),
      versions: t('pdf.versions'),
      versionNote: t('pdf.versionNote', { n: '{n}', date: '{date}' }),
      previousVersion: t('pdf.previousVersion', { n: '{n}', date: '{date}' }),
      reason: t('pdf.reason'),
      openedOn: t('pdf.openedOn'),
      reportTitle: t('advancement.reportTab.title'),
      taskContent: t('advancement.reportTab.taskContent'),
      reportSummary: t('advancement.reportTab.pdfSummary', { completed: '{completed}', failed: '{failed}' }),
    },
    statuses: {
      [Status.DRAFT]: t('statusOptions.draft'),
      [Status.CREATED]: t('statusOptions.created'),
      [Status.IN_PROGRESS]: t('statusOptions.in_progress'),
      [Status.COMPLETED]: t('statusOptions.completed'),
      [Status.FAILED]: t('statusOptions.failed'),
    },
  };
}

async function loadBlob(hash: string): Promise<Blob | undefined> {
  const file = await getFile(hash);
  return file ? new Blob([file.data], { type: file.type }) : undefined;
}

async function makePdf() {
  const vm = viewModel();
  const blob = await buildReportPdf(
      vm,
      { labels: labels(), locale: locale.value, background: props.background },
      { icon: rankIconUrl(props.rank), background: rankBackgroundUrl(props.rank) },
      loadBlob,
  );
  return { vm, blob, name: `${reportFileBase(vm, t('advancement.reportTab.filePrefix'))}.pdf` };
}

async function deliver(blob: Blob, name: string, title: string) {
  const result = await deliverFile(blob, name, { title });
  // the user gesture expired while the file was being made: let them tap again
  if (result === 'needs-gesture') ready.value = { blob, name };
}

async function run(kind: 'pdf' | 'zip') {
  if (busy.value) return;
  busy.value = kind;
  failed.value = false;
  notice.value = '';
  const missing = missingCount.value;
  try {
    const { vm, blob, name } = await makePdf();
    const title = [t('advancement.reportTab.title'), props.rank.fullName, vm.menteeName].filter(Boolean).join(' – ');
    if (kind === 'pdf') {
      await deliver(blob, name, title);
    } else {
      const { buildReportArchive } = await import("@/scripts/export/reportArchive");
      const archive = await buildReportArchive(
          vm,
          { blob, name },
          { folder: t('advancement.reportTab.zipFolder'), task: t('advancement.reportTab.zipTask') },
          async (hash) => {
            const file = await getFile(hash);
            return file ? new Uint8Array(file.data) : undefined;
          },
      );
      await deliver(archive.blob, name.replace(/\.pdf$/, '.zip'), title);
    }
    if (missing > 0) notice.value = t('advancement.reportTab.missingFiles', { n: missing }, missing);
  } catch (e) {
    console.error('[report]', e);
    failed.value = true;
  } finally {
    busy.value = null;
  }
}

async function deliverReady(prefer: 'share' | 'download') {
  const file = ready.value;
  if (!file) return;
  const result = await deliverFile(file.blob, file.name, { prefer });
  if (result !== 'needs-gesture') ready.value = null;
}

// warm up the PDF engine
void loadPdfMake().catch(() => undefined);
</script>

<template>
  <div class="report-files" :class="{ compact }">
    <div class="report-actions">
      <ButtonComponent
          class="download-report"
          :button-text="busy === 'pdf' ? t('advancement.reportTab.generating') : t('advancement.reportTab.downloadPdf')"
          button-style="primary"
          :disabled="busy !== null"
          block
          @click="run('pdf')"
      />
      <ButtonComponent
          v-if="attachmentCount > 0"
          class="download-report-zip"
          :button-text="busy === 'zip' ? t('advancement.reportTab.generating') : t('advancement.reportTab.downloadZip')"
          button-style="default-light"
          :disabled="busy !== null"
          block
          @click="run('zip')"
      />
    </div>
    <p v-if="!compact" class="report-files-hint">{{ attachmentCount > 0 ? t('advancement.reportTab.filesHintZip') : t('advancement.reportTab.filesHint') }}</p>
    <p v-if="notice" class="report-notice" role="status">{{ notice }}</p>
  </div>

  <PopupComponent
      v-if="ready"
      :title="t('pdf.ready')"
      :message="t('pdf.readyMessage')"
      :option-three="{ text: t('edit.close'), style: 'ghost', action: () => { ready = null } }"
      :option-one="{ text: t('pdf.save'), action: () => deliverReady('download') }"
      :option-two="{ text: t('pdf.share'), action: () => deliverReady('share') }"
      :dismiss="() => { ready = null }"
  />
  <PopupComponent
      v-if="failed"
      :title="t('advancement.reportTab.failed')"
      :option-two="{ text: t('edit.ok'), action: () => { failed = false } }"
  />
</template>

<style scoped>
.report-files {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.report-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.report-files-hint,
.report-notice {
  margin: 0;
  max-width: 70ch;
}

.report-files-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.report-notice {
  font-size: var(--text-sm);
  color: var(--status-failed);
}

@media (max-width: 599px) {
  .report-actions {
    flex-direction: column;
  }
  .compact .report-actions,
  .compact .report-actions :deep(.button) {
    width: 100%;
  }
}
</style>
