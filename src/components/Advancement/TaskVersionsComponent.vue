<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { IRank, IRequirement, ITaskVersion } from "@/scripts/interfaces";
import { requirementLabel } from "@/scripts/database/Requirement";
import { taskIdeaFragments } from "@/scripts/helperFunctions";

/** Archive of a task's previous versions, newest first. */
const props = defineProps<{
  versions: ITaskVersion[]
  rank: IRank
  requirements: IRequirement[]
}>();

const { t, locale } = useI18n();

const newestFirst = computed(() => [...props.versions].reverse());
const date = (ts: number) => new Date(ts).toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' });
const labels = (ids: number[]) =>
  props.requirements.filter(r => ids.includes(r.id)).map(r => ({ id: r.id, label: requirementLabel(r, props.requirements), content: r.content }));
const fragments = (v: ITaskVersion) => taskIdeaFragments({ partIdea: v.partIdea }, props.rank.idea);
</script>

<template>
  <details class="versions">
    <summary>{{ t('advancement.revision.history', { n: versions.length }) }}</summary>
    <ol class="version-list">
      <li v-for="v in newestFirst" :key="`${v.number}-${v.replacedAt}`" class="task-version">
        <p class="version-head">
          <strong>{{ t('advancement.revision.version', { n: v.number }) }}</strong>
          · {{ t('advancement.revision.replacedOn', { date: date(v.replacedAt) }) }}
          <template v-if="v.changedByName"> · {{ t('advancement.revision.by', { name: v.changedByName }) }}</template>
        </p>
        <p v-if="v.reason" class="version-reason"><strong>{{ t('advancement.revision.reasonLabel') }}:</strong> {{ v.reason }}</p>
        <p class="version-text">{{ v.content.trim() || '—' }}</p>
        <p v-if="fragments(v).length > 0" class="version-fragment">{{ fragments(v).join(' … ') }}</p>
        <p class="version-reqs">
          <span class="muted">{{ t('advancement.requirements') }}:</span>
          <template v-if="labels(v.requirementIds).length > 0">
            <span v-for="r in labels(v.requirementIds)" :key="r.id" class="req" :title="r.content">{{ r.label }}</span>
          </template>
          <span v-else class="muted">—</span>
        </p>
      </li>
    </ol>
  </details>
</template>

<style scoped>
.versions {
  border-top: 1px dashed var(--border-strong);
  padding-top: var(--space-xs);
}

.versions summary {
  cursor: pointer;
  min-height: var(--touch-target);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-muted);
  list-style: none;
}

.versions summary::-webkit-details-marker {
  display: none;
}

.versions summary::before {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.15s ease;
}

.versions[open] summary::before {
  transform: rotate(45deg);
}

.version-list {
  box-sizing: border-box;
  list-style: none;
  margin: 0;
  padding: 0 0 0 14px;
  border-left: 2px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.task-version p {
  margin: 0 0 4px;
}

.version-head {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.version-head strong {
  color: var(--text);
}

.version-reason {
  font-size: var(--text-sm);
}

.version-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--text-muted);
}

.version-fragment {
  font-style: italic;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.version-reqs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: var(--text-xs);
}

.req {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  font-variant-numeric: tabular-nums;
}

.muted {
  color: var(--text-muted);
}

@media (prefers-reduced-motion: reduce) {
  .versions summary::before {
    transition: none;
  }
}
</style>
