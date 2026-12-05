<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import FileReadyDialog from "@/components/Universal/FileReadyDialog.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import type { IRank, IRankInProgress, IRequirement, ITask, IUser } from "@/scripts/interfaces";
import { buildAdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { buildReportPdf, loadPdfMake, reportFileBase, reportTitle } from "@/scripts/pdf/buildAdvancementPdf";
import { pdfLabels } from "@/scripts/pdf/pdfLabels";
import { deliverFile, type GeneratedFile } from "@/scripts/pdf/deliverPdf";
import { getFile, getFileBlob } from "@/scripts/files/fileStore";
import { rankBackgroundUrl, rankIconUrl } from "@/scripts/rankAssets";
import { reportAttachmentMode } from "@/scripts/reportPrefs";

/**
 * The report as a file: used in the report tab and in the report preview toolbar. With attachments
 * there is a choice: at the end of the report in one PDF, or separately (a ZIP with the report and
 * the original files).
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

const hasAttachments = computed(() => props.tasks.some(task => task.attachments.length > 0));
const kind = computed<'pdf' | 'zip'>(() => hasAttachments.value && reportAttachmentMode.value === 'separate' ? 'zip' : 'pdf');
const hint = computed(() => {
  if (!hasAttachments.value) return t('advancement.reportTab.filesHint');
  return t(kind.value === 'zip' ? 'advancement.reportTab.filesHintSeparate' : 'advancement.reportTab.filesHintMerge');
});

const busy = ref(false);
const failed = ref(false);
const notices = ref<string[]>([]);
const ready = ref<GeneratedFile | null>(null);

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

async function run() {
  if (busy.value) return;
  const zip = kind.value === 'zip';
  busy.value = true;
  failed.value = false;
  notices.value = [];
  try {
    const vm = viewModel();
    const labels = pdfLabels(t);
    const base = reportFileBase(vm, t('advancement.reportTab.filePrefix'));
    const title = [reportTitle(vm, labels), vm.menteeName].filter(Boolean).join(' – ');
    const report = await buildReportPdf(
        vm,
        { labels, locale: locale.value, background: props.background, appendAttachments: !zip },
        { icon: rankIconUrl(vm.rank), background: rankBackgroundUrl(vm.rank) },
        getFileBlob,
    );
    let file: GeneratedFile = { name: `${base}.pdf`, blob: report.blob };
    let { missing } = report;
    if (zip) {
      const { buildReportArchive } = await import("@/scripts/export/reportArchive");
      const archive = await buildReportArchive(
          vm,
          file,
          { folder: t('advancement.reportTab.zipFolder'), task: t('advancement.reportTab.zipTask') },
          async (hash) => {
            const stored = await getFile(hash);
            return stored ? new Uint8Array(stored.data) : undefined;
          },
      );
      file = { name: `${base}.zip`, blob: archive.blob };
      missing = archive.missing;
    }
    // the user gesture expired while the file was being made: let them tap again
    if (await deliverFile(file.blob, file.name, { title }) === 'needs-gesture') ready.value = file;
    if (missing > 0) notices.value.push(t('advancement.reportTab.missingFiles', { n: missing }, missing));
    if (report.failed > 0) notices.value.push(t('advancement.reportTab.failedFiles', { n: report.failed }, report.failed));
  } catch (e) {
    console.error('[report]', e);
    failed.value = true;
  } finally {
    busy.value = false;
  }
}

// warm up the PDF engine
void loadPdfMake().catch(() => undefined);
</script>

<template>
  <div class="report-files" :class="{ compact }">
    <div class="report-actions">
      <div v-if="hasAttachments" class="attachments-mode">
        <span class="attachments-mode-label">{{ t('advancement.reportTab.attachmentsMode') }}</span>
        <div class="segmented" role="radiogroup" :aria-label="t('advancement.reportTab.attachmentsMode')">
          <button
              v-for="mode in (['merge', 'separate'] as const)"
              :key="mode"
              type="button"
              role="radio"
              :aria-checked="reportAttachmentMode === mode"
              :class="{ active: reportAttachmentMode === mode }"
              :disabled="busy"
              @click="reportAttachmentMode = mode"
          >{{ t(mode === 'merge' ? 'advancement.reportTab.attachmentsMerge' : 'advancement.reportTab.attachmentsSeparate') }}</button>
        </div>
      </div>
      <ButtonComponent
          class="download-report"
          :class="{ 'download-report-zip': kind === 'zip' }"
          :button-text="busy ? t('advancement.reportTab.generating') : t(kind === 'zip' ? 'advancement.reportTab.downloadZip' : 'advancement.reportTab.downloadPdf')"
          button-style="primary"
          :disabled="busy"
          block
          @click="run"
      />
    </div>
    <p v-if="!compact" class="report-files-hint">{{ hint }}</p>
    <p v-for="notice in notices" :key="notice" class="report-notice" role="status">{{ notice }}</p>
  </div>

  <FileReadyDialog v-model="ready" />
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
  align-items: center;
  gap: var(--space-xs);
}

.attachments-mode {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.attachments-mode-label {
  font-size: var(--text-sm);
  font-weight: 700;
}

.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border-radius: 10px;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
}

.segmented button {
  min-height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.segmented button.active {
  background: var(--surface-raised);
  color: var(--text);
  font-weight: 700;
  box-shadow: 0 1px 3px var(--shadow-medium);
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
    align-items: stretch;
  }
  .attachments-mode,
  .segmented {
    width: 100%;
  }
  .segmented button {
    flex: 1;
    padding: 0 8px;
  }
  .compact .report-actions,
  .compact .report-actions :deep(.button) {
    width: 100%;
  }
}
</style>
