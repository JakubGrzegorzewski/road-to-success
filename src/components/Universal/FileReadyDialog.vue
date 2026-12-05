<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PopupComponent from './PopupComponent.vue'
import { deliverFile, type GeneratedFile } from '@/scripts/pdf/deliverPdf'

/** Some devices need a fresh tap after a long PDF or ZIP export. */
const file = defineModel<GeneratedFile | null>({ required: true })
const { t } = useI18n()

function close() {
  file.value = null
}

async function deliver(prefer: 'share' | 'download') {
  if (!file.value) return
  const result = await deliverFile(file.value.blob, file.value.name, { prefer })
  if (result !== 'needs-gesture') close()
}
</script>

<template>
  <PopupComponent
      v-if="file"
      :title="t('pdf.ready')"
      :message="t('pdf.readyMessage')"
      :option-three="{ text: t('edit.close'), style: 'ghost', action: close }"
      :option-one="{ text: t('pdf.save'), action: () => deliver('download') }"
      :option-two="{ text: t('pdf.share'), action: () => deliver('share') }"
      :dismiss="close"
  />
</template>
