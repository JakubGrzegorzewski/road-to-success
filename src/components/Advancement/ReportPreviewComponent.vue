<script setup lang="ts">
import { reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { TaskRow } from "@/scripts/pdf/advancementViewModel";
import { fileIndex, fileUrl } from "@/scripts/files/fileStore";
import { isEmbeddableImage } from "@/scripts/files/prepareFile";

/** A task's report in the document preview: text, attachment names and photos (as in the PDF). */
const props = defineProps<{ task: TaskRow }>();
const { t } = useI18n();

const urls = reactive<Record<string, string | null>>({});
watch(
    () => props.task.attachments.map(a => `${a.hash}:${fileIndex.hashes.has(a.hash)}`).join(','),
    async () => {
      for (const a of props.task.attachments) {
        if (!isEmbeddableImage(a.type) || urls[a.hash] || !fileIndex.hashes.has(a.hash)) continue;
        urls[a.hash] = await fileUrl(a.hash);
      }
    },
    { immediate: true },
);
</script>

<template>
  <div class="report-preview">
    <p class="report-text">{{ task.report || '—' }}</p>
    <template v-if="task.attachments.length > 0">
      <strong class="label">{{ t('pdf.attachments') }}:</strong>
      <ul class="names">
        <li v-for="a in task.attachments" :key="a.id">{{ a.name }}</li>
      </ul>
      <div class="photos">
        <template v-for="a in task.attachments" :key="a.id">
          <img v-if="urls[a.hash]" :src="urls[a.hash]!" :alt="a.name" />
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.report-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.report-text {
  margin: 0 0 4px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.label {
  font-size: 0.9em;
}

.names {
  margin: 0;
  padding-left: 20px;
  font-size: 0.92em;
}

.photos {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 4px;
}

.photos:empty {
  display: none;
}

.photos img {
  width: 100%;
  max-height: 260px;
  object-fit: contain;
  object-position: left top;
}
</style>
