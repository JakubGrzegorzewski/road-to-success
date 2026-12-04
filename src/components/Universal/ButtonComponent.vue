<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(defineProps<{
  buttonText?: string;
  buttonHint?: string;
  buttonIcon?: string;
  buttonStyle?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  /** Full width on phones. */
  block?: boolean;
}>(), {
  buttonStyle: 'default',
  type: 'button',
  disabled: false,
  block: false,
});

const resolvedImageSrc = computed(() => {
  if (props.buttonIcon) {
    return new URL(props.buttonIcon.replace('@', '../..'), import.meta.url).href
  }
  return ''
})
</script>

<template>
  <button :type="type" :disabled="disabled" :class="[`btn--${buttonStyle}`, 'button', { block }]" :title="buttonHint">
    <img v-if="buttonIcon" :src="resolvedImageSrc" alt="" class="button-icon">
    <slot name="icon" />
    <span v-if="buttonText" class="button-text">{{ buttonText }}</span>
    <span v-if="buttonHint" class="button-hint" aria-hidden="true">{{ buttonHint }}</span>
  </button>
</template>

<style scoped>
  .button {
    position: relative;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    padding: 8px 16px;
    min-height: 40px;
    cursor: pointer;
    font-size: var(--text-sm);
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.1s ease;
    white-space: nowrap;
    font-family: var(--font);
    width: fit-content;
    max-width: 100%;
    color: white;
    font-weight: 700;
    -webkit-tap-highlight-color: transparent;
  }

  .button-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .button-icon {
    width: 16px;
    height: 16px;
    object-fit: contain;
  }

  .button:active:not(:disabled) {
    transform: translateY(1px);
  }

  .button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* dark neutral: the default action */
  .btn--default,
  .btn--secondary {
    background-color: var(--text);
    color: var(--surface-raised);
  }

  .btn--default-light {
    background-color: var(--surface-raised);
    color: var(--text);
    border-color: var(--border-strong);
  }

  .btn--primary,
  .btn--info {
    background-color: var(--accent-fill);
  }

  .btn--success {
    background-color: var(--accent-success);
  }

  .btn--warning {
    background-color: var(--accent-warning);
    color: #241900;
  }

  .btn--error {
    background-color: var(--accent-error);
  }

  .btn--white {
    background-color: white;
    color: var(--primary-color);
  }

  .btn--ghost {
    background: transparent;
    color: inherit;
    border-color: var(--border-strong);
    font-weight: 500;
  }

  .btn--danger-ghost {
    background: transparent;
    color: var(--accent-error);
    border-color: color-mix(in srgb, var(--accent-error) 40%, transparent);
  }

  @media (hover: hover) {
    .btn--danger-ghost:hover:not(:disabled) {
      background-color: color-mix(in srgb, var(--accent-error) 10%, transparent);
      border-color: var(--accent-error);
    }
    .btn--primary:hover:not(:disabled),
    .btn--info:hover:not(:disabled) {
      background-color: var(--accent-fill-hover);
    }
    .btn--default:hover:not(:disabled),
    .btn--secondary:hover:not(:disabled),
    .btn--success:hover:not(:disabled),
    .btn--error:hover:not(:disabled),
    .btn--warning:hover:not(:disabled) {
      filter: brightness(1.1);
    }
    .btn--ghost:hover:not(:disabled),
    .btn--default-light:hover:not(:disabled) {
      background-color: var(--accent-soft);
      border-color: var(--secondary-color);
    }
  }

  .button-hint {
    font-size: 13px;
    font-weight: 500;
    line-height: 1.4;
    visibility: hidden;
    opacity: 0;
    background-color: var(--text);
    color: var(--surface-raised);
    text-align: left;
    padding: 8px 10px;
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 5;
    border-radius: var(--radius-control);
    white-space: normal;
    font-family: var(--font);
    box-shadow: var(--shadow-float);
    width: 300px;
    max-width: min(300px, 80vw);
    pointer-events: none;
    transition: opacity 0.15s ease;
  }

  @media (hover: hover) {
    .button:hover .button-hint,
    .button:focus-visible .button-hint {
      visibility: visible;
      opacity: 1;
    }
  }

  /* touch screens: comfortable targets (≥ 44 px) */
  @media (pointer: coarse) {
    .button {
      min-height: var(--touch-target);
      font-size: 15px;
      padding: 10px 18px;
    }
  }

  @media (max-width: 599px) {
    .button.block {
      width: 100%;
    }
  }
</style>
