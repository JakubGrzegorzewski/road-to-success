<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import FileReadyDialog from "@/components/Universal/FileReadyDialog.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import type { IRank, IRankInProgress, IRequirement, ITask, IUser } from "@/scripts/interfaces";
import { buildAdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { buildReportPdf, loadPdfMake, reportFileBase } from "@/scripts/pdf/buildAdvancementPdf";
import { pdfLabels } from "@/scripts/pdf/pdfLabels";
import { deliverFile, type GeneratedFile } from "@/scripts/pdf/deliverPdf";
import { fileIndex, getFile, getFileBlob } from "@/scripts/files/fileStore";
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

const hasAttachments = computed(() => props.tasks.some(task => task.attachments.length > 0));

const busy = ref<'pdf' | 'zip' | null>(null);
const failed = ref(false);
const notice = ref('');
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

async function run(kind: 'pdf' | 'zip') {
  if (busy.value) return;
  busy.value = kind;
  failed.value = false;
  notice.value = '';
  try {
    const vm = viewModel();
    const base = reportFileBase(vm, t('advancement.reportTab.filePrefix'));
    const title = [t('advancement.reportTab.title'), vm.rank.fullName, vm.menteeName].filter(Boolean).join(' – ');
    let missing = vm.tasks.flatMap(task => task.attachments).filter(a => !fileIndex.hashes.has(a.hash)).length;
    const pdf = await buildReportPdf(
        vm,
        { labels: pdfLabels(t), locale: locale.value, background: props.background },
        { icon: rankIconUrl(vm.rank), background: rankBackgroundUrl(vm.rank) },
        getFileBlob,
    );
    let file: GeneratedFile = { name: `${base}.pdf`, blob: pdf };
    if (kind === 'zip') {
      const { buildReportArchive } = await import("@/scripts/export/reportArchive");
      const archive = await buildReportArchive(
          vm,
          file,
          { folder: t('advancement.reportTab.zipFolder'), task: t('advancement.reportTab.zipTask') },
          async (hash) => {
            const file = await getFile(hash);
            return file ? new Uint8Array(file.data) : undefined;
          },
      );
      file = { name: `${base}.zip`, blob: archive.blob };
      missing = archive.missing;
    }
    // the user gesture expired while the file was being made: let them tap again
    if (await deliverFile(file.blob, file.name, { title }) === 'needs-gesture') ready.value = file;
    if (missing > 0) notice.value = t('advancement.reportTab.missingFiles', { n: missing }, missing);
  } catch (e) {
    console.error('[report]', e);
    failed.value = true;
  } finally {
    busy.value = null;
  }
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
          v-if="hasAttachments"
          class="download-report-zip"
          :button-text="busy === 'zip' ? t('advancement.reportTab.generating') : t('advancement.reportTab.downloadZip')"
          button-style="default-light"
          :disabled="busy !== null"
          block
          @click="run('zip')"
      />
    </div>
    <p v-if="!compact" class="report-files-hint">{{ hasAttachments ? t('advancement.reportTab.filesHintZip') : t('advancement.reportTab.filesHint') }}</p>
    <p v-if="notice" class="report-notice" role="status">{{ notice }}</p>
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
