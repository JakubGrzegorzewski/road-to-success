<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const version = __APP_VERSION__
const year = new Date().getFullYear()
</script>

<template>
  <footer>
    <div class="footer-thing">
      <router-link to="/podziekowania" class="thanks-link">{{ t('thanks.link') }}</router-link>
      <span class="version">v{{ version }}</span>
      <p>&copy; 2025–{{ year }} Jakub Grzegorzewski</p>
    </div>
  </footer>
</template>

<style scoped>
footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  border-top: 1px solid var(--border);
  padding: var(--space-sm) var(--space-md);
  padding-bottom: calc(var(--space-sm) + var(--safe-bottom));
}

.footer-thing {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  font-family: var(--font);
  color: var(--text-muted);
  font-size: var(--text-xs);
  text-align: right;
}

.footer-thing p {
  margin: 0;
}

.thanks-link {
  color: white;
  opacity: 0.85;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.thanks-link:hover {
  opacity: 1;
}

.version {
  opacity: 0.8;
}
</style>
