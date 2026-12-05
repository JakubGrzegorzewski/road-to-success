<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import DropDownSelectionComponent from "@/components/Universal/DropDownSelectionComponent.vue";
import SyncStatusComponent from '@/components/Website/SyncStatusComponent.vue'
import { setLocale, type AppLocale } from '@/scripts/i18n'
import { useLayout } from '@/scripts/composables'

const { t, locale } = useI18n()
const route = useRoute()
const { isMobile } = useLayout()

const langOptions: { value: AppLocale; label: string }[] = [
  { value: 'pl', label: 'Polski' },
  { value: 'en', label: 'English' },
]

const currentLocale = computed<AppLocale>({
  get: () => locale.value as AppLocale,
  set: (value) => setLocale(value),
})

const links = computed(() => [
  { to: '/', label: t('nav.advancements'), active: ['Home', 'Advancement', 'AddPerson'].includes(String(route.name)) },
  { to: '/synchronizacja', label: t('nav.sync'), active: ['Sync', 'JoinRoom'].includes(String(route.name)) },
  { to: '/ustawienia', label: t('nav.settings'), active: route.name === 'Settings' },
  { to: '/pomoc', label: t('nav.help'), active: ['Help', 'HelpArticle'].includes(String(route.name)) },
])
</script>

<template>
  <nav class="nav" :class="{ mobile: isMobile }" :aria-label="t('app.name')">
    <router-link class="brand" to="/" :aria-label="t('nav.home')">
      <img class="nav-logo" src="../../assets/logo.svg" alt="">
      <span class="brand-name">{{ t('app.name') }}</span>
    </router-link>

    <ul v-if="!isMobile" class="links">
      <li v-for="link in links" :key="link.to">
        <router-link :to="link.to" class="link" :class="{ active: link.active }" :aria-current="link.active ? 'page' : undefined">
          {{ link.label }}
        </router-link>
      </li>
    </ul>

    <div class="right">
      <SyncStatusComponent :compact="isMobile" />
      <div v-if="!isMobile" class="selector-style">
        <DropDownSelectionComponent v-model="currentLocale" :options="langOptions" styles="width: 124px" />
      </div>
    </div>
  </nav>
</template>

<style scoped>
  .nav {
    position: relative;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: var(--space-lg);
    background-color: var(--slate);
    color: white;
    padding-top: var(--safe-top);
    padding-left: calc(var(--space-md) + var(--safe-left));
    padding-right: calc(var(--space-md) + var(--safe-right));
    min-height: calc(60px + var(--safe-top));
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 0;
    color: white;
    text-decoration: none;
    font-family: var(--font);
    font-weight: 700;
    font-size: 17px;
    letter-spacing: -0.01em;
    white-space: nowrap;
    flex: none;
  }

  .nav-logo {
    width: 34px;
    height: 34px;
    flex: none;
  }

  .links {
    display: flex;
    align-self: stretch;
    gap: 4px;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .links li {
    display: flex;
  }

  .link {
    position: relative;
    display: inline-flex;
    align-items: center;
    padding: 0 12px;
    color: rgba(255, 255, 255, 0.72);
    text-decoration: none;
    font-family: var(--font);
    font-weight: 500;
    font-size: 15px;
    transition: color 0.15s ease;
  }

  .link::after {
    content: '';
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: 0;
    height: 3px;
    border-radius: 3px 3px 0 0;
    background: transparent;
  }

  .link:hover {
    color: white;
  }

  .link.active {
    color: white;
    font-weight: 700;
  }

  .link.active::after {
    background: var(--star);
  }

  .link:focus-visible {
    outline-offset: -4px;
  }

  .right {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    min-width: 0;
  }

  .selector-style {
    display: flex;
    align-items: center;
  }

  /* the language picker sits on the dark bar */
  .selector-style :deep(.dropdown-trigger) {
    min-height: 34px;
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.16);
    color: white;
  }

  .selector-style :deep(.dropdown-trigger:hover) {
    border-color: rgba(255, 255, 255, 0.4);
  }

  /* Phones: slim top bar (navigation moves to the bottom bar) */
  .nav.mobile {
    min-height: calc(52px + var(--safe-top));
    gap: var(--space-xs);
    padding-left: calc(var(--space-sm) + var(--safe-left));
    padding-right: calc(var(--space-sm) + var(--safe-right));
  }

  .nav.mobile .nav-logo {
    width: 30px;
    height: 30px;
  }

  .nav.mobile .brand-name {
    font-size: 16px;
  }

  .nav.mobile .right {
    flex: 1 1 auto;
    justify-content: flex-end;
  }

  @media (max-width: 760px) {
    .nav:not(.mobile) .brand-name {
      display: none;
    }
    .nav:not(.mobile) {
      gap: var(--space-md);
    }
  }
</style>
