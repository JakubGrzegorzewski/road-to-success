<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import TextSelectionComponent from "@/components/Universal/TextSelectionComponent.vue";
import CollaborativeTextarea from "@/components/Universal/CollaborativeTextarea.vue";
import TaskComponent from "@/components/Advancement/TaskComponent.vue";
import TaskReportComponent from "@/components/Advancement/TaskReportComponent.vue";
import TaskVersionsComponent from "@/components/Advancement/TaskVersionsComponent.vue";
import type { IRank, IRequirement, ITask, ITaskDefinition, Status } from "@/scripts/interfaces.ts";
import { isDefinitionEmpty, sameDefinition, Task } from "@/scripts/database/Task";
import { requirementLabel } from "@/scripts/database/Requirement";
import { taskIdeaFragments } from "@/scripts/helperFunctions";
import { commentPrefs } from "@/scripts/commentPrefs";
import { useLayout } from "@/scripts/composables";
import CommentButton from "@/components/Comments/CommentButton.vue";
import CommentThread from "@/components/Comments/CommentThread.vue";
import { useCommentsContext } from "@/components/Comments/commentsContext";
import { targetKey } from "@/scripts/database/Comment";

const { t, locale } = useI18n()
const { isWide } = useLayout()

/**
 * A task on the trail. While the advancement is being planned the task is edited live (and
 * together with other devices). Once the advancement is opened, the task is shown read-only and
 * changed with "Zmień zadanie": the edit is a draft until saved, and saving archives the
 * previous version (Task.revise).
 */
const props = defineProps<{
  task: ITask
  rank: IRank
  requirements: IRequirement[]
  index?: number
  /** The advancement is opened: changes create versions. */
  opened?: boolean
}>();

const ideaWords = computed(() => props.rank.idea.split(' '))

// ---------------------------------------------------------------- revision (opened advancement)
const editing = ref(false)
const draft = reactive<ITaskDefinition>({ content: '', requirementIds: [], partIdea: [] })
const reason = ref('')
const draftArea = ref<HTMLTextAreaElement | null>(null)
const isEmptyTask = computed(() => isDefinitionEmpty(props.task, ideaWords.value.length))
const draftChanged = computed(() => !sameDefinition(props.task, draft))

function startEditing(focus = true) {
  draft.content = props.task.content
  draft.requirementIds = [...props.task.requirementIds]
  draft.partIdea = [...props.task.partIdea]
  reason.value = ''
  editing.value = true
  void nextTick(() => {
    autoGrow()
    if (focus) draftArea.value?.focus()
  })
}

// a task added after opening has nothing to archive yet: show its editor straight away
watch(() => props.opened, (opened) => {
  if (opened && isEmptyTask.value && !editing.value) startEditing(false)
  if (!opened) editing.value = false
}, { immediate: true })

async function saveRevision() {
  const by = comments.people.value.find(p => p.id === commentPrefs.authorId)
  await Task.revise(props.task.id, { ...draft, requirementIds: [...draft.requirementIds], partIdea: [...draft.partIdea] }, {
    reason: reason.value,
    by: by ? { id: by.id, name: by.fullName } : null,
  })
  editing.value = false
}

function autoGrow() {
  const area = draftArea.value
  if (!area) return
  area.style.height = 'auto'
  area.style.height = `${Math.max(area.scrollHeight, 120)}px`
}

// ---------------------------------------------------------------- editors (live or draft)
const current = computed<ITaskDefinition>(() => (editing.value ? draft : props.task))
const selected = computed(() => new Set(current.value.requirementIds))
const selectedCount = computed(() => props.requirements.filter(r => selected.value.has(r.id)).length)
const fragments = computed(() => taskIdeaFragments(props.task, props.rank.idea))
const selectedRequirements = computed(() => props.requirements.filter(r => props.task.requirementIds.includes(r.id)))

function onTextHighlighted(payload: { reset: boolean; text: string[] }) {
  const next = payload.reset ? ideaWords.value : payload.text
  if (editing.value) draft.partIdea = [...next]
  else void Task.setPartIdea(props.task.id, next)
}

function toggleRequirement(requirement: IRequirement) {
  if (editing.value) {
    draft.requirementIds = draft.requirementIds.includes(requirement.id)
      ? draft.requirementIds.filter(id => id !== requirement.id)
      : [...draft.requirementIds, requirement.id]
  } else void Task.toggleRequirement(props.task.id, requirement.id)
}

function setStatus(status: Status) {
  void Task.setStatus(props.task.id, status)
}

function remove() {
  void Task.deleteObject(props.task.id)
}

const label = (r: IRequirement) => requirementLabel(r, props.requirements)
const date = (ts: number) => new Date(ts).toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' })
const versionNumber = computed(() => props.task.versions.length + 1)

const comments = useCommentsContext()
const commentKey = computed(() => targetKey({ type: 'task', id: props.task.id }))
const threadInline = computed(() => comments.isOpen(commentKey.value) && !comments.usesSheet(commentKey.value))
</script>

<template>
  <TaskComponent :id="comments.anchorId(commentKey)" class="task-anchor" :task="props.task" :index="index" @delete:task="remove" @update:status="setStatus">
    <template #header-actions>
      <span v-if="task.versions.length > 0" class="version-pill" :title="task.revisedAt ? t('advancement.revision.since', { date: date(task.revisedAt) }) : undefined">
        {{ t('advancement.revision.version', { n: versionNumber }) }}
      </span>
      <CommentButton :target-key="commentKey" />
    </template>
    <div class="task-content">
      <!-- opened advancement: the agreed task, changed only on purpose -->
      <div v-if="opened && !editing" class="task-locked">
        <p class="task-text" :class="{ empty: !task.content.trim() }">{{ task.content.trim() || t('advancement.revision.noContent') }}</p>
        <div v-if="fragments.length > 0" class="locked-row">
          <span class="locked-label">{{ t('advancement.task.idea') }}</span>
          <p class="fragment">{{ fragments.join(' … ') }}</p>
        </div>
        <div class="locked-row">
          <span class="locked-label">{{ t('advancement.requirements') }}</span>
          <ul v-if="selectedRequirements.length > 0" class="locked-requirements">
            <li v-for="requirement in selectedRequirements" :key="requirement.id">
              <strong>{{ label(requirement) }}.</strong> {{ requirement.content }}
            </li>
          </ul>
          <p v-else class="muted">—</p>
        </div>
        <div class="locked-actions">
          <span v-if="task.revisedAt" class="muted version-note">{{ t('advancement.revision.versionSince', { n: versionNumber, date: date(task.revisedAt) }) }}</span>
          <ButtonComponent class="change-task" :button-text="t('advancement.revision.change')" button-style="default-light" @click="startEditing()" />
        </div>
      </div>

      <template v-else>
        <p v-if="editing" class="revision-banner" role="status">
          {{ isEmptyTask ? t('advancement.revision.editingNew') : t('advancement.revision.editing') }}
        </p>
        <TextSelectionComponent
            :text="current.partIdea"
            :original-text="ideaWords"
            @text-highlighted="onTextHighlighted"
        />
        <CollaborativeTextarea v-if="!editing" :task-id="props.task.id" :placeholder="t('advancement.task.placeholder')" :label="t('advancement.task.content')" />
        <textarea
            v-else
            ref="draftArea"
            v-model="draft.content"
            class="multiline-text-input draft-text"
            rows="5"
            :placeholder="t('advancement.task.placeholder')"
            :aria-label="t('advancement.task.content')"
            @input="autoGrow"
        />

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

        <div v-if="editing" class="revision-form">
          <label v-if="!isEmptyTask" class="reason">
            <span class="locked-label">{{ t('advancement.revision.reason') }}</span>
            <input v-model="reason" class="text-input-component" type="text" maxlength="300" :placeholder="t('advancement.revision.reasonPlaceholder')" />
          </label>
          <div class="revision-actions">
            <ButtonComponent v-if="!isEmptyTask" :button-text="t('edit.cancel')" button-style="ghost" @click="editing = false" />
            <ButtonComponent
                class="save-revision"
                :button-text="isEmptyTask ? t('advancement.revision.saveNew') : t('advancement.revision.save')"
                button-style="primary"
                :disabled="!draftChanged"
                @click="saveRevision"
            />
          </div>
        </div>
      </template>

      <TaskVersionsComponent v-if="task.versions.length > 0" :versions="task.versions" :rank="rank" :requirements="requirements" />

      <TaskReportComponent :task="task" />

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

.version-pill {
  font-size: var(--text-xs);
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--secondary-color);
  white-space: nowrap;
}

.task-locked {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.task-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.55;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
}

.task-text.empty,
.muted {
  color: var(--text-muted);
}

.locked-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.locked-row p {
  margin: 0;
}

.locked-label {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-muted);
}

.fragment {
  font-style: italic;
}

.locked-requirements {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-sm);
  line-height: 1.45;
}

.locked-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.version-note {
  font-size: var(--text-xs);
  margin-right: auto;
}

.revision-banner {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--accent-warning-soft);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.draft-text {
  display: block;
  resize: vertical;
  overflow: hidden;
  min-height: 120px;
  line-height: 1.55;
}

.revision-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.reason {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.revision-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

@media (pointer: coarse) {
  .draft-text,
  .reason input {
    font-size: 16px; /* avoids iOS zoom on focus */
  }
}

@media (max-width: 599px) {
  .task-content {
    padding: var(--space-2xs) 0 0;
    gap: var(--space-sm);
  }
}
</style>
