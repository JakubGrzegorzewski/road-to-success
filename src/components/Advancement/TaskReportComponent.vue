<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import CollaborativeTextarea from "@/components/Universal/CollaborativeTextarea.vue";
import AttachmentListComponent from "@/components/Advancement/AttachmentListComponent.vue";
import type { ITask } from "@/scripts/interfaces";

/** The task's report ("sprawozdanie"): shared text plus any number of photos and PDFs. */
const props = defineProps<{ task: ITask }>();

const { t } = useI18n();
const open = ref(false);

const written = computed(() => props.task.report.trim().length > 0);
const summaryMeta = computed(() => {
  const parts = [written.value ? t('advancement.report.written') : t('advancement.report.empty')];
  const n = props.task.attachments.length;
  if (n > 0) parts.push(t('advancement.report.attachmentsCount', { n }, n));
  return parts.join(' · ');
});
</script>

<template>
  <details class="report" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>
      <span class="report-title">{{ t('advancement.report.title') }}</span>
      <span class="report-meta" :class="{ done: written }">{{ summaryMeta }}</span>
    </summary>
    <div v-if="open" class="report-body">
      <CollaborativeTextarea
          :task-id="task.id"
          field="report"
          :placeholder="t('advancement.report.placeholder')"
          :label="t('advancement.report.label')"
      />
      <AttachmentListComponent :task="task" />
    </div>
  </details>
</template>

<style scoped>
.report {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0 12px;
  background: var(--surface-raised);
}

.report[open] {
  padding-bottom: 12px;
}

.report summary {
  cursor: pointer;
  min-height: var(--touch-target);
  display: flex;
  align-items: center;
  gap: 10px;
  list-style: none;
  flex-wrap: wrap;
}

.report summary::-webkit-details-marker {
  display: none;
}

.report summary::before {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.15s ease;
  opacity: 0.7;
}

.report[open] summary::before {
  transform: rotate(45deg);
}

.report-title {
  font-weight: 700;
}

.report-meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.report-meta.done {
  color: var(--status-completed);
  font-weight: 700;
}

.report-body {
  /* children of <details> inherit content-box from its ::details-content box otherwise */
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

@media (prefers-reduced-motion: reduce) {
  .report summary::before {
    transition: none;
  }
}
</style>
