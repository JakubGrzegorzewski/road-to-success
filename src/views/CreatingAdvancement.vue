<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import IdeaTaskComponent from "@/components/Advancement/IdeaTaskComponent.vue";
import ButtonComponent from "@/components/Universal/ButtonComponent.vue";
import DropDownSelectionComponent from "@/components/Universal/DropDownSelectionComponent.vue";
import PopupComponent from "@/components/Universal/PopupComponent.vue";
import AsSimpleAdvancementComponent from "@/components/Advancement/AsSimpleAdvancementComponent.vue";
import AsTableAdvancementComponent from "@/components/Advancement/AsTableAdvancementComponent.vue";
import EyeIconComponent from "@/components/Universal/Icons/EyeIconComponent.vue";
import TrailProgressComponent from "@/components/Advancement/TrailProgressComponent.vue";
import AdvancementReportComponent from "@/components/Advancement/AdvancementReportComponent.vue";
import AsReportDocumentComponent from "@/components/Advancement/AsReportDocumentComponent.vue";
import ReportFileActions from "@/components/Advancement/ReportFileActions.vue";
import ToastComponent from "@/components/Universal/ToastComponent.vue";
import HelpLink from "@/components/Universal/HelpLink.vue";
import CommentButton from "@/components/Comments/CommentButton.vue";
import CommentSheet from "@/components/Comments/CommentSheet.vue";
import CommentsSummary from "@/components/Comments/CommentsSummary.vue";
import GeneralComments from "@/components/Comments/GeneralComments.vue";
import { anchorIdFor, COMMENTS_CONTEXT, keyFromHash, type CommentsContext } from "@/components/Comments/commentsContext";
import { isClosedStatus, Status, type IComment, type IRankInProgress, type ITask, type IUser } from "@/scripts/interfaces.ts";
import { ITypesEnum } from "@/scripts/eventBus";
import { Rank } from "@/scripts/database/Rank.ts";
import { RankInProgress } from "@/scripts/database/RankInProgress.ts";
import { User } from "@/scripts/database/User.ts";
import { Requirement, requirementLabel } from "@/scripts/database/Requirement.ts";
import { Task } from "@/scripts/database/Task.ts";
import { Comment, groupByTarget, openCount, type CommentTargetKey } from "@/scripts/database/Comment";
import { commentPrefs, loadCommentPrefs, markCommentsSeen } from "@/scripts/commentPrefs";
import { getIdeaSegments } from "@/scripts/helperFunctions.ts";
import { rankBackgroundUrl, rankIconUrl } from "@/scripts/rankAssets";
import { buildAdvancementViewModel } from "@/scripts/pdf/advancementViewModel";
import { buildAdvancementPdf, loadPdfMake, pdfFileName, type PdfLabels, type PdfLayout } from "@/scripts/pdf/buildAdvancementPdf";
import type { CommentScope } from "@/scripts/pdf/advancementViewModel";
import { deliverPdf } from "@/scripts/pdf/deliverPdf";
import { useDbUpdates, useLayout } from "@/scripts/composables";
import { getFile } from "@/scripts/files/fileStore";

const { t, locale } = useI18n();
const router = useRouter();
const route = useRoute();
const { isMobile } = useLayout();

const props = defineProps<{
  id: string,
  /** The report tab (/stopien/:id/sprawozdanie); default: tasks. */
  tab?: 'report',
}>();

// ---------------------------------------------------------------- data
const rankInProgress = ref<IRankInProgress>();
const people = ref<IUser[]>([]);
const tasks = ref<ITask[]>([]);
const comments = ref<IComment[]>([]);
const state = ref<'loading' | 'ready' | 'missing'>('loading');

const rank = computed(() => Rank.find(rankInProgress.value?.rankId));
const requirements = computed(() => Requirement.findByRankId(rank.value?.id));
const mentee = computed(() => people.value.find(p => p.id === rankInProgress.value?.personId));
const mentor = computed(() => people.value.find(p => p.id === rankInProgress.value?.mentorId));
const coveredRequirements = computed(() => new Set(tasks.value.flatMap(task => task.requirementIds)));
const coveredCount = computed(() => requirements.value.filter(r => coveredRequirements.value.has(r.id)).length);
const completedCount = computed(() => tasks.value.filter(task => task.status === Status.COMPLETED).length);
const taskStatuses = computed(() => tasks.value.map(task => task.status));
const ideaSegments = computed(() => (rank.value ? getIdeaSegments(rank.value.idea, tasks.value) : []));
const rankOptions = Rank.list().map(r => ({ value: r.id, label: r.fullName }));
const peopleOptions = computed(() => people.value.map(p => ({ value: p.id, label: p.fullName })));

async function loadRankInProgress() {
  const found = await RankInProgress.findById(props.id);
  rankInProgress.value = found;
  if (!found) state.value = 'missing';
  // e.g. opened on a new device before synchronisation delivered this advancement
  else if (state.value === 'missing') await load();
}

async function loadComments() {
  comments.value = await Comment.getByRankInProgressId(props.id);
}

async function load() {
  state.value = 'loading';
  await loadRankInProgress();
  if (!rankInProgress.value) return;
  [people.value, tasks.value, comments.value] = await Promise.all([
    User.getAll(),
    Task.getByRankInProgressId(props.id),
    Comment.getByRankInProgressId(props.id),
    loadCommentPrefs(),
  ]);
  state.value = 'ready';
  onCommentsLoaded();
}

useDbUpdates([ITypesEnum.ERankInProgress, ITypesEnum.EUser, ITypesEnum.ETask, ITypesEnum.ETaskComment], async (type) => {
  if (type === ITypesEnum.ERankInProgress) {
    await loadRankInProgress();
    await loadComments();
  } else if (type === ITypesEnum.EUser) people.value = await User.getAll();
  else if (type === ITypesEnum.ETask) {
    tasks.value = await Task.getByRankInProgressId(props.id);
    await loadComments();
  } else if (type === ITypesEnum.ETaskComment) await loadComments();
});

onMounted(load);
watch(() => props.id, (_id, previous) => {
  if (previous) void markCommentsSeen(previous);
  commentsInitialised = false;
  void load();
});

// ---------------------------------------------------------------- comments
const commentGroups = computed(() => groupByTarget(comments.value));
const seenAt = ref<number | undefined>();
const sheetKey = ref<CommentTargetKey | null>(null);
const expanded = ref(new Set<CommentTargetKey>());
const requirementsDetails = ref<HTMLDetailsElement | null>(null);
let commentsInitialised = false;

const usesSheet = (key: CommentTargetKey) => key.startsWith('req:') || (key.startsWith('task:') && isMobile.value);
const isOpen = (key: CommentTargetKey) => (usesSheet(key) ? sheetKey.value === key : expanded.value.has(key));

function setExpanded(key: CommentTargetKey, value: boolean) {
  const next = new Set(expanded.value);
  if (value) next.add(key);
  else next.delete(key);
  expanded.value = next;
}

function openThread(key: CommentTargetKey) {
  if (usesSheet(key)) sheetKey.value = key;
  else setExpanded(key, true);
}

function toggleThread(key: CommentTargetKey) {
  if (!isOpen(key)) openThread(key);
  else if (usesSheet(key)) sheetKey.value = null;
  else setExpanded(key, false);
}

async function reveal(key: CommentTargetKey) {
  if (key.startsWith('req:') && requirementsDetails.value) requirementsDetails.value.open = true;
  openThread(key);
  await nextTick();
  document.getElementById(anchorIdFor(key))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function targetLabel(key: CommentTargetKey): string {
  if (key === 'adv') return t('advancement.comment.general');
  if (key.startsWith('task:')) {
    const index = tasks.value.findIndex(task => task.id === key.slice(5));
    return t('advancement.comment.targetTask', { n: index + 1 });
  }
  const requirement = Requirement.find(Number(key.slice(4)));
  return t('advancement.comment.targetRequirement', { label: requirement ? requirementLabel(requirement, requirements.value) : key.slice(4) });
}

const commentsContext: CommentsContext = {
  rankInProgress,
  people,
  groups: commentGroups,
  seenAt,
  sheetKey,
  expanded,
  usesSheet,
  isOpen,
  toggle: toggleThread,
  open: openThread,
  reveal: (key) => void reveal(key),
  closeSheet: () => { sheetKey.value = null },
  targetLabel,
  anchorId: anchorIdFor,
  linkFor: (key) => `${location.origin}/stopien/${props.id}#${anchorIdFor(key)}`,
};
provide(COMMENTS_CONTEXT, commentsContext);

/** Targets in page order (summary panel). */
const commentOrder = computed<CommentTargetKey[]>(() => [
  'adv',
  ...tasks.value.map(task => `task:${task.id}` as const),
  ...requirements.value.map(r => `req:${r.id}` as const),
]);

const sheetSubtitle = computed(() => {
  const key = sheetKey.value;
  if (!key) return '';
  if (key.startsWith('req:')) {
    const requirement = Requirement.find(Number(key.slice(4)));
    return requirement ? `${requirementLabel(requirement, requirements.value)}. ${requirement.content}` : '';
  }
  if (key.startsWith('task:')) return tasks.value.find(task => task.id === key.slice(5))?.content.trim().slice(0, 240) ?? '';
  return '';
});

/** First load: snapshot "last visit", expand open general notes, follow a #zadanie-… link. */
function onCommentsLoaded() {
  if (commentsInitialised) return;
  commentsInitialised = true;
  seenAt.value = commentPrefs.seenAt[props.id];
  expanded.value = new Set();
  sheetKey.value = null;
  if (openCount(commentGroups.value.get('adv') ?? []) > 0) setExpanded('adv', true);
  void followHash();
}

async function followHash() {
  const key = keyFromHash(route.hash);
  if (!key) return;
  await nextTick();
  await reveal(key);
}

watch(() => route.hash, () => {
  if (state.value === 'ready') void followHash();
});

// "new since the last visit" is measured from leaving the view (or hiding the app)
function onVisibility() {
  if (document.visibilityState === 'hidden') void markCommentsSeen(props.id);
}
onMounted(() => document.addEventListener('visibilitychange', onVisibility));
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  if (state.value === 'ready') void markCommentsSeen(props.id);
});

// ---------------------------------------------------------------- editing
const pendingRankId = ref<number | null>(null);
const lostRequirementComments = ref(0);

async function requestRankChange(rankId: number) {
  if (!rankInProgress.value || rankId === rankInProgress.value.rankId) return;
  const lost = await Comment.countLostOnRankChange(rankInProgress.value.id, rankId);
  if (tasks.value.length === 0 && lost === 0) void RankInProgress.update({ ...rankInProgress.value, rankId });
  else {
    lostRequirementComments.value = lost;
    pendingRankId.value = rankId;
  }
}

const rankChangeMessage = computed(() => {
  const lost = lostRequirementComments.value;
  return t('popups.changeRank.message') + (lost > 0 ? ' ' + t('advancement.comment.orphanedOnRankChange', { n: lost }, lost) : '');
});

async function confirmRankChange() {
  if (rankInProgress.value && pendingRankId.value !== null) {
    await RankInProgress.update({ ...rankInProgress.value, rankId: pendingRankId.value });
  }
  pendingRankId.value = null;
}

function setPerson(field: 'personId' | 'mentorId', id: string) {
  if (rankInProgress.value) void RankInProgress.update({ ...rankInProgress.value, [field]: id });
}

const setMentee = (id: string) => setPerson('personId', id);
const setMentor = (id: string) => setPerson('mentorId', id);

// ---------------------------------------------------------------- opening the advancement
/** yyyy-mm-dd while the "open" dialog is shown. */
const openingDate = ref<string | null>(null);
const confirmUndoOpening = ref(false);
const longDate = (ts: number) => new Date(ts).toLocaleDateString(locale.value, { year: 'numeric', month: 'long', day: 'numeric' });

function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function startOpening() {
  openingDate.value = isoDay(new Date());
}

async function confirmOpening() {
  const value = openingDate.value;
  if (!rankInProgress.value || !value) return;
  const [y, m, d] = value.split('-').map(Number);
  // the chosen day, at noon local time (stable across time zones of the synced devices)
  await RankInProgress.setOpened(rankInProgress.value.id, new Date(y!, (m ?? 1) - 1, d ?? 1, 12).getTime());
  openingDate.value = null;
}

async function undoOpening() {
  if (rankInProgress.value) await RankInProgress.setOpened(rankInProgress.value.id, null);
  confirmUndoOpening.value = false;
}

async function addTask() {
  if (!rankInProgress.value) return;
  await Task.add(rankInProgress.value.id);
}

// ---------------------------------------------------------------- tabs: tasks / report
/** Tasks that are neither completed nor failed (with their numbers). */
const openTasks = computed(() =>
    tasks.value.flatMap((task, i) => (isClosedStatus(task.status) ? [] : [i + 1])));
const closedCount = computed(() => tasks.value.length - openTasks.value.length);
/** The report can be written once every task is completed or failed. */
const reportUnlocked = computed(() => tasks.value.length > 0 && openTasks.value.length === 0);
const showReport = computed(() => props.tab === 'report' && reportUnlocked.value);
const lockedToast = ref<{ title: string; message: string } | null>(null);

function lockedMessage(): { title: string; message: string } {
  if (tasks.value.length === 0) return { title: t('advancement.reportTab.lockedTitle'), message: t('advancement.reportTab.lockedNoTasks') };
  const list = openTasks.value.map(n => `${t('advancement.task.task')} ${n}`).join(', ');
  return {
    title: t('advancement.reportTab.lockedTitle'),
    message: t('advancement.reportTab.lockedRemaining', { list }),
  };
}

async function openReportTab() {
  // a status changed a moment ago may not have reached this view yet
  if (!reportUnlocked.value) tasks.value = await Task.getByRankInProgressId(props.id);
  if (!reportUnlocked.value) {
    lockedToast.value = lockedMessage();
    return;
  }
  lockedToast.value = null;
  if (props.tab !== 'report') void router.push({ name: 'AdvancementReport', params: { id: props.id } });
}

function openTasksTab() {
  if (props.tab === 'report') void router.push({ name: 'Advancement', params: { id: props.id } });
}

// a link to the report (or a task reopened on another device) while it is locked: back to tasks
watch([() => props.tab, reportUnlocked, state], () => {
  if (state.value !== 'ready' || props.tab !== 'report' || reportUnlocked.value) return;
  lockedToast.value = lockedMessage();
  void router.replace({ name: 'Advancement', params: { id: props.id } });
}, { immediate: true });

// switching tabs (or the report locking on another device) leaves the preview
watch(showReport, () => {
  isPdfHidden.value = true;
});

// ---------------------------------------------------------------- preview & PDF
const isPdfHidden = ref(true);
const layout = ref<PdfLayout>(readPreference('rts.pdfLayout', 'table') as PdfLayout);
const withBackground = ref(readPreference('rts.pdfBackground', '1') === '1');
// off by default: the PDF is usually the document handed in
const withComments = ref(readPreference('rts.pdfComments', '0') === '1');
const commentScope = ref<CommentScope>(readPreference('rts.pdfCommentScope', 'open') === 'all' ? 'all' : 'open');
// off by default: the report has its own file in the report tab
const withReports = ref(readPreference('rts.pdfReports', '0') === '1');
const withHistory = ref(readPreference('rts.pdfHistory', '0') === '1');
const pdfBusy = ref(false);
const pdfError = ref(false);
const pdfReady = ref<{ blob: Blob; name: string } | null>(null);

function readPreference(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

watch(layout, v => writePreference('rts.pdfLayout', v));
watch(withBackground, v => writePreference('rts.pdfBackground', v ? '1' : '0'));
watch(withComments, v => writePreference('rts.pdfComments', v ? '1' : '0'));
watch(commentScope, v => writePreference('rts.pdfCommentScope', v));
watch(withReports, v => writePreference('rts.pdfReports', v ? '1' : '0'));
watch(withHistory, v => writePreference('rts.pdfHistory', v ? '1' : '0'));
const hasVersions = computed(() => tasks.value.some(task => task.versions.length > 0));
watch(isPdfHidden, hidden => {
  // warm up the PDF engine while the user looks at the preview
  if (!hidden) void loadPdfMake().catch(() => undefined);
  window.scrollTo({ top: 0 });
});

const viewModel = computed(() => {
  if (!rankInProgress.value || !rank.value) return null;
  return buildAdvancementViewModel({
    rankInProgress: rankInProgress.value,
    tasks: tasks.value,
    requirements: requirements.value,
    rank: rank.value,
    person: mentee.value,
    mentor: mentor.value,
    ...(withComments.value ? { comments: comments.value, people: people.value, commentScope: commentScope.value } : {}),
    includeReports: withReports.value,
    includeHistory: withHistory.value && hasVersions.value,
  });
});

/** The report document (report tab preview): every task with its report. */
const reportViewModel = computed(() => {
  if (!rankInProgress.value || !rank.value) return null;
  return buildAdvancementViewModel({
    rankInProgress: rankInProgress.value,
    tasks: tasks.value,
    requirements: requirements.value,
    rank: rank.value,
    person: mentee.value,
    mentor: mentor.value,
    includeReports: true,
  });
});
const previewLabel = computed(() => (showReport.value ? t('advancement.reportTab.preview') : t('advancement.preview')));

function pdfLabels(): PdfLabels {
  return {
    title: t('pdf.title'),
    idea: t('advancement.idea'),
    mentee: t('advancement.mentee'),
    mentor: t('advancement.mentor'),
    requirements: t('advancement.requirements'),
    requirement: t('requirement.requirement'),
    tasks: t('advancement.task.tasks'),
    task: t('advancement.task.task'),
    status: t('status'),
    ideaFragment: t('pdf.ideaFragment'),
    none: '—',
    generatedOn: t('pdf.generatedOn'),
    comments: {
      title: t('pdf.comments'),
      general: t('advancement.comment.general'),
      appendix: t('pdf.commentsAppendix'),
      resolved: t('advancement.comment.resolved'),
      mentor: t('advancement.comment.roleMentor'),
      mentee: t('advancement.comment.roleMentee'),
      // the builder fills the placeholders in
      taskRef: t('pdf.taskRef', { n: '{n}' }),
      requirementRef: t('pdf.requirementRef', { label: '{label}' }),
      generalRef: t('pdf.generalRef'),
    },
    reports: {
      report: t('pdf.report'),
      reports: t('pdf.reports'),
      attachments: t('pdf.attachments'),
      versions: t('pdf.versions'),
      // the builder fills the placeholders in
      versionNote: t('pdf.versionNote', { n: '{n}', date: '{date}' }),
      previousVersion: t('pdf.previousVersion', { n: '{n}', date: '{date}' }),
      reason: t('pdf.reason'),
      openedOn: t('pdf.openedOn'),
    },
    statuses: {
      [Status.DRAFT]: t('statusOptions.draft'),
      [Status.CREATED]: t('statusOptions.created'),
      [Status.IN_PROGRESS]: t('statusOptions.in_progress'),
      [Status.COMPLETED]: t('statusOptions.completed'),
      [Status.FAILED]: t('statusOptions.failed'),
    },
  };
}

async function generatePdf() {
  const vm = viewModel.value;
  if (!vm || pdfBusy.value) return;
  pdfBusy.value = true;
  pdfError.value = false;
  try {
    const blob = await buildAdvancementPdf(
        { ...vm, generatedAt: new Date() },
        { layout: layout.value, labels: pdfLabels(), background: withBackground.value, locale: locale.value },
        { icon: rankIconUrl(rank.value), background: rankBackgroundUrl(rank.value) },
        async (hash) => {
          const file = await getFile(hash);
          return file ? new Blob([file.data], { type: file.type }) : undefined;
        },
    );
    const name = pdfFileName(vm);
    const result = await deliverPdf(blob, name, { title: [vm.rank.fullName, vm.menteeName].filter(Boolean).join(' – ') });
    // the user gesture expired while generating: let them tap again
    if (result === 'needs-gesture') pdfReady.value = { blob, name };
  } catch (e) {
    console.error('[pdf]', e);
    pdfError.value = true;
  } finally {
    pdfBusy.value = false;
  }
}

async function deliverReady(prefer: 'share' | 'download') {
  const ready = pdfReady.value;
  if (!ready) return;
  const result = await deliverPdf(ready.blob, ready.name, { prefer });
  if (result !== 'needs-gesture') pdfReady.value = null;
}

function print(): void {
  window.print();
}
</script>

<template>
  <div v-if="state === 'loading'" class="loading">
    <p>{{ t('statusOptions.loading') }}<span class="loading-dots"></span></p>
  </div>

  <div v-else-if="state === 'missing'" class="missing">
    <p>{{ t('advancement.notFound') }}</p>
    <ButtonComponent :button-text="t('advancement.backToList')" @click="router.push('/')" />
  </div>

  <template v-else-if="rankInProgress && rank">
    <section v-if="isPdfHidden" class="rank" :style="{ '--rank-color': rank.colorHex }">
      <header class="rank-header">
        <div class="rank-heading">
          <span v-if="rankIconUrl(rank)" class="rank-badge"><img :src="rankIconUrl(rank)" alt="" /></span>
          <h1 class="rank-title">{{ rank.fullName }}</h1>
        </div>

        <div class="rank-details">
          <div class="field">
            <DropDownSelectionComponent
                :model-value="rankInProgress.rankId"
                :label="t('advancement.select') + ':'"
                :options="rankOptions"
                block
                @update:model-value="requestRankChange"
            />
          </div>
          <div class="field">
            <DropDownSelectionComponent
                :model-value="rankInProgress.personId"
                :label="t('advancement.selectMentee') + ':'"
                :options="peopleOptions"
                block
                @update:model-value="setMentee"
            />
          </div>
          <div class="field field-with-action">
            <div class="field">
              <DropDownSelectionComponent
                  :model-value="rankInProgress.mentorId"
                  :label="t('advancement.selectMentor') + ':'"
                  :options="peopleOptions"
                  block
                  @update:model-value="setMentor"
              />
            </div>
            <router-link :to="'/dodaj-osobe/'" class="add-button" :aria-label="t('advancement.addPerson')" :title="t('advancement.addPerson')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5M19 8v6M22 11h-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </router-link>
          </div>
        </div>

        <div class="progress" :aria-label="t('advancement.progress.label')" role="group">
          <TrailProgressComponent :statuses="taskStatuses" class="progress-bar" />
          <div class="stats">
            <p class="stat">
              <span class="stat-label">{{ t('advancement.progress.tasksDone') }}</span>
              <span class="stat-value">{{ t('advancement.progress.of', { done: completedCount, total: tasks.length }) }}</span>
            </p>
            <p class="stat">
              <span class="stat-label">{{ t('advancement.progress.requirementsCovered') }}</span>
              <span class="stat-value">{{ t('advancement.progress.of', { done: coveredCount, total: requirements.length }) }}</span>
            </p>
          </div>
        </div>

        <div class="opening" :class="{ opened: !!rankInProgress.openedAt }">
          <p class="opening-text">
            <strong>{{ rankInProgress.openedAt ? t('advancement.opening.openedOn', { date: longDate(rankInProgress.openedAt) }) : t('advancement.opening.planning') }}</strong>
            <span class="opening-hint">{{ rankInProgress.openedAt ? t('advancement.opening.openedHint') : t('advancement.opening.planningHint') }}</span>
          </p>
          <ButtonComponent
              v-if="!rankInProgress.openedAt"
              class="open-advancement"
              :button-text="t('advancement.opening.open')"
              button-style="default-light"
              @click="startOpening"
          />
          <ButtonComponent
              v-else
              class="undo-opening"
              :button-text="t('advancement.opening.undo')"
              button-style="ghost"
              @click="confirmUndoOpening = true"
          />
        </div>
      </header>

      <nav class="view-tabs" :aria-label="t('advancement.reportTab.tabsLabel')">
        <button type="button" class="view-tab tasks-tab" :class="{ active: !showReport }" :aria-current="showReport ? undefined : 'page'" @click="openTasksTab">
          <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          <span>{{ t('advancement.reportTab.tasksTab') }}</span>
        </button>
        <button
            type="button"
            class="view-tab report-tab"
            :class="{ active: showReport, locked: !reportUnlocked }"
            :aria-current="showReport ? 'page' : undefined"
            :aria-describedby="'report-tab-state'"
            :title="reportUnlocked ? undefined : t('advancement.reportTab.lockedTitle')"
            @click="openReportTab"
        >
          <svg v-if="reportUnlocked" class="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <svg v-else class="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          <span>{{ t('advancement.reportTab.reportTab') }}</span>
          <span id="report-tab-state" class="tab-state">{{ reportUnlocked ? t('advancement.reportTab.unlocked') : t('advancement.reportTab.lockedBadge', { done: closedCount, total: tasks.length }) }}</span>
        </button>
      </nav>

      <template v-if="!showReport">
      <section class="idea-block" aria-labelledby="idea-title">
        <h2 id="idea-title" class="idea-title">{{ t('advancement.idea') }}</h2>
        <p class="idea"><template v-for="(segment, i) in ideaSegments" :key="i"><span :class="{ 'idea-part-highlight': segment.highlighted }">{{ segment.text }}</span></template></p>
      </section>

      <details v-if="rank.startRequirements.length > 0 && rank.endRequirements.length > 0" class="disclosure">
        <summary>{{ t('advancement.requirement.showRequirements') }}</summary>
        <div class="general-requirements">
          <h3>{{ t('advancement.requirement.start') }}</h3>
          <ul>
            <li v-for="req in rank.startRequirements" :key="req">{{ req }}</li>
          </ul>
          <h3>{{ t('advancement.requirement.end') }}</h3>
          <ul>
            <li v-for="req in rank.endRequirements" :key="req">{{ req }}</li>
          </ul>
        </div>
      </details>

      <details ref="requirementsDetails" class="disclosure">
        <summary>{{ t('advancement.requirement.showSelected') }}</summary>
        <div class="requirements-collapsed">
          <div v-for="requirement in requirements" :id="anchorIdFor(`req:${requirement.id}`)" :key="requirement.id" class="requirement-item" :class="{ covered: coveredRequirements.has(requirement.id) }">
            <div class="requirement-item-head">
              <CommentButton :target-key="`req:${requirement.id}`" />
              <div class="requirement-item-status">
                {{ coveredRequirements.has(requirement.id) ? "✔ " + t('advancement.requirement.added') : "✕ " + t('advancement.requirement.notAdded') }}
              </div>
            </div>
            <p><strong>{{ requirement.number }}.</strong> {{ requirement.content }}</p>
          </div>
        </div>
      </details>

      <CommentsSummary :order="commentOrder" />
      <GeneralComments />
      </template>
    </section>

    <section v-if="isPdfHidden && !showReport" class="rank-content" :aria-label="t('advancement.task.tasks')">
      <IdeaTaskComponent
          v-for="(task, index) in tasks"
          :key="task.id"
          :task="task"
          :index="index + 1"
          :rank="rank"
          :requirements="requirements"
          :opened="!!rankInProgress.openedAt"
      />
      <div class="trail-end">
        <span class="trail-star" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.3 6.3L12 16.8 6.4 20l1.3-6.3-4.8-4.3 6.4-.7z" fill="currentColor"/></svg>
        </span>
        <ButtonComponent
            class="add-task-button"
            :button-text="t('advancement.task.add')"
            button-style="primary"
            @click="addTask"
        >
          <template #icon>
            <svg class="add-task-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
          </template>
        </ButtonComponent>
      </div>
    </section>

    <AdvancementReportComponent
        v-else-if="isPdfHidden"
        :rank-in-progress="rankInProgress"
        :rank="rank"
        :tasks="tasks"
        :requirements="requirements"
        :mentee="mentee"
        :mentor="mentor"
        :background="withBackground"
    />

    <section v-else-if="showReport" class="preview report-preview-section">
      <div class="preview-toolbar" role="toolbar" :aria-label="t('advancement.reportTab.preview')">
        <label class="checkbox">
          <input v-model="withBackground" type="checkbox" />
          {{ t('pdf.background') }}
        </label>
        <HelpLink to="sprawozdania#plik-ze-sprawozdania" />
        <div class="toolbar-actions">
          <ReportFileActions
              :rank-in-progress="rankInProgress"
              :rank="rank"
              :tasks="tasks"
              :requirements="requirements"
              :mentee="mentee"
              :mentor="mentor"
              :background="withBackground"
              compact
          />
        </div>
      </div>
      <div id="print-capture-target" class="print-preview-scroll">
        <AsReportDocumentComponent v-if="reportViewModel" :vm="reportViewModel" :rank-icon="rankIconUrl(rank)" />
      </div>
    </section>

    <section v-else class="preview">
      <div class="preview-toolbar" role="toolbar" :aria-label="t('advancement.preview')">
        <div class="segmented" role="radiogroup" :aria-label="t('pdf.layout')">
          <button type="button" role="radio" :aria-checked="layout === 'table'" :class="{ active: layout === 'table' }" @click="layout = 'table'">{{ t('pdf.layoutTable') }}</button>
          <button type="button" role="radio" :aria-checked="layout === 'simple'" :class="{ active: layout === 'simple' }" @click="layout = 'simple'">{{ t('pdf.layoutSimple') }}</button>
        </div>
        <label class="checkbox">
          <input v-model="withBackground" type="checkbox" />
          {{ t('pdf.background') }}
        </label>
        <span class="comments-option">
          <label class="checkbox">
            <input v-model="withComments" type="checkbox" />
            {{ t('advancement.comment.pdfInclude') }}
          </label>
          <span v-if="withComments" class="segmented small" role="radiogroup" :aria-label="t('advancement.comment.pdfInclude')">
            <button type="button" role="radio" :aria-checked="commentScope === 'open'" :class="{ active: commentScope === 'open' }" @click="commentScope = 'open'">{{ t('advancement.comment.pdfOnlyOpen') }}</button>
            <button type="button" role="radio" :aria-checked="commentScope === 'all'" :class="{ active: commentScope === 'all' }" @click="commentScope = 'all'">{{ t('advancement.comment.pdfAll') }}</button>
          </span>
        </span>
        <label class="checkbox">
          <input v-model="withReports" type="checkbox" />
          {{ t('pdf.reportsInclude') }}
        </label>
        <label v-if="hasVersions" class="checkbox">
          <input v-model="withHistory" type="checkbox" />
          {{ t('pdf.historyInclude') }}
        </label>
        <HelpLink to="pdf#opcje-podgladu" />
        <div class="toolbar-actions">
          <ButtonComponent :button-text="pdfBusy ? t('pdf.generating') : t('pdf.download')" button-style="primary" :disabled="pdfBusy" @click="generatePdf" />
        </div>
      </div>

      <div id="print-capture-target" class="print-preview-scroll">
        <AsTableAdvancementComponent v-if="viewModel && layout === 'table'" :vm="viewModel" :rank-icon="rankIconUrl(rank)" />
        <AsSimpleAdvancementComponent v-if="viewModel && layout === 'simple'" :vm="viewModel" :rank-icon="rankIconUrl(rank)" />
      </div>
    </section>

    <button
        type="button"
        class="icon-button show-pdf-button"
        :aria-label="isPdfHidden ? previewLabel : t('advancement.backToEdit')"
        :title="isPdfHidden ? previewLabel : t('advancement.backToEdit')"
        @click="isPdfHidden = !isPdfHidden"
    >
      <EyeIconComponent color="currentColor" :model-value="isPdfHidden" />
      <span class="fab-label" aria-hidden="true">{{ isPdfHidden ? previewLabel : t('advancement.backToEdit') }}</span>
    </button>

    <ToastComponent v-if="lockedToast" :title="lockedToast.title" :message="lockedToast.message" @close="lockedToast = null" />
    <CommentSheet v-if="sheetKey" :key="sheetKey" :target-key="sheetKey" :subtitle="sheetSubtitle" />
    <PopupComponent
        v-if="pendingRankId !== null"
        :title="t('popups.changeRank.title')"
        :message="rankChangeMessage"
        :option-one="{ text: t('edit.yes'), style: 'error', action: confirmRankChange }"
        :option-two="{ text: t('edit.no'), action: () => { pendingRankId = null } }"
    />
    <PopupComponent
        v-if="pdfReady"
        :title="t('pdf.ready')"
        :message="t('pdf.readyMessage')"
        :option-three="{ text: t('edit.close'), style: 'ghost', action: () => { pdfReady = null } }"
        :option-one="{ text: t('pdf.save'), action: () => deliverReady('download') }"
        :option-two="{ text: t('pdf.share'), action: () => deliverReady('share') }"
        :dismiss="() => { pdfReady = null }"
    />
    <PopupComponent
        v-if="openingDate !== null"
        :title="t('advancement.opening.openTitle')"
        :message="t('advancement.opening.openMessage')"
        :option-one="{ text: t('edit.cancel'), style: 'ghost', action: () => { openingDate = null } }"
        :option-two="{ text: t('advancement.opening.open'), action: confirmOpening, disabled: !openingDate }"
        :dismiss="() => { openingDate = null }"
    >
      <label class="opening-date">
        <span>{{ t('advancement.opening.date') }}</span>
        <input v-model="openingDate" class="text-input-component" type="date" required />
      </label>
    </PopupComponent>
    <PopupComponent
        v-if="confirmUndoOpening"
        :title="t('advancement.opening.undoTitle')"
        :message="t('advancement.opening.undoMessage')"
        :option-one="{ text: t('advancement.opening.undo'), style: 'error', action: undoOpening }"
        :option-two="{ text: t('edit.cancel'), action: () => { confirmUndoOpening = false } }"
    />
    <PopupComponent
        v-if="pdfError"
        :title="t('pdf.failed')"
        :option-two="{ text: t('edit.ok'), action: () => { pdfError = false } }"
    />
  </template>
</template>

<style scoped>
.loading {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 50vh;
  font-family: var(--font);
  color: var(--text-muted);
}

.missing {
  max-width: 520px;
  margin: var(--space-lg) auto;
  padding: var(--space-md);
  text-align: center;
  font-family: var(--font);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
}

/* ------------------------------------------------------------ header */
.rank {
  --rank-color: var(--text-muted);
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-lg) var(--space-md) 0;
  font-family: var(--font);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-md);
}

.rank-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.rank-heading {
  display: flex;
  align-items: center;
  gap: 16px;
}

.rank-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--rank-color) 10%, var(--surface-raised));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rank-color) 20%, transparent);
}

.rank-badge img {
  width: 46px;
  height: 46px;
  object-fit: contain;
}

@media (prefers-color-scheme: dark) {
  .rank-badge {
    background: rgba(255, 255, 255, 0.92);
  }
}

.rank-title {
  margin: 0;
}

.rank-details {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-sm) var(--space-md);
  align-items: end;
}

.field {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  min-width: 0;
}

.field-with-action {
  flex-direction: row;
  align-items: flex-end;
  gap: var(--space-xs);
}

.field-with-action > .field {
  flex: 1 1 auto;
}

.add-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 9px;
  border-radius: var(--radius-control);
  border: 1px solid var(--border-strong);
  background: var(--surface-raised);
  color: var(--secondary-color);
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.add-button svg {
  width: 100%;
  height: 100%;
}

@media (hover: hover) {
  .add-button:hover {
    background: var(--accent-soft);
    border-color: var(--secondary-color);
  }
}

.progress {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.progress-bar {
  height: 8px;
}

.progress-bar :deep(.segment) {
  border-radius: 4px;
}

.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px var(--space-lg);
}

.stat {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: var(--text-sm);
}

.stat-label {
  color: var(--text-muted);
}

.stat-value {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* ------------------------------------------------------------ opening */
.opening {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: var(--radius-control);
  border: 1px dashed var(--border-strong);
}

.opening.opened {
  border-style: solid;
  border-color: color-mix(in srgb, var(--status-completed) 45%, var(--border));
  background: color-mix(in srgb, var(--status-completed) 7%, transparent);
}

.opening-text {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-sm);
  min-width: 0;
  flex: 1 1 280px;
}

.opening-hint {
  color: var(--text-muted);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.opening-date {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 10px 6px;
  font-family: var(--font);
  font-size: var(--text-sm);
  font-weight: 700;
}

/* ------------------------------------------------------------ idea & requirements */

/* ------------------------------------------------------------ tabs: tasks / report */
.view-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--border);
}

.view-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: var(--touch-target);
  padding: 8px 14px;
  margin-bottom: -1px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  border-radius: var(--radius-control) var(--radius-control) 0 0;
}

.view-tab:hover {
  color: var(--text);
  background: color-mix(in srgb, var(--secondary-color) 6%, transparent);
}

.view-tab:focus-visible {
  outline: 2px solid var(--secondary-color);
  outline-offset: -2px;
}

.view-tab.active {
  color: var(--text);
  border-bottom-color: var(--secondary-color);
}

.tab-icon {
  flex: none;
  width: 20px;
  height: 20px;
}

.tab-state {
  white-space: nowrap;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: 700;
  background: color-mix(in srgb, var(--status-completed) 14%, transparent);
  color: var(--status-completed);
}

.view-tab.locked .tab-state {
  background: color-mix(in srgb, var(--text-muted) 14%, transparent);
  color: var(--text-muted);
}

.idea-block {
  padding: 4px 0 4px 18px;
  border-left: 3px solid var(--rank-color);
}

@media (prefers-color-scheme: dark) {
  .idea-block {
    border-left-color: color-mix(in srgb, var(--rank-color) 65%, white);
  }
}

.idea-title {
  margin: 0 0 6px;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--text-muted);
}

.idea {
  max-width: 70ch;
  margin: 0;
  font-size: 17px;
  line-height: 1.65;
}

.disclosure {
  border-radius: var(--radius-card);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  padding: 0 var(--space-md);
}

.disclosure[open] {
  padding-bottom: var(--space-md);
}

.disclosure > summary {
  font-weight: 700;
  min-height: 52px;
}

.general-requirements {
  max-width: 75ch;
}

.general-requirements h3 {
  font-size: var(--text-md);
  margin: var(--space-xs) 0 6px;
}

.general-requirements ul {
  padding-left: 22px;
  margin: 0 0 var(--space-sm);
  line-height: 1.55;
}

.general-requirements li {
  margin-bottom: 4px;
}

.requirements-collapsed {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 10px;
  cursor: default;
}

.requirement-item {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  padding: 10px 12px 12px;
  border-radius: 10px;
  gap: 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  scroll-margin-top: 80px;
  font-size: var(--text-sm);
  line-height: 1.5;
}

.requirement-item p {
  margin: 0;
}

.requirement-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  align-self: stretch;
}

.requirement-item-status {
  margin-left: auto;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: var(--accent-error);
  background: color-mix(in srgb, var(--accent-error) 10%, transparent);
}

.requirement-item.covered .requirement-item-status {
  color: var(--status-completed);
  background: color-mix(in srgb, var(--status-completed) 12%, transparent);
}

summary {
  cursor: pointer;
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: 10px;
  list-style: none;
}

summary::-webkit-details-marker {
  display: none;
}

summary::before {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  transform: rotate(-45deg);
  transition: transform 0.15s ease;
  opacity: 0.7;
}

details[open] > summary::before {
  transform: rotate(45deg);
}

/* ------------------------------------------------------------ the trail of tasks */
.rank-content {
  --trail-x: 22px;
  position: relative;
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding: var(--space-lg) var(--space-md) calc(var(--space-lg) + 72px) calc(var(--space-md) + 56px);
  font-family: var(--font);
}

.trail-end {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 44px;
}

.trail-star {
  position: absolute;
  left: calc(-56px + var(--trail-x) - 18px);
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--surface);
  color: var(--star);
}

.trail-star svg {
  width: 30px;
  height: 30px;
}

.add-task-button {
  min-height: 44px;
  padding-left: 18px;
  padding-right: 20px;
}

.add-task-icon {
  width: 18px;
  height: 18px;
}

/* ------------------------------------------------------------ preview */
.preview {
  font-family: var(--font);
  padding-bottom: 80px;
}

.preview-toolbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-sm) var(--space-md);
  padding: var(--space-sm) var(--space-md);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}

.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border-radius: 10px;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
}

.segmented button {
  min-height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.segmented button.active {
  background: var(--surface-raised);
  color: var(--text);
  font-weight: 700;
  box-shadow: 0 1px 3px var(--shadow-medium);
}

.checkbox {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  min-height: 36px;
  cursor: pointer;
}

.checkbox input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent-fill);
}

.toolbar-actions {
  display: flex;
  gap: var(--space-xs);
}

.print-preview-scroll {
  overflow-x: auto;
  max-width: 100%;
}

.comments-option {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.segmented.small button {
  min-height: 30px;
  padding: 0 10px;
  font-size: var(--text-xs);
}

/* ------------------------------------------------------------ preview toggle */
.icon-button {
  position: fixed;
  right: calc(20px + var(--safe-right));
  bottom: calc(20px + var(--safe-bottom));
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 20px 0 16px;
  cursor: pointer;
  border: none;
  border-radius: 26px;
  background-color: var(--text);
  color: var(--surface-raised);
  font-family: var(--font);
  font-size: var(--text-sm);
  font-weight: 700;
  box-shadow: var(--shadow-float);
  transition: transform 0.1s ease, filter 0.15s ease;
}

@media (hover: hover) {
  .icon-button:hover {
    filter: brightness(1.15);
  }
}

.icon-button:active {
  transform: translateY(1px);
}

.icon-button :deep(.eye-icon) {
  display: inline-flex;
  width: 22px;
  height: 22px;
}

.icon-button :deep(svg) {
  width: 100%;
  height: 100%;
}

.loading-dots::after {
 content: '.';
 animation: dots 1.5s steps(4, end) infinite;
}

@keyframes dots {
  0%, 20% { content: '.'; }
  40% { content: '..'; }
  60% { content: '...'; }
  80%, 100% { content: ''; }
}

/* ------------------------------------------------------------ tablets */
@media (max-width: 959px) {
  .rank {
    padding: var(--space-md) var(--space-md) 0;
  }
  .rank-details {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rank-details > .field:first-child {
    grid-column: 1 / -1;
    max-width: calc(50% - var(--space-md) / 2);
  }
}

/* ------------------------------------------------------------ phones */
@media (max-width: 599px) {
  .view-tab {
    flex: 1 1 0;
    justify-content: center;
    gap: 6px;
    padding: 8px 6px;
  }
  .rank {
    padding: var(--space-sm) var(--space-sm) 0;
    gap: var(--space-sm);
  }
  .rank-header {
    gap: var(--space-sm);
  }
  .rank-heading {
    gap: 12px;
  }
  .rank-badge {
    width: 52px;
    height: 52px;
    border-radius: 14px;
  }
  .rank-badge img {
    width: 38px;
    height: 38px;
  }
  .rank-details {
    grid-template-columns: 1fr;
    gap: var(--space-sm);
  }
  .rank-details > .field:first-child {
    max-width: none;
  }
  .add-button {
    width: var(--touch-target);
    height: var(--touch-target);
    padding: 10px;
  }
  .stats {
    flex-direction: column;
    gap: 2px;
  }
  .stat {
    justify-content: space-between;
  }
  .idea-block {
    padding-left: 14px;
  }
  .idea {
    font-size: var(--text-md);
  }
  .disclosure {
    padding: 0 var(--space-sm);
  }
  .disclosure[open] {
    padding-bottom: var(--space-sm);
  }
  .rank-content {
    --trail-x: 14px;
    gap: var(--space-sm);
    padding: var(--space-md) var(--space-sm) calc(var(--space-lg) + 80px) calc(var(--space-sm) + 34px);
  }
  .trail-star {
    left: calc(-34px + var(--trail-x) - 15px);
    width: 30px;
    height: 30px;
  }
  .trail-star svg {
    width: 26px;
    height: 26px;
  }
  .icon-button {
    /* above the bottom navigation */
    bottom: calc(var(--bottom-nav-height) + var(--safe-bottom) + 16px);
    right: calc(16px + var(--safe-right));
    width: 52px;
    padding: 0;
    justify-content: center;
  }
  .fab-label {
    display: none;
  }
  .preview-toolbar {
    justify-content: flex-start;
    padding: var(--space-xs) var(--space-sm);
  }
  .toolbar-actions,
  .toolbar-actions :deep(.button) {
    width: 100%;
  }
  summary {
    min-height: var(--touch-target);
  }
  .requirements-collapsed {
    grid-template-columns: 1fr;
  }
}

@media print {
  .rank, .rank-content, .preview-toolbar, .icon-button {
    display: none !important;
  }
}
</style>

<style>
.idea-part-highlight {
  background: linear-gradient(transparent 58%, color-mix(in srgb, var(--star) 32%, transparent) 58%);
  text-decoration: underline;
  text-decoration-color: var(--secondary-color);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}
</style>
