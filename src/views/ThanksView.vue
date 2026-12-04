<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()


const photos = import.meta.glob<string>('@/assets/images/thanks.jpeg', {
  eager: true,
  import: 'default',
})
const photo = Object.values(photos)[0] as string | undefined
</script>

<template>
  <article class="thanks">
    <figure v-if="photo" class="photo">
      <img :src="photo" :alt="t('thanks.photoAlt')" decoding="async" />
    </figure>

    <h1>{{ t('thanks.title') }}</h1>
    <blockquote>
      <p>{{ t('thanks.message') }}</p>
    </blockquote>

    <router-link to="/" class="back">{{ t('thanks.back') }}</router-link>
  </article>
</template>

<style scoped>
.thanks {
  max-width: 720px;
  margin: 0 auto;
  padding: var(--space-md);
  font-family: 'Museo', sans-serif;
  text-align: center;
}

.photo {
  margin: var(--space-md) 0;
}

.photo img {
  display: block;
  width: 100%;
  max-height: 60vh;
  object-fit: cover;
  border-radius: 12px;
  box-shadow: 0 6px 18px var(--shadow-medium);
}

h1 {
  margin: var(--space-md) 0 var(--space-sm);
}

blockquote {
  margin: 0 auto var(--space-md);
  padding: var(--space-sm) var(--space-md);
  max-width: 560px;
  border-left: 4px solid var(--secondary-color);
  background: var(--surface-raised);
  border-radius: 0 12px 12px 0;
  box-shadow: 0 4px 14px var(--shadow-light);
  text-align: left;
}

blockquote p {
  margin: 0;
  font-size: 1.1rem;
  line-height: 1.6;
}

.back {
  display: inline-flex;
  align-items: center;
  min-height: var(--touch-target);
  color: var(--secondary-color);
}
</style>
