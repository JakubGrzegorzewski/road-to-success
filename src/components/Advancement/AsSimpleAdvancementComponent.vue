<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AdvancementPreviewDocument from "./AdvancementPreviewDocument.vue";
import { formatCalendarDate } from "@/scripts/dates";
import type { AdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { statusLabelKey } from "@/scripts/statusStyle";
import ReportCommentsComponent from "@/components/Advancement/ReportCommentsComponent.vue";
import ReportPreviewComponent from "@/components/Advancement/ReportPreviewComponent.vue";
import { computed } from "vue";

/** Screen preview of the "task list" document (same data as the PDF). */
const props = defineProps<{
  vm: AdvancementViewModel,
  rankIcon?: string,
}>();

const { t, locale } = useI18n();

/** General and requirement comments go after the tasks (task comments sit under their task). */
const otherComments = computed(() => props.vm.includeComments
  ? [
      { ref: t('advancement.comment.general'), rows: props.vm.generalComments },
      ...props.vm.requirements.map(r => ({ ref: t('advancement.comment.targetRequirement', { label: r.label }), rows: r.comments })),
    ].filter(e => e.rows.length > 0)
  : []);

</script>

<template>
  <AdvancementPreviewDocument :vm="vm" :rank-icon="rankIcon" layout="simple">
      <section class="tasks-section">
        <h2>{{ t('advancement.task.tasks') }}</h2>
        <p v-if="vm.tasks.length === 0" class="muted">{{ t('advancement.task.noTasks') }}</p>

        <div v-for="task in vm.tasks" :key="task.id" class="task-card">
          <div class="task-title">
            <strong>{{ t('advancement.task.task') }} {{ task.index }}</strong>
            <span class="status">{{ t(statusLabelKey(task.status)) }}</span>
          </div>
          <p v-if="task.version > 1 && task.revisedAt" class="version-note">{{ t('pdf.versionNote', { n: task.version, date: formatCalendarDate(task.revisedAt, locale) }) }}</p>
          <p class="task-text">{{ task.content || '—' }}</p>

          <div v-if="task.ideaFragments.length > 0" class="task-row">
            <strong>{{ t('advancement.task.idea') }}:</strong>
            <p class="fragment">{{ task.ideaFragments.join(' … ') }}</p>
          </div>

          <div class="task-row">
            <strong>{{ t('advancement.requirements') }}:</strong>
            <div class="task-badges">
              <div v-for="requirement in task.requirements" :key="requirement.id" class="req-badge">
                <strong>{{ requirement.label }}.</strong> {{ requirement.content }}
              </div>
              <span v-if="task.requirements.length === 0">—</span>
            </div>
          </div>

          <div v-if="vm.includeReports && (task.report || task.attachments.length > 0)" class="task-row">
            <strong>{{ t('pdf.report') }}:</strong>
            <ReportPreviewComponent :task="task" />
          </div>

          <div v-if="vm.includeHistory && task.versions.length > 0" class="task-row">
            <strong>{{ t('pdf.versions') }}:</strong>
            <div v-for="v in [...task.versions].reverse()" :key="v.number" class="old-version">
              <span class="version-note">{{ t('pdf.previousVersion', { n: v.number, date: formatCalendarDate(v.replacedAt, locale) }) }}<template v-if="v.changedByName"> · {{ v.changedByName }}</template></span>
              <span v-if="v.reason" class="version-reason">{{ t('pdf.reason') }}: {{ v.reason }}</span>
              <span class="version-text">{{ v.content.trim() || '—' }}</span>
            </div>
          </div>

          <div v-if="vm.includeComments && task.comments.length > 0" class="task-row">
            <strong>{{ t('pdf.comments') }}:</strong>
            <ReportCommentsComponent :rows="task.comments" />
          </div>
        </div>
      </section>

      <section v-if="otherComments.length > 0" class="comments-section">
        <h2>{{ t('pdf.commentsAppendix') }}</h2>
        <div v-for="entry in otherComments" :key="entry.ref" class="task-row">
          <strong>{{ entry.ref }}</strong>
          <ReportCommentsComponent :rows="entry.rows" />
        </div>
      </section>
  </AdvancementPreviewDocument>
</template>

<style scoped>
.muted {
  color: #64748b;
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

.task-text {
  white-space: pre-wrap;
  margin: 6px 0 10px;
}

.fragment {
  margin: 2px 0 0;
  font-style: italic;
}

.task-row {
  margin-bottom: 12px;
}

.version-note {
  margin: 2px 0 0;
  font-size: 0.85em;
  color: #475569;
}

.old-version {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 4px 0 8px;
  padding-left: 10px;
  border-left: 2px solid #cbd5e1;
  font-size: 0.92em;
}

.version-reason {
  font-size: 0.92em;
}

.version-text {
  white-space: pre-wrap;
  color: #334155;
}
.task-row:last-child {
  margin-bottom: 0;
}

.task-badges {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
}

h2 {
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 8px;
  margin-bottom: 15px;
}

@media print {
  @page { size: A4; margin: 0; }

  h2, h3 {
    break-after: avoid !important;
  }

  .tasks-section {
    page-break-inside: auto !important;
    break-inside: auto !important;
  }

  .task-card {
    background: transparent !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }

  strong, p, li, div, span { color: #000 !important; }
}
</style>
