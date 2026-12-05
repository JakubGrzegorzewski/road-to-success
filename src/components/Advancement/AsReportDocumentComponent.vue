<script setup lang="ts">
import { computed, reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AdvancementViewModel, AttachmentRow } from "@/scripts/pdf/advancementViewModel";
import { attachmentTitle, emphasisColor } from "@/scripts/pdf/reportText";
import { fileIndex, fileUrl } from "@/scripts/files/fileStore";
import { isEmbeddableImage } from "@/scripts/files/prepareFile";
import ReportText from "@/components/Advancement/ReportText";

/**
 * Screen preview of the report document, page by page as in its PDF (after the sample report):
 * the title page, every task on its own page with its content as the heading, the list of
 * attachments and, when they go into the same file, the attachments themselves.
 */
const props = defineProps<{
  vm: AdvancementViewModel,
  rankIcon?: string,
  /** The attachments follow the list (the report is a single PDF). */
  appendAttachments?: boolean,
}>();

const { t } = useI18n();

const title = computed(() => t('advancement.reportTab.pdfTitle', {
  rank: props.vm.rank.fullName,
  rankGenitive: props.vm.rank.genitiveName || props.vm.rank.fullName,
}));
const attachments = computed(() => props.vm.tasks.flatMap(task => task.attachments));
const colors = computed(() => ({ '--rank-color': props.vm.rank.colorHex, '--rank-emphasis': emphasisColor(props.vm.rank.colorHex) }));
const attachmentLine = (a: AttachmentRow) => t('pdf.attachmentEntry', { n: a.number, name: attachmentTitle(a.name) });

const urls = reactive<Record<string, string | null>>({});
watch(
    () => props.appendAttachments ? attachments.value.map(a => `${a.hash}:${fileIndex.hashes.has(a.hash)}`).join(',') : '',
    async () => {
      if (!props.appendAttachments) return;
      for (const a of attachments.value) {
        if (!isEmbeddableImage(a.type) || urls[a.hash] || !fileIndex.hashes.has(a.hash)) continue;
        urls[a.hash] = await fileUrl(a.hash);
      }
    },
    { immediate: true },
);
</script>

<template>
  <div class="report-document" :style="colors">
    <section class="report-container report-page title-page">
      <img v-if="rankIcon" :src="rankIcon" :alt="vm.rank.fullName" class="rank-image"/>
      <h1>{{ title }}</h1>
      <p class="person">{{ t('advancement.mentee') }}: {{ vm.menteeName || '—' }}</p>
      <p class="person">{{ t('advancement.mentor') }}: {{ vm.mentorName || '—' }}</p>
    </section>

    <section v-if="vm.tasks.length === 0" class="report-container report-page">
      <p class="muted">{{ t('advancement.task.noTasks') }}</p>
    </section>

    <section v-for="task in vm.tasks" :key="task.id" class="report-container report-page task-page">
      <ReportText v-if="task.content.trim()" :text="task.content" heading />
      <h3 v-else class="report-heading muted">—</h3>
      <ReportText v-if="task.report" :text="task.report" />
      <p v-else class="muted">—</p>
      <div v-if="task.attachments.length > 0" class="task-attachments">
        <strong>{{ t('pdf.attachments') }}:</strong>
        <p v-for="a in task.attachments" :key="a.id">{{ attachmentLine(a) }}</p>
      </div>
    </section>

    <section v-if="attachments.length > 0" class="report-container report-page attachment-list">
      <h2>{{ t('pdf.attachmentList') }}</h2>
      <p v-for="a in attachments" :key="a.id">{{ attachmentLine(a) }}</p>
    </section>

    <template v-if="appendAttachments">
      <section v-for="a in attachments" :key="`file-${a.id}`" class="report-container report-page attachment-page">
        <h3 class="report-heading">{{ attachmentLine(a) }}</h3>
        <img v-if="urls[a.hash]" :src="urls[a.hash]!" :alt="a.name" class="attachment-photo" />
        <p v-else-if="a.type === 'application/pdf'" class="muted">{{ t('advancement.reportTab.pdfAttachmentNote') }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* The sample report: A4, 2.54 cm margins, Museo 500 12 pt text, Museo 700 headings in the rank colour. */
.report-page {
  font-family: var(--font);
  background: white;
  width: 210mm;
  max-width: 100%;
  min-height: 297mm;
  padding: 25.4mm;
  margin: 20px auto;
  box-shadow: 0 0 20px rgba(0, 0, 0, 0.15);
  color: #000;
  font-size: 12pt;
  line-height: 1.16;
  box-sizing: border-box;
}

.title-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding-top: calc(25.4mm + 23mm);
}

.rank-image {
  width: 65mm;
  max-width: 60%;
  margin-bottom: 4mm;
}

h1 {
  margin: 0 0 8mm;
  font-size: 28pt;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.5pt;
  color: var(--rank-color);
}

.person {
  margin: 0 0 8pt;
  font-size: 14pt;
  font-weight: 700;
  letter-spacing: 0.75pt;
  color: #595959;
}

h2 {
  margin: 0 0 8pt;
  font-size: 16pt;
  font-weight: 700;
  color: var(--rank-color);
}

.report-page :deep(.report-heading) {
  margin: 0 0 4pt;
  font-size: 14pt;
  font-weight: 700;
  line-height: 1.2;
  text-align: justify;
  color: var(--rank-color);
}

.report-page :deep(.report-list.report-heading) {
  padding-left: 1.4em;
}

/* the report starts 10 pt below the heading */
.report-page :deep(.report-heading + :not(.report-heading)) {
  margin-top: 6pt;
}

.report-page :deep(.report-paragraph) {
  margin: 0 0 10pt;
  text-align: justify;
  overflow-wrap: anywhere;
}

.report-page :deep(.report-list:not(.report-heading)) {
  margin: 0 0 10pt;
  padding-left: 1.4em;
}

.report-page :deep(.emphasis) {
  font-weight: 700;
  font-style: normal; /* as in the PDF: Museo has no italic face here */
  color: var(--rank-emphasis);
}

.report-page :deep(a) {
  color: var(--rank-color);
  overflow-wrap: anywhere;
}

.task-attachments {
  margin-top: 4pt;
}

.task-attachments p,
.attachment-list p {
  margin: 0 0 4pt;
}

.attachment-list p {
  margin-bottom: 8pt;
}

.attachment-photo {
  display: block;
  max-width: 100%;
  max-height: 200mm;
  margin: 0 auto;
  object-fit: contain;
}

.muted {
  color: #94a3b8;
}

@media (max-width: 959px) {
  .report-page {
    width: auto;
    min-height: 0;
    margin: 12px;
    padding: 20px 16px;
    font-size: 15px;
  }
  .title-page {
    padding-top: 20px;
  }
  h1 {
    font-size: 1.6rem;
  }
  .person {
    font-size: 1rem;
  }
  .report-page :deep(.report-heading) {
    font-size: 1.1rem;
    text-align: left;
  }
  .report-page :deep(.report-paragraph) {
    text-align: left;
  }
}

@media print {
  .report-page {
    width: 210mm !important;
    min-height: 0 !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
    background: transparent !important;
    break-after: page;
  }
}
</style>
