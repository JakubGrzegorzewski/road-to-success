<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";
import { useI18n } from "vue-i18n";

/**
 * A short notification floating at the bottom of the screen (above the phone navigation).
 * Closes itself after `duration` ms; a new `message` restarts the timer.
 */
const props = withDefaults(defineProps<{ message: string; title?: string; duration?: number }>(), {
  title: '',
  duration: 7000,
});
const emit = defineEmits<{ (e: 'close'): void }>();

const { t } = useI18n();
let timer: ReturnType<typeof setTimeout> | undefined;

watch(
    () => `${props.title}\n${props.message}`,
    () => {
      clearTimeout(timer);
      timer = setTimeout(() => emit('close'), props.duration);
    },
    { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <Teleport to="body">
    <div class="toast" role="status" aria-live="polite">
      <svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <p class="toast-text">
        <strong v-if="title">{{ title }}</strong>
        <span>{{ message }}</span>
      </p>
      <button type="button" class="toast-close" :aria-label="t('edit.close')" :title="t('edit.close')" @click="emit('close')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.toast {
  position: fixed;
  z-index: 2100;
  left: 50%;
  bottom: calc(24px + var(--safe-bottom));
  transform: translateX(-50%);
  width: min(520px, calc(100vw - 32px));
  box-sizing: border-box;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 8px 12px 16px;
  border-radius: var(--radius-card);
  background: var(--slate);
  color: #fff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  font-family: var(--font);
  animation: toast-in 0.18s ease-out;
}

.toast-icon {
  flex: none;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  color: var(--star);
}

.toast-text {
  flex: 1 1 auto;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-sm);
  line-height: 1.45;
}

.toast-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  margin: -10px 0 -10px 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.toast-close svg {
  width: 20px;
  height: 20px;
}

.toast-close:hover {
  background: rgba(255, 255, 255, 0.1);
}

.toast-close:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -2px;
}

@media (max-width: 599px) {
  .toast {
    /* above the bottom navigation */
    bottom: calc(var(--bottom-nav-height) + var(--safe-bottom) + 12px);
  }
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translate(-50%, 8px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .toast {
    animation: none;
  }
}
</style>
