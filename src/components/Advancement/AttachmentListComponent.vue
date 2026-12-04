<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import type { IAttachment, ITask } from "@/scripts/interfaces";
import { Task } from "@/scripts/database/Task";
import { addFilesToTask, formatFileSize } from "@/scripts/files/attachments";
import { fileIndex, fileUrl, initFileStore } from "@/scripts/files/fileStore";
import { ATTACHMENT_ACCEPT, attachmentKind } from "@/scripts/files/prepareFile";
import { fileSyncStatus } from "@/scripts/sync/fileSync";

/** Photos and PDFs of a task's report: thumbnails, add (button or drop), open, download, remove. */
const props = defineProps<{ task: ITask }>();

const { t, locale } = useI18n();
const input = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const errors = ref<string[]>([]);
const dragging = ref(false);
const removing = ref<IAttachment | null>(null);
const viewing = ref<IAttachment | null>(null);
const urls = reactive<Record<string, string | null>>({});

onMounted(() => void initFileStore());

// object URLs for the files that are on this device (re-checked when files arrive)
watch(
    () => props.task.attachments.map(a => `${a.hash}:${fileIndex.hashes.has(a.hash)}`).join(','),
    async () => {
      for (const a of props.task.attachments) {
        if (urls[a.hash] || !fileIndex.hashes.has(a.hash)) continue;
        urls[a.hash] = await fileUrl(a.hash);
      }
    },
    { immediate: true },
);

const kind = (a: IAttachment) => attachmentKind(a.type, a.name) ?? 'pdf';
const size = (a: IAttachment) => formatFileSize(a.size, locale.value);
const progress = (a: IAttachment) => {
  const d = fileSyncStatus.downloading[a.hash];
  return d && d.size > 0 ? Math.floor((d.received / d.size) * 100) : null;
};

async function add(files: FileList | File[] | null | undefined) {
  const list = files ? Array.from(files) : [];
  if (list.length === 0 || busy.value) return;
  busy.value = true;
  errors.value = [];
  try {
    const { failed } = await addFilesToTask(props.task.id, list);
    errors.value = failed.map(e => t(`advancement.report.errors.${e.code}`, { name: e.fileName }));
  } finally {
    busy.value = false;
    if (input.value) input.value.value = '';
  }
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  void add(e.dataTransfer?.files);
}

async function confirmRemove() {
  const a = removing.value;
  removing.value = null;
  if (a) await Task.removeAttachment(props.task.id, a.id);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && viewing.value) viewing.value = null;
}
onMounted(() => document.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));

const viewingUrl = computed(() => (viewing.value ? urls[viewing.value.hash] ?? null : null));
</script>

<template>
  <div
      class="attachments"
      :class="{ dragging }"
      @dragover.prevent="dragging = true"
      @dragleave.self="dragging = false"
      @drop.prevent="onDrop"
  >
    <div class="attachments-head">
      <h4>{{ t('advancement.report.attachments') }}</h4>
      <ButtonComponent
          class="add-attachment"
          :button-text="busy ? t('advancement.report.adding') : t('advancement.report.add')"
          button-style="default-light"
          :disabled="busy"
          @click="input?.click()"
      >
        <template #icon>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </template>
      </ButtonComponent>
      <input
          ref="input"
          class="file-input"
          type="file"
          multiple
          :accept="ATTACHMENT_ACCEPT"
          :aria-label="t('advancement.report.add')"
          @change="add(($event.target as HTMLInputElement).files)"
      />
    </div>

    <p v-if="task.attachments.length === 0" class="hint">{{ t('advancement.report.noAttachments') }}</p>

    <ul v-else class="attachment-grid">
      <li v-for="a in task.attachments" :key="a.id" class="attachment" :class="kind(a)">
        <template v-if="urls[a.hash]">
          <button v-if="kind(a) === 'image'" type="button" class="thumb" :aria-label="t('advancement.report.openImage', { name: a.name })" @click="viewing = a">
            <img :src="urls[a.hash]!" :alt="a.name" loading="lazy" />
          </button>
          <a v-else class="thumb pdf-thumb" :href="urls[a.hash]!" target="_blank" rel="noopener" :aria-label="t('advancement.report.openPdf', { name: a.name })">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><text x="12" y="17" text-anchor="middle" font-size="5.5" font-weight="700" fill="currentColor">PDF</text></svg>
          </a>
        </template>
        <div v-else class="thumb missing" :title="t('advancement.report.waiting')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        <div class="attachment-info">
          <span class="attachment-name" :title="a.name">{{ a.name }}</span>
          <span class="attachment-meta">
            <template v-if="urls[a.hash]">{{ size(a) }}</template>
            <template v-else-if="progress(a) !== null">{{ t('advancement.report.receiving', { p: progress(a) }) }}</template>
            <template v-else>{{ t('advancement.report.waiting') }}</template>
          </span>
          <span class="attachment-actions">
            <a v-if="urls[a.hash]" :href="urls[a.hash]!" :download="a.name" class="link">{{ t('advancement.report.download') }}</a>
            <button type="button" class="link danger" @click="removing = a">{{ t('edit.delete') }}</button>
          </span>
        </div>
      </li>
    </ul>

    <ul v-if="errors.length > 0" class="errors" role="alert">
      <li v-for="(e, i) in errors" :key="i">{{ e }}</li>
    </ul>
    <p class="hint drop-hint">{{ t('advancement.report.dropHint') }}</p>
  </div>

  <PopupComponent
      v-if="removing"
      :title="t('advancement.report.removeTitle')"
      :message="`${removing.name}. ${t('advancement.report.removeMessage')}`"
      :option-one="{ text: t('edit.delete'), style: 'error', action: confirmRemove }"
      :option-two="{ text: t('edit.cancel'), action: () => { removing = null } }"
  />

  <Teleport to="body">
    <div v-if="viewing" class="lightbox" role="dialog" :aria-label="viewing.name" @click.self="viewing = null">
      <figure>
        <img v-if="viewingUrl" :src="viewingUrl" :alt="viewing.name" />
        <figcaption>
          <span class="lightbox-name">{{ viewing.name }}</span>
          <a v-if="viewingUrl" :href="viewingUrl" :download="viewing.name" class="lightbox-link">{{ t('advancement.report.download') }}</a>
          <button type="button" class="lightbox-link" @click="viewing = null">{{ t('edit.close') }}</button>
        </figcaption>
      </figure>
    </div>
  </Teleport>
</template>

<style scoped>
.attachments {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  border-radius: var(--radius-control);
  outline: 2px dashed transparent;
  outline-offset: 4px;
  transition: outline-color 0.15s ease;
}

.attachments.dragging {
  outline-color: var(--secondary-color);
}

.attachments-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  flex-wrap: wrap;
}

h4 {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-muted);
}

.file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.drop-hint {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .drop-hint {
    display: block;
  }
}

.attachment-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-xs);
}

.attachment {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control);
  background: var(--surface);
  min-width: 0;
}

.thumb {
  flex: none;
  width: 64px;
  height: 64px;
  border-radius: 6px;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-muted);
  cursor: pointer;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb svg {
  width: 34px;
  height: 34px;
}

.pdf-thumb {
  color: var(--status-failed);
}

.thumb.missing {
  cursor: default;
  border-style: dashed;
}

.attachment-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.attachment-name {
  font-size: var(--text-sm);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.attachment-actions {
  display: flex;
  gap: 12px;
}

.link {
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--secondary-color);
  background: none;
  border: none;
  padding: 4px 0;
  cursor: pointer;
  text-decoration: none;
}

.link:hover {
  text-decoration: underline;
}

.link.danger {
  color: var(--accent-error);
}

.errors {
  margin: 0;
  padding: 8px 12px 8px 28px;
  border-radius: var(--radius-control);
  background: var(--accent-warning-soft);
  font-size: var(--text-xs);
}

@media (pointer: coarse) {
  .link {
    min-height: 32px;
    padding: 6px 0;
  }
}

.lightbox {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(16px, var(--safe-top)) 16px max(16px, var(--safe-bottom));
  background: rgba(14, 19, 21, 0.86);
}

.lightbox figure {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  max-height: 100%;
}

.lightbox img {
  max-width: 100%;
  max-height: calc(100dvh - 110px);
  object-fit: contain;
  border-radius: 6px;
  background: white;
}

.lightbox figcaption {
  display: flex;
  align-items: center;
  gap: 16px;
  color: #fff;
  font-size: var(--text-sm);
  flex-wrap: wrap;
  justify-content: center;
}

.lightbox-name {
  max-width: 60vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lightbox-link {
  font: inherit;
  font-weight: 700;
  color: #fff;
  background: rgba(255, 255, 255, 0.14);
  border: none;
  border-radius: var(--radius-control);
  padding: 8px 14px;
  min-height: var(--touch-target);
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  text-decoration: none;
}
</style>
