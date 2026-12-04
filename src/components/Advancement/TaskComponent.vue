<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import DropDownSelectionComponent from "@/components/Universal/DropDownSelectionComponent.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import { Status, type ITask } from "@/scripts/interfaces.ts";
import { statusColor } from "@/scripts/statusStyle";

/** Card frame of a task: status selector (+ `header-actions` slot), content slot, delete with confirmation. */
const props = defineProps<{
  task: ITask,
  index?: number,
}>();

const emits = defineEmits<{
  (e: 'delete:task'): void;
  (e: 'update:status', status: Status): void;
}>();

const { t } = useI18n();
const shouldShowAccept = ref<boolean>(false);

function onStatusChange(status: Status) {
  emits('update:status', status);
}

const statusOptions = [
  { value: Status.CREATED, label: 'statusOptions.created' },
  { value: Status.IN_PROGRESS, label: 'statusOptions.in_progress' },
  { value: Status.PENDING, label: 'statusOptions.pending' },
  { value: Status.COMPLETED, label: 'statusOptions.completed' },
  { value: Status.FAILED, label: 'statusOptions.failed' },
];

</script>

<template>
<article class="task" :style="{ '--status-color': statusColor(props.task.status) }">
  <span v-if="index !== undefined" class="waypoint" aria-hidden="true">{{ index }}</span>
  <div class="task-content">
    <header class="task-header">
      <h2 v-if="index !== undefined" class="task-number">{{ t('advancement.task.task') }} {{ index }}</h2>
      <div class="task-header-actions">
        <slot name="header-actions" />
        <DropDownSelectionComponent
            :model-value="props.task.status"
            :options="statusOptions"
            translate-labels
            styles="width: 172px"
            :dot-color="statusColor(props.task.status)"
            @update:model-value="onStatusChange"
        >
          <template #option="{ option }">
            <span class="status-option-dot" :style="{ backgroundColor: statusColor(option.value) }" aria-hidden="true" />
            {{ t(option.label) }}
          </template>
        </DropDownSelectionComponent>
      </div>
    </header>
    <slot/>
    <ButtonComponent
        class="task-delete"
        button-style="danger-ghost"
        :button-text="t('advancement.task.delete')"
        @click="shouldShowAccept = true"
    />
    <PopupComponent
        v-if="shouldShowAccept"
        :title="t('popups.delete.title')"
        :message="t('popups.delete.message')"
        :option-one="{ text: t('edit.delete'), style: 'error', action: () => { emits('delete:task'); shouldShowAccept = false } }"
        :option-two="{ text: t('edit.cancel'), action: () => { shouldShowAccept = false } }"
    />
  </div>
</article>
</template>

<style scoped>
.task {
  --status-color: var(--status-created);
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* the trail: a dashed path from this waypoint to the next one (docs/DESIGN.md) */
.task::before {
  content: '';
  position: absolute;
  left: calc(-56px + var(--trail-x, 22px) - 1px);
  top: 20px;
  bottom: calc(-1 * var(--space-md) - 20px);
  width: 2px;
  background: repeating-linear-gradient(to bottom, var(--border-strong) 0 7px, transparent 7px 13px);
}

.waypoint {
  position: absolute;
  left: calc(-56px + var(--trail-x, 22px) - 16px);
  top: 18px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--status-color);
  color: white;
  font-family: var(--font);
  font-size: var(--text-sm);
  font-weight: 900;
  box-shadow: 0 0 0 4px var(--surface);
  transition: background-color 0.25s ease;
}

.task-content {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-card);
  padding: var(--space-md) var(--space-md) var(--space-sm);
  gap: 10px;
  min-width: 0;
  align-items: stretch;
  background: var(--surface-raised);
  color: var(--text);
  border: 1px solid var(--border);
}

.task-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  flex-wrap: wrap;
}

.task-header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin-left: auto;
}

.task-number {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 900;
}

.status-option-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 4px;
}

.task-delete {
  align-self: flex-end;
}

@media (max-width: 599px) {
  .task::before {
    left: calc(-34px + var(--trail-x, 14px) - 1px);
    top: 16px;
    bottom: calc(-1 * var(--space-sm) - 16px);
  }
  .waypoint {
    left: calc(-34px + var(--trail-x, 14px) - 13px);
    top: 14px;
    width: 26px;
    height: 26px;
    font-size: 13px;
    box-shadow: 0 0 0 3px var(--surface);
  }
  .task-content {
    padding: var(--space-sm);
  }
  .task-header {
    gap: var(--space-xs);
  }
  .task-header-actions :deep(.dropdown-root) {
    width: 150px !important;
  }
}
</style>
