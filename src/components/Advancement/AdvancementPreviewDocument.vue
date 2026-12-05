<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdvancementViewModel } from '@/scripts/pdf/advancementViewModel'
import type { PdfLayout } from '@/scripts/pdf/buildAdvancementPdf'
import { formatCalendarDate } from '@/scripts/dates'

defineProps<{ vm: AdvancementViewModel; layout: PdfLayout; rankIcon?: string }>()
const { t, locale } = useI18n()
</script>

<template>
  <div class="report-container" :class="{ 'table-layout': layout === 'table' }">
    <div class="report-header">
      <img v-if="rankIcon" :src="rankIcon" :alt="vm.rank.fullName" class="rank-image" />
      <h1>{{ vm.rank.fullName }}</h1>
      <div><strong>{{ t('advancement.mentee') }}:</strong> {{ vm.menteeName || '—' }}</div>
      <div><strong>{{ t('advancement.mentor') }}:</strong> {{ vm.mentorName || '—' }}</div>
      <div v-if="vm.openedAt"><strong>{{ t('pdf.openedOn') }}:</strong> {{ formatCalendarDate(vm.openedAt, locale) }}</div>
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
  padding: 20mm;
  margin: 20px auto;
  box-shadow: 0 0 20px rgba(0, 0, 0, 0.15);
  color: #000;
  font-size: 11pt;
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
  width: 300px;
  max-width: 60%;
  padding: 20px;
}

h1 {
  font-weight: 700;
  letter-spacing: normal;
  margin: 10mm 0 8px;
  text-align: center;
}

.rank-idea {
  text-align: justify;
  line-height: 1.6;
  break-after: page;
}

.idea-part-highlight {
  font-weight: 600;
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
