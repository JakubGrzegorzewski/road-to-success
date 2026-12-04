<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import TextSelectionComponent from "@/components/Universal/TextSelectionComponent.vue";
import CollaborativeTextarea from "@/components/Universal/CollaborativeTextarea.vue";
import TaskComponent from "@/components/Advancement/TaskComponent.vue";
import type { IRank, IRequirement, ITask, Status } from "@/scripts/interfaces.ts";
import { Task } from "@/scripts/database/Task";
import { requirementLabel } from "@/scripts/database/Requirement";
import { useLayout } from "@/scripts/composables";
import CommentButton from "@/components/Comments/CommentButton.vue";
import CommentThread from "@/components/Comments/CommentThread.vue";
import { useCommentsContext } from "@/components/Comments/commentsContext";
import { targetKey } from "@/scripts/database/Comment";

const { t } = useI18n()
const { isWide } = useLayout()

const props = defineProps<{
  task: ITask
  rank: IRank
  requirements: IRequirement[]
  index?: number
}>();

const ideaWords = computed(() => props.rank.idea.split(' '))
const selected = computed(() => new Set(props.task.requirementIds))
const selectedCount = computed(() => props.requirements.filter(r => selected.value.has(r.id)).length)

function onTextHighlighted(payload: { reset: boolean; text: string[] }) {
  void Task.setPartIdea(props.task.id, payload.reset ? ideaWords.value : payload.text)
}

function toggleRequirement(requirement: IRequirement) {
  void Task.toggleRequirement(props.task.id, requirement.id)
}

function setStatus(status: Status) {
  void Task.setStatus(props.task.id, status)
}

function remove() {
  void Task.deleteObject(props.task.id)
}

const label = (r: IRequirement) => requirementLabel(r, props.requirements)

const comments = useCommentsContext()
const commentKey = computed(() => targetKey({ type: 'task', id: props.task.id }))
const threadInline = computed(() => comments.isOpen(commentKey.value) && !comments.usesSheet(commentKey.value))
</script>

<template>
  <TaskComponent :id="comments.anchorId(commentKey)" class="task-anchor" :task="props.task" :index="index" @delete:task="remove" @update:status="setStatus">
    <template #header-actions>
      <CommentButton :target-key="commentKey" />
    </template>
    <div class="task-content">
      <TextSelectionComponent
          :text="props.task.partIdea"
          :original-text="ideaWords"
          @text-highlighted="onTextHighlighted"
      />
      <CollaborativeTextarea :task-id="props.task.id" :placeholder="t('advancement.task.placeholder')" :label="t('advancement.task.content')" />

      <h3 v-if="isWide" class="section-label">{{ t("advancement.requirements") }}</h3>

      <!-- wide screens: compact buttons with the full text on hover -->
      <div v-if="isWide" class="task-requirements">
        <ButtonComponent
            v-for="requirement in requirements"
            :key="requirement.id"
            :button-text="label(requirement)"
            :buttonStyle="selected.has(requirement.id) ? 'primary' : 'default-light'"
            :button-hint="requirement.content"
            :aria-pressed="selected.has(requirement.id)"
            @click="toggleRequirement(requirement)"
        />
      </div>

      <!-- phones/tablets: no hover, so show the text with large touch targets -->
      <details v-else class="requirement-picker">
        <summary>
          {{ t('advancement.requirements') }} · {{ t('advancement.task.selectedCount', { n: selectedCount }) }}
        </summary>
        <ul>
          <li v-for="requirement in requirements" :key="requirement.id">
            <label class="requirement-option" :class="{ checked: selected.has(requirement.id) }">
              <input type="checkbox" :checked="selected.has(requirement.id)" @change="toggleRequirement(requirement)" />
              <span><strong>{{ label(requirement) }}.</strong> {{ requirement.content }}</span>
            </label>
          </li>
        </ul>
      </details>

      <section v-if="threadInline" class="task-comments" :aria-label="t('advancement.comment.title')">
        <h3>{{ t('advancement.comment.title') }}</h3>
        <CommentThread :target="{ type: 'task', id: props.task.id }" />
      </section>
    </div>
  </TaskComponent>
</template>

<style scoped>
h3 {
  margin: 0;
}
.section-label {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-muted);
  margin-bottom: -6px;
}
.task-anchor {
  scroll-margin-top: 80px;
}
.task-comments {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding-top: var(--space-sm);
  border-top: 1px solid var(--border);
}
.task-comments h3 {
  font-size: var(--text-md);
}
.task-content {
  display: flex;
  flex-direction: column;
  padding: var(--space-xs) 0 0;
  align-items: stretch;
  gap: var(--space-md);
  min-width: 0;
}

.task-requirements {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
}

.task-requirements :deep(.button) {
  min-width: 42px;
  min-height: 34px;
  padding: 6px 10px;
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.requirement-picker {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0 12px;
}

.requirement-picker[open] {
  padding-bottom: 12px;
}

.requirement-picker summary {
  cursor: pointer;
  min-height: var(--touch-target);
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  list-style: none;
}

.requirement-picker summary::-webkit-details-marker {
  display: none;
}

.requirement-picker summary::before {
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

.requirement-picker[open] summary::before {
  transform: rotate(45deg);
}

.requirement-picker ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.requirement-option {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  min-height: var(--touch-target);
  padding: 10px 12px;
  border-radius: var(--radius-control);
  border: 1px solid var(--border);
  font-size: var(--text-sm);
  line-height: 1.45;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.requirement-option.checked {
  border-color: var(--secondary-color);
  background: var(--accent-soft);
}

.requirement-option input {
  width: 20px;
  height: 20px;
  flex: none;
  margin-top: 0;
  accent-color: var(--accent-fill);
}

@media (max-width: 599px) {
  .task-content {
    padding: var(--space-2xs) 0 0;
    gap: var(--space-sm);
  }
}
</style>
