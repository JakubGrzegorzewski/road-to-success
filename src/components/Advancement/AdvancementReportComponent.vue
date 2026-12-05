<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import HelpLink from "@/components/Universal/HelpLink.vue";
import TaskReportComponent from "@/components/Advancement/TaskReportComponent.vue";
import ReportFileActions from "@/components/Advancement/ReportFileActions.vue";
import { Status, type IRank, type IRankInProgress, type IRequirement, type ITask, type IUser } from "@/scripts/interfaces";

/**
 * The report tab of an advancement: every task with its report text and attachments, and the
 * report as a file (PDF, or a ZIP with the PDF and the original attachments).
 * Open at any time, whatever the tasks' statuses.
 */
const props = withDefaults(defineProps<{
  rankInProgress: IRankInProgress;
  rank: IRank;
  tasks: ITask[];
  requirements: IRequirement[];
  mentee?: IUser;
  mentor?: IUser;
  background?: boolean;
}>(), { background: true });

const { t } = useI18n();

const count = (status: Status) => props.tasks.filter(task => task.status === status).length;
const writtenCount = computed(() => props.tasks.filter(task => task.report.trim().length > 0).length);
</script>

<template>
  <section class="report-tab" aria-labelledby="report-tab-title">
    <header class="report-intro">
      <div class="report-heading">
        <h2 id="report-tab-title">{{ t('advancement.reportTab.title') }}</h2>
        <HelpLink to="sprawozdania" />
      </div>
      <p class="report-hint">{{ t('advancement.reportTab.intro') }}</p>
      <p class="report-format-hint">{{ t('advancement.reportTab.formattingHint') }}</p>
      <p class="report-summary">
        {{ t('advancement.reportTab.summary', { completed: count(Status.COMPLETED), failed: count(Status.FAILED), written: writtenCount, total: tasks.length }) }}
      </p>
      <ReportFileActions
          :rank-in-progress="rankInProgress"
          :rank="rank"
          :tasks="tasks"
          :requirements="requirements"
          :mentee="mentee"
          :mentor="mentor"
          :background="background"
      />
    </header>

    <p v-if="tasks.length === 0" class="report-empty">{{ t('advancement.reportTab.noTasks') }}</p>
    <TaskReportComponent v-for="(task, i) in tasks" :key="task.id" :task="task" :index="i + 1" />
  </section>
</template>

<style scoped>
.report-tab {
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-md) var(--space-md) calc(var(--space-lg) + 80px);
  font-family: var(--font);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.report-intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.report-heading {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.report-heading h2 {
  margin: 0;
}

.report-hint,
.report-format-hint,
.report-summary {
  margin: 0;
  max-width: 70ch;
}

.report-format-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.report-summary {
  font-weight: 700;
  margin-bottom: var(--space-xs);
}

.report-empty {
  margin: 0;
  padding: 16px;
  border: 1px dashed var(--border-strong);
  border-radius: 12px;
  color: var(--text-muted);
}

@media (max-width: 599px) {
  .report-tab {
    padding: var(--space-sm) var(--space-sm) calc(var(--space-lg) + 80px);
  }
}
</style>
