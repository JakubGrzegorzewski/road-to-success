<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { CardType } from '@/scripts/enums';
import PlusIconComponent from "@/components/Universal/Icons/PlusIconComponent.vue";
import ImportIconComponent from "@/components/Universal/Icons/ImportIconComponent.vue";
import TrailProgressComponent from "@/components/Advancement/TrailProgressComponent.vue";
import { Status, type IRank } from "@/scripts/interfaces.ts";
import { rankIconUrl } from "@/scripts/rankAssets";

const { t } = useI18n();

const props = withDefaults(defineProps<{
  type?: CardType;
  rank?: IRank;
  menteeName?: string;
  mentorName?: string;
  /** Statuses of the advancement's tasks, in order (progress bar). */
  statuses?: Status[];
  /** Open comments of the advancement (badge). */
  openComments?: number;
  /** Someone else wrote since this device last left the advancement. */
  newComments?: boolean;
}>(), {
  type: CardType.DEFAULT,
  statuses: () => [],
  openComments: 0,
  newComments: false,
});

defineEmits<{
  (e: 'click'): void;
  (e: 'delete-rank'): void;
}>();

const done = computed(() => props.statuses.filter(s => s === Status.COMPLETED).length);
</script>

<template>
  <div
      class="advancement-card-out"
      :class="{ 'centered-card': props.type !== CardType.DEFAULT }"
      :style="rank?.colorHex ? { '--rank-color': rank.colorHex } : undefined"
  >
    <template v-if="props.type === CardType.DEFAULT">
      <button
          type="button"
          class="advancement-card-in shifts-up"
          @click="$emit('click')"
      >
        <span class="card-top">
          <span class="rank-badge">
            <img v-if="rankIconUrl(rank)" :src="rankIconUrl(rank)" alt="" />
          </span>
          <span class="card-rank">{{ rank?.fullName }}</span>
        </span>

        <span class="people">
          <span class="person">
            <span class="person-role">{{ t('user.mentee') }}</span>
            <span class="person-name">{{ menteeName || '—' }}</span>
          </span>
          <span class="person">
            <span class="person-role">{{ t('user.mentor') }}</span>
            <span class="person-name">{{ mentorName || '—' }}</span>
          </span>
        </span>

        <span class="progress">
          <TrailProgressComponent :statuses="statuses" />
          <span class="progress-row">
            <span v-if="statuses.length" class="progress-text">
              {{ t('advancement.progress.tasksDone') }}: <strong>{{ t('advancement.progress.of', { done, total: statuses.length }) }}</strong>
            </span>
            <span v-else class="progress-text">{{ t('advancement.progress.noTasks') }}</span>
            <span v-if="openComments > 0" class="comments-badge" :class="{ 'has-new': newComments }">
              <span v-if="newComments" class="new-dot" aria-hidden="true" />
              {{ t('advancement.comment.openCount', { n: openComments }, openComments) }}
            </span>
          </span>
        </span>
      </button>

      <button type="button" class="advancement-card-delete" :aria-label="t('advancement.delete')" :title="t('advancement.delete')" @click.stop="$emit('delete-rank')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.8 11.2A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.8L17.5 7M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    </template>

    <button v-else-if="props.type === CardType.ADD" type="button" class="advancement-card-in static-layout add-layout" @click="$emit('click')">
      <span class="static-icon"><PlusIconComponent class="card-icon" fill-color="currentColor" /></span>
      <span class="static-label">{{ t('advancement.add') }}</span>
    </button>

    <button v-else type="button" class="advancement-card-in static-layout" @click="$emit('click')">
      <span class="static-icon"><ImportIconComponent class="card-icon" fill-color="currentColor" /></span>
      <span class="static-label">{{ t('advancement.import') }}</span>
    </button>
  </div>
</template>

<style scoped>
.advancement-card-out {
  --rank-color: var(--text-muted);
  position: relative;
  display: flex;
  min-width: 0;
}

.advancement-card-in {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 18px;
  width: 100%;
  min-height: 236px;
  padding: 20px 20px 18px;
  text-align: left;
  font-family: var(--font);
  color: var(--text);
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}

/* rank colour: a thin band along the top edge */
.shifts-up::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 4px;
  background: var(--rank-color);
}

@media (prefers-color-scheme: dark) {
  .shifts-up::before {
    background: color-mix(in srgb, var(--rank-color) 65%, white);
  }
}

@media (hover: hover) {
  .advancement-card-in:hover {
    border-color: var(--border-strong);
    box-shadow: 0 8px 24px -12px var(--shadow-medium);
  }
}

.card-top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-right: 36px; /* delete button */
}

.rank-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--rank-color) 10%, var(--surface-raised));
}

.rank-badge img {
  width: 38px;
  height: 38px;
  object-fit: contain;
}

@media (prefers-color-scheme: dark) {
  .rank-badge {
    background: rgba(255, 255, 255, 0.92);
  }
}

.card-rank {
  font-size: var(--text-lg);
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.people {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.person {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.person-role {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.person-name {
  font-size: var(--text-md);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.progress {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
}

.progress-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.progress-text {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.progress-text strong {
  color: var(--text);
  font-weight: 700;
}

.advancement-card-delete {
  position: absolute;
  top: 12px;
  right: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 7px;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.advancement-card-delete svg {
  width: 100%;
  height: 100%;
}

@media (hover: hover) {
  .advancement-card-delete:hover {
    color: var(--accent-error);
    background: color-mix(in srgb, var(--accent-error) 10%, transparent);
  }
}

.comments-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--accent-warning-soft);
  color: var(--on-warning);
  border: 1px solid color-mix(in srgb, var(--accent-warning) 50%, transparent);
  font-size: 12px;
  font-weight: 700;
}

.comments-badge .new-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent-error);
}

/* "add" and "import": quiet tiles at the end of the grid */
.static-layout {
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: transparent;
  border: 1.5px dashed var(--border-strong);
  color: var(--text-muted);
}

.static-layout.add-layout {
  color: var(--secondary-color);
  border-color: color-mix(in srgb, var(--secondary-color) 55%, transparent);
}

@media (hover: hover) {
  .static-layout:hover {
    background: var(--accent-soft);
    border-color: var(--secondary-color);
    color: var(--secondary-color);
    box-shadow: none;
  }
}

.static-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: color-mix(in srgb, currentColor 10%, transparent);
}

.card-icon {
  width: 22px;
  height: 22px;
  pointer-events: none;
}

.static-label {
  font-size: var(--text-md);
  font-weight: 700;
}

/* Phones: compact rows */
@media (max-width: 599px) {
  .advancement-card-in {
    min-height: 0;
    gap: 12px;
    padding: 16px 14px 14px;
  }

  .card-top {
    gap: 12px;
  }

  .rank-badge {
    width: 44px;
    height: 44px;
  }

  .rank-badge img {
    width: 32px;
    height: 32px;
  }

  .people {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 6px 20px;
  }

  .person-name {
    font-size: 15px;
  }

  .static-layout {
    flex-direction: row;
    justify-content: flex-start;
    min-height: 60px;
    padding: 10px 14px;
  }

  .static-icon {
    width: 36px;
    height: 36px;
  }

  .card-icon {
    width: 18px;
    height: 18px;
  }

  .advancement-card-delete {
    top: 14px;
    right: 6px;
    width: var(--touch-target);
    height: var(--touch-target);
    padding: 11px;
  }
}
</style>
