<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AdvancementPreviewDocument from "./AdvancementPreviewDocument.vue";
import { formatCalendarDate } from "@/scripts/dates";
import type { AdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { useLayout } from "@/scripts/composables";
import ReportCommentsComponent from "@/components/Advancement/ReportCommentsComponent.vue";
import ReportPreviewComponent from "@/components/Advancement/ReportPreviewComponent.vue";
import { computed } from "vue";

/** Screen preview of the "requirement table" document (same data as the PDF). */
const props = defineProps<{
  vm: AdvancementViewModel,
  rankIcon?: string,
}>();

const { t, locale } = useI18n();
const { isWide } = useLayout();

const reportTasks = computed(() => (props.vm.includeReports ? props.vm.tasks.filter(task => task.report || task.attachments.length > 0) : []));
const versionTasks = computed(() => (props.vm.includeHistory ? props.vm.tasks.filter(task => task.versions.length > 0) : []));

/** Appendix "Uwagi" with references to the commented items (as in the PDF). */
const appendix = computed(() => props.vm.includeComments
  ? [
      { ref: t('pdf.generalRef'), rows: props.vm.generalComments },
      ...props.vm.tasks.map(task => ({ ref: t('pdf.taskRef', { n: task.index }), rows: task.comments })),
      ...props.vm.requirements.map(r => ({ ref: t('pdf.requirementRef', { label: r.label }), rows: r.comments })),
    ].filter(e => e.rows.length > 0)
  : []);
</script>

<template>
  <AdvancementPreviewDocument :vm="vm" :rank-icon="rankIcon" layout="table">
    <section v-if="vm.requirements.length > 0" class="matrix-section">
      <h2>{{ t('advancement.requirements') }}</h2>

      <table v-if="isWide" class="matrix-table">
        <thead>
        <tr>
          <th class="col-req">{{ t('requirement.requirement') }}</th>
          <th class="col-tasks">{{ t('advancement.task.tasks') }}</th>
        </tr>
        </thead>
        <tbody>
        <tr v-for="requirement in vm.requirements" :key="requirement.id">
          <td class="col-req">
            <strong>{{ requirement.label }}.</strong> {{ requirement.content }}
          </td>
          <td class="col-tasks">
            <div v-if="requirement.tasks.length > 0" class="tasks-wrapper">
              <div v-for="task in requirement.tasks" :key="task.id" class="task-item">
                <p class="task-content">{{ task.content || '—' }}</p>
              </div>
            </div>
            <span v-else class="no-tasks">—</span>
          </td>
        </tr>
        </tbody>
      </table>

      <!-- below 960 px: one card per requirement instead of a table -->
      <ul v-else class="requirement-cards">
        <li v-for="requirement in vm.requirements" :key="requirement.id" class="requirement-card" :class="{ empty: requirement.tasks.length === 0 }">
          <p class="requirement-text"><strong>{{ requirement.label }}.</strong> {{ requirement.content }}</p>
          <div class="requirement-tasks">
            <span class="cards-label">{{ t('advancement.task.tasks') }}:</span>
            <p v-for="task in requirement.tasks" :key="task.id" class="task-content">{{ task.content || '—' }}</p>
            <span v-if="requirement.tasks.length === 0" class="no-tasks">—</span>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="reportTasks.length > 0" class="reports-appendix">
      <h2>{{ t('pdf.reports') }}</h2>
      <article v-for="task in reportTasks" :key="task.id" class="appendix-task">
        <h3>{{ t('advancement.task.task') }} {{ task.index }}</h3>
        <p class="appendix-task-content">{{ task.content || '—' }}</p>
        <ReportPreviewComponent :task="task" />
      </article>
    </section>

    <section v-if="versionTasks.length > 0" class="reports-appendix">
      <h2>{{ t('pdf.versions') }}</h2>
      <article v-for="task in versionTasks" :key="task.id" class="appendix-task">
        <h3>{{ t('advancement.task.task') }} {{ task.index }}</h3>
        <div v-for="v in [...task.versions].reverse()" :key="v.number" class="old-version">
          <span class="version-note">{{ t('pdf.previousVersion', { n: v.number, date: formatCalendarDate(v.replacedAt, locale) }) }}<template v-if="v.changedByName"> · {{ v.changedByName }}</template></span>
          <span v-if="v.reason">{{ t('pdf.reason') }}: {{ v.reason }}</span>
          <span class="appendix-task-content">{{ v.content.trim() || '—' }}</span>
        </div>
      </article>
    </section>

    <section v-if="appendix.length > 0" class="comments-appendix">
      <h2>{{ t('pdf.commentsAppendix') }}</h2>
      <dl>
        <template v-for="entry in appendix" :key="entry.ref">
          <dt>{{ entry.ref }}</dt>
          <dd><ReportCommentsComponent :rows="entry.rows" /></dd>
        </template>
      </dl>
    </section>
  </AdvancementPreviewDocument>
</template>

<style scoped>
h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 15px; }

.report-container h2,
.report-container header {
  border-color: #000;
}

.matrix-section {
  margin-top: 25px;
}

.comments-appendix {
  margin-top: 25px;
  break-before: auto;
}

.comments-appendix dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 14px;
  margin: 0;
}

.comments-appendix dt {
  font-weight: 700;
}

.comments-appendix dd {
  margin: 0;
  min-width: 0;
}

@media (max-width: 599px) {
  .comments-appendix dl {
    grid-template-columns: 1fr;
    gap: 2px;
  }
  .comments-appendix dd {
    margin-bottom: 10px;
  }
}

.matrix-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 15px;
  font-size: 10pt;
}

.matrix-table th,
.matrix-table td {
  border: 1px solid #000 !important;
  padding: 10px;
  vertical-align: top;
  text-align: left;
}

.matrix-table th {
  background-color: #f1f5f9;
  font-weight: bold;
}

.col-req {
  width: 40%;
}

.col-tasks {
  width: 60%;
}

.tasks-wrapper {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-item {
  padding-bottom: 8px;
  border-bottom: 1px dashed #cbd5e1;
}

.task-item:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.task-content {
  margin: 0 0 4px 0;
  white-space: pre-wrap;
}

.no-tasks {
  color: #94a3b8;
}

.requirement-cards {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.requirement-card {
  border: 1px solid #cbd5e1;
  border-left: 4px solid var(--accent-success);
  border-radius: 8px;
  padding: 10px 12px;
}

.requirement-card.empty {
  border-left-color: #cbd5e1;
}

.requirement-text {
  margin: 0 0 8px;
}

.cards-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  margin-bottom: 2px;
}

@media print {
  @page { size: A4; margin: 15mm; }

  header, h2 { border-color: #000 !important; }

  .matrix-table th {
    background-color: transparent !important;
  }

  .task-item {
    border-color: #000 !important;
  }
  strong, p, li, div, span, th, td { color: #000 !important; }
}
.reports-appendix {
  margin-top: 24px;
}

.appendix-task {
  margin-bottom: 18px;
  break-inside: avoid;
}

.appendix-task h3 {
  margin: 0 0 2px;
  font-size: 1.05em;
}

.appendix-task-content {
  margin: 0 0 6px;
  color: #475569;
  white-space: pre-wrap;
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

.version-note {
  font-size: 0.9em;
  color: #475569;
}
</style>
