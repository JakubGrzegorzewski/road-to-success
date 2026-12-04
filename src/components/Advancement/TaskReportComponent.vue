<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import CollaborativeTextarea from "@/components/Universal/CollaborativeTextarea.vue";
import AttachmentListComponent from "@/components/Advancement/AttachmentListComponent.vue";
import { Status, type ITask } from "@/scripts/interfaces";
import { statusColor } from "@/scripts/statusStyle";

/** One task in the report tab: the task (read only), its report text and its photos and PDFs. */
const props = defineProps<{ task: ITask; index: number }>();

const { t } = useI18n();

const STATUS_KEYS: Record<Status, string> = {
  [Status.DRAFT]: 'statusOptions.draft',
  [Status.CREATED]: 'statusOptions.created',
  [Status.IN_PROGRESS]: 'statusOptions.in_progress',
  [Status.COMPLETED]: 'statusOptions.completed',
  [Status.FAILED]: 'statusOptions.failed',
};
const statusLabel = computed(() => t(STATUS_KEYS[props.task.status]));
const written = computed(() => props.task.report.trim().length > 0);
</script>

<template>
  <article :id="`sprawozdanie-zadanie-${index}`" class="task-report" :style="{ '--status-color': statusColor(task.status) }">
    <div class="task-report-body">
      <header class="task-report-header">
        <span class="waypoint" aria-hidden="true">{{ index }}</span>
        <h3 class="task-report-title">{{ t('advancement.task.task') }} {{ index }}</h3>
        <span class="status-pill"><span class="status-dot" aria-hidden="true" />{{ statusLabel }}</span>
        <span class="written" :class="{ done: written }">{{ written ? t('advancement.report.written') : t('advancement.report.empty') }}</span>
      </header>

      <p class="task-report-content" :class="{ empty: !task.content.trim() }">{{ task.content.trim() || t('advancement.reportTab.noContent') }}</p>

      <CollaborativeTextarea
          :task-id="task.id"
          field="report"
          :placeholder="t('advancement.report.placeholder')"
          :label="t('advancement.report.label')"
      />
      <AttachmentListComponent :task="task" />
    </div>
  </article>
</template>

<style scoped>
.task-report {
  --status-color: var(--status-created);
  position: relative;
  padding: var(--space-md);
  border: 1px solid var(--border);
  border-left: 4px solid var(--status-color);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
}

.waypoint {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--status-color);
  color: #fff;
  font-weight: 700;
  font-size: var(--text-sm);
}

.task-report-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.task-report-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  min-height: 30px;
}

.task-report-title {
  margin: 0;
  font-size: 18px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--status-color) 45%, transparent);
  font-size: var(--text-xs);
  font-weight: 700;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--status-color);
}

.written {
  margin-left: auto;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.written.done {
  color: var(--status-completed);
  font-weight: 700;
}

.task-report-content {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--text-sm);
  line-height: 1.5;
}

.task-report-content.empty {
  color: var(--text-muted);
  font-style: italic;
}

@media (max-width: 599px) {
  .task-report {
    padding: var(--space-sm);
  }
  .written {
    margin-left: 0;
    flex-basis: 100%;
  }
}
</style>
