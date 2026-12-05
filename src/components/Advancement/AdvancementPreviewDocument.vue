<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdvancementViewModel } from '@/scripts/pdf/advancementViewModel'
import type { PdfLayout } from '@/scripts/pdf/buildAdvancementPdf'

defineProps<{ vm: AdvancementViewModel; layout: PdfLayout; rankIcon?: string }>()
const { t } = useI18n()
</script>

<template>
  <div class="report-container" :class="{ 'table-layout': layout === 'table' }" :style="{ '--rank-color': vm.rank.colorHex }">
    <div class="report-header">
      <img v-if="rankIcon" :src="rankIcon" :alt="vm.rank.fullName" class="rank-image" />
      <h1>{{ vm.rank.fullName }}</h1>
      <p class="person">{{ t('advancement.mentee') }}: {{ vm.menteeName || '—' }}</p>
      <p class="person">{{ t('advancement.mentor') }}: {{ vm.mentorName || '—' }}</p>
    </div>
    <article class="rank-idea">
      <span v-for="(segment, i) in vm.ideaSegments" :key="i" :class="{ 'idea-part-highlight': segment.highlighted }">{{ segment.text }}</span>
    </article>
    <slot />
  </div>
</template>

<style scoped>
.report-container {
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
}

.report-header {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 20mm;
}

.table-layout .report-header {
  padding-top: 0;
}

.rank-image {
  width: 65mm;
  max-width: 60%;
  margin-bottom: 4mm;
}

/* Title page and headings as in the report (after the sample report): Museo 700 in the rank colour. */
h1 {
  font-size: 28pt;
  font-weight: 700;
  letter-spacing: -0.5pt;
  line-height: 1.1;
  color: var(--rank-color);
  margin: 0 0 8mm;
  text-align: center;
}

.person {
  margin: 0 0 8pt;
  font-size: 14pt;
  font-weight: 700;
  letter-spacing: 0.75pt;
  color: #595959;
  text-align: center;
}

.report-container :deep(h2) {
  font-size: 16pt;
  color: var(--rank-color);
}

.report-container :deep(.task-title strong),
.report-container :deep(.appendix-task h3) {
  font-size: 14pt;
  color: var(--rank-color);
}

.rank-idea {
  text-align: justify;
  line-height: 1.6;
  break-after: page;
}

.idea-part-highlight {
  font-weight: 700;
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}

@media (max-width: 959px) {
  .report-container {
    width: auto;
    min-height: 0;
    margin: 12px;
    padding: 20px 16px;
    font-size: 15px;
  }
  .report-header {
    padding: 0 0 20px;
  }
  h1 {
    margin-top: 0;
    font-size: 1.6rem;
  }
  .rank-idea {
    text-align: left;
  }
}

@media print {
  .report-container {
    position: static !important;
    width: 210mm !important;
    padding: 0 !important;
    box-shadow: none !important;
    color: #000 !important;
    display: block !important;
    box-sizing: border-box !important;
    background: transparent !important;
  }
  .report-container.table-layout {
    padding: 5mm !important;
  }
}
</style>
