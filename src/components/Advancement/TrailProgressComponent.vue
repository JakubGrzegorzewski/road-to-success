<script setup lang="ts">
import type { Status } from '@/scripts/interfaces'
import { statusColor } from '@/scripts/statusStyle'

/**
 * "Pasek szlaku": one segment per task, coloured by its status (docs/DESIGN.md).
 * Decorative: the numbers next to it carry the information.
 */
const props = defineProps<{ statuses: readonly Status[] }>()
</script>

<template>
  <span class="trail" :class="{ empty: props.statuses.length === 0 }" aria-hidden="true">
    <span v-for="(status, i) in props.statuses" :key="i" class="segment" :style="{ backgroundColor: statusColor(status) }" />
  </span>
</template>

<style scoped>
.trail {
  display: flex;
  gap: 3px;
  width: 100%;
  height: 6px;
}

.segment {
  flex: 1 1 0;
  min-width: 4px;
  border-radius: 3px;
}

.trail.empty {
  border-radius: 3px;
  background: repeating-linear-gradient(90deg, var(--border-strong) 0 8px, transparent 8px 13px);
  opacity: 0.8;
}
</style>
