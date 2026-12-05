<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { AdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { Status } from "@/scripts/interfaces";
import ReportPreviewComponent from "@/components/Advancement/ReportPreviewComponent.vue";

/**
 * Screen preview of the report document ("Sprawozdanie z próby"), the same data and frame as its
 * PDF and in the style of the advancement document preview: title page, then every task.
 */
const props = defineProps<{
  vm: AdvancementViewModel,
  rankIcon?: string,
}>();

const { t, locale } = useI18n();
const date = (ts: number) => new Date(ts).toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' });
const count = (status: Status) => props.vm.tasks.filter(task => task.status === status).length;

const statusKey: Record<Status, string> = {
  [Status.DRAFT]: 'statusOptions.draft',
  [Status.CREATED]: 'statusOptions.created',
  [Status.IN_PROGRESS]: 'statusOptions.in_progress',
  [Status.COMPLETED]: 'statusOptions.completed',
  [Status.FAILED]: 'statusOptions.failed',
}
</script>

<template>
  <div class="report-container report-document">
    <div class="report-header">
      <img v-if="rankIcon" :src="rankIcon" :alt="vm.rank.fullName" class="rank-image"/>
      <h1 :style="{ color: vm.rank.colorHex }">{{ vm.rank.fullName }}</h1>
      <p class="subtitle">{{ t('advancement.reportTab.title') }}</p>
      <div><strong>{{ t('advancement.mentee') }}:</strong> {{ vm.menteeName || '—' }}</div>
      <div><strong>{{ t('advancement.mentor') }}:</strong> {{ vm.mentorName || '—' }}</div>
      <div v-if="vm.openedAt"><strong>{{ t('pdf.openedOn') }}:</strong> {{ date(vm.openedAt) }}</div>
      <p class="summary">{{ t('advancement.reportTab.pdfSummary', { completed: count(Status.COMPLETED), failed: count(Status.FAILED) }) }}</p>
    </div>

    <section class="tasks-section">
      <h2>{{ t('advancement.task.tasks') }}</h2>
      <p v-if="vm.tasks.length === 0" class="muted">{{ t('advancement.task.noTasks') }}</p>

      <div v-for="task in vm.tasks" :key="task.id" class="task-card">
        <div class="task-title">
          <strong>{{ t('advancement.task.task') }} {{ task.index }}</strong>
          <span class="status">{{ t(statusKey[task.status]) }}</span>
        </div>
        <div class="task-row">
          <strong class="label">{{ t('advancement.reportTab.taskContent') }}</strong>
          <p class="task-text">{{ task.content.trim() || '—' }}</p>
        </div>
        <div class="task-row">
          <strong class="label">{{ t('pdf.report') }}</strong>
          <ReportPreviewComponent :task="task" />
        </div>
      </div>
    </section>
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
  display: block;
  box-sizing: border-box;
}

h1 {
  font-weight: 900;
  letter-spacing: normal;
  margin: 10mm 0 4px;
  text-align: center;
}

.subtitle {
  margin: 0 0 12px;
  font-size: 1.3em;
  font-weight: 700;
}

.report-header {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 20mm 20mm 10mm;
  text-align: center;
  break-after: page;
}

.rank-image {
  width: 300px;
  max-width: 60%;
  padding: 20px;
}

.summary {
  margin: 12px 0 0;
  color: #4b5563;
}

.muted {
  color: #64748b;
}

h2 {
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 8px;
  margin-bottom: 15px;
}

.task-card {
  padding: 16px 0;
  margin-bottom: 15px;
  border-bottom: 1px solid #e2e8f0;
  break-inside: avoid;
}

.task-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.status {
  font-size: 0.85em;
  color: #475569;
}

.task-row {
  margin-top: 8px;
}

.label {
  display: block;
  font-size: 0.85em;
  color: #374151;
}

.task-text {
  white-space: pre-wrap;
  margin: 2px 0 0;
  color: #4b5563;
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
}

@media print {
  .report-container {
    width: 210mm !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
    background: transparent !important;
  }
  .task-card {
    break-inside: avoid !important;
  }
}
</style>
