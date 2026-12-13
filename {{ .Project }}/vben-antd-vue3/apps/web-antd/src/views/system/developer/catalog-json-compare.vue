<script setup lang="ts">
import type {
  JsonComparisonBlock,
  JsonComparisonResult,
} from './catalog-json-comparison';
import type { Catalog, Change } from './catalog-model';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/icons';
import { copyText } from '@vben/utils';

import { Button, message, Tooltip } from 'ant-design-vue';

import { vSkeleton } from '#/directives/skeleton';
import { $t } from '#/locales';

import { compareJsonAsync, isAbortError } from './catalog-json-comparison';
import { catalogPathLabel } from './catalog-path-label';

const props = withDefaults(
  defineProps<{
    active?: boolean;
    changes: Change[];
    filterActive: boolean;
    loading?: boolean;
    local: Catalog;
    online: Catalog | null;
    revision?: number;
  }>(),
  {
    active: true,
    loading: false,
    revision: 0,
  },
);

const ESTIMATED_ROW_HEIGHT = 22;
const VIRTUAL_THRESHOLD = 200;
const OVERSCAN_ROWS = 30;
const skeletonRows = [
  { indent: 0, left: 8, right: 8 },
  { indent: 1, left: 46, right: 46 },
  { indent: 1, left: 36, right: 36 },
  { indent: 2, left: 56, right: 56 },
  { indent: 2, left: 48, right: 48 },
  { indent: 1, left: 10, right: 10 },
  { indent: 1, left: 34, right: 34 },
  { indent: 2, left: 52, right: 52 },
  { indent: 2, left: 62, right: 58 },
  { indent: 2, left: 58, right: 58 },
  { indent: 2, left: 44, right: 44 },
  { indent: 2, left: 42, right: 42 },
  { indent: 2, left: 46, right: 46 },
  { indent: 2, left: 54, right: 54 },
  { indent: 2, left: 48, right: 48 },
  { indent: 2, left: 60, right: 60 },
  { indent: 2, left: 52, right: 52 },
  { indent: 1, left: 10, right: 10 },
];

const t = (key: string) => $t(`developer.${key}`);
const viewport = ref<HTMLElement>();
const columnsHeader = ref<HTMLElement>();
const activeBlockId = ref<null | number>(null);
const comparison = shallowRef<JsonComparisonResult | null>(null);
const computing = ref(false);
const stale = ref(true);
const scrollTop = ref(0);
const viewportHeight = ref(600);
const heightVersion = ref(0);
const measuredHeights = new Map<number, number>();
let controller: AbortController | null = null;
let runId = 0;
let resizeObserver: ResizeObserver | undefined;

const isLoading = computed(
  () =>
    props.loading || !props.online || computing.value || !comparison.value,
);
const blocks = computed(() => comparison.value?.blocks ?? []);
const totalRows = computed(() => comparison.value?.rows.length ?? 0);
const isVirtualized = computed(() => totalRows.value > VIRTUAL_THRESHOLD);

const matches = (block: JsonComparisonBlock, change: Change) =>
  block.paths.some((path) =>
    change.path.every((part, index) => path[index] === part),
  );
const navigation = computed(() =>
  props.filterActive
    ? blocks.value.filter((block) =>
        props.changes.some((change) => matches(block, change)),
      )
    : blocks.value,
);
const position = computed(() =>
  navigation.value.findIndex((block) => block.id === activeBlockId.value),
);
const activePath = computed(() => {
  const block = navigation.value[position.value];
  if (!block) return [];
  const change = props.changes.find((change) => matches(block, change));
  return change?.path ?? block.paths[0] ?? [];
});

function rowHeight(index: number) {
  return measuredHeights.get(index) ?? ESTIMATED_ROW_HEIGHT;
}

function offsetOf(index: number) {
  let offset = index * ESTIMATED_ROW_HEIGHT;
  for (const [rowIndex, height] of measuredHeights) {
    if (rowIndex < index) offset += height - ESTIMATED_ROW_HEIGHT;
  }
  return offset;
}

const windowRange = computed(() => {
  const count = totalRows.value;
  if (count === 0) return { start: 0, end: 0, top: 0, bottom: 0 };
  if (!isVirtualized.value) return { start: 0, end: count, top: 0, bottom: 0 };
  // Depend on measured row heights so wrapped lines keep offsets accurate.
  void heightVersion.value;
  const currentScroll = Math.max(0, scrollTop.value);
  let start = Math.min(
    count - 1,
    Math.floor(currentScroll / ESTIMATED_ROW_HEIGHT),
  );
  while (start > 0 && offsetOf(start) > currentScroll) start -= 1;
  const visibleStart = Math.max(0, start - OVERSCAN_ROWS);
  const top = offsetOf(visibleStart);
  const bottomLimit = currentScroll + viewportHeight.value;
  let end = start;
  let cursor = offsetOf(start);
  while (end < count && cursor < bottomLimit) {
    cursor += rowHeight(end);
    end += 1;
  }
  const visibleEnd = Math.min(count, end + OVERSCAN_ROWS);
  const totalHeight = offsetOf(count);
  const renderedEndOffset = offsetOf(visibleEnd);
  return {
    start: visibleStart,
    end: visibleEnd,
    top,
    bottom: Math.max(0, totalHeight - renderedEndOffset),
  };
});

const visibleRows = computed(() => {
  const result = comparison.value;
  if (!result) return [];
  const { start, end } = windowRange.value;
  const slice = [];
  for (let index = start; index < end; index++) {
    const row = result.rows[index];
    if (row) slice.push({ index, row });
  }
  return slice;
});

function measureRenderedRows() {
  if (!isVirtualized.value || !viewport.value || isLoading.value) return;
  let changed = false;
  const elements = viewport.value.querySelectorAll<HTMLElement>(
    '.catalog-ide-row[data-row-index]',
  );
  for (const element of elements) {
    const rowIndex = Number(element.dataset.rowIndex);
    if (Number.isNaN(rowIndex)) continue;
    const height = element.offsetHeight;
    if (height <= 0) continue;
    const previous = measuredHeights.get(rowIndex);
    if (height === ESTIMATED_ROW_HEIGHT) {
      if (previous !== undefined) {
        measuredHeights.delete(rowIndex);
        changed = true;
      }
    } else if (previous !== height) {
      measuredHeights.set(rowIndex, height);
      changed = true;
    }
  }
  if (changed) heightVersion.value += 1;
}

function handleViewportScroll(event: Event) {
  const target = event.target as HTMLElement;
  scrollTop.value = target.scrollTop;
}

function updateViewportHeight() {
  const height = viewport.value?.clientHeight ?? 0;
  if (height > 0) viewportHeight.value = height;
}

function createAbortError() {
  const error = new Error('JSON comparison aborted');
  error.name = 'AbortError';
  return error;
}

function waitForNextPaint(signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise<void>((resolve, reject) => {
    let rafId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => {
      if (rafId !== undefined && typeof cancelAnimationFrame === 'function')
        cancelAnimationFrame(rafId);
      if (timerId !== undefined) clearTimeout(timerId);
      reject(createAbortError());
    };
    const finish = () => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (
      typeof requestAnimationFrame === 'function' &&
      (typeof document === 'undefined' ||
        document.visibilityState !== 'hidden')
    ) {
      rafId = requestAnimationFrame(() => {
        rafId = undefined;
        timerId = setTimeout(finish, 0);
      });
    } else {
      timerId = setTimeout(finish, 0);
    }
  });
}

function syncActiveBlock() {
  const list = navigation.value;
  if (!list.some((block) => block.id === activeBlockId.value))
    activeBlockId.value = list[0]?.id ?? null;
}

async function scrollToActive() {
  if (isLoading.value || activeBlockId.value === null || !viewport.value)
    return;
  const block = blocks.value[activeBlockId.value];
  if (isVirtualized.value && block) {
    const headerHeight = columnsHeader.value?.offsetHeight ?? 48;
    const estimatedTop = Math.max(
      0,
      headerHeight + offsetOf(block.start) - viewport.value.clientHeight / 4,
    );
    viewport.value.scrollTop = estimatedTop;
    scrollTop.value = estimatedTop;
    await nextTick();
  }
  const target = viewport.value?.querySelector<HTMLElement>(
    `[data-block-start="${activeBlockId.value}"]`,
  );
  if (target && viewport.value) {
    const top = Math.max(0, target.offsetTop - viewport.value.clientHeight / 4);
    viewport.value.scrollTo({
      top,
      behavior: 'auto',
    });
    scrollTop.value = top;
  }
}

function cancelComparison() {
  controller?.abort();
  controller = null;
}

async function runComparison() {
  cancelComparison();
  const currentRun = ++runId;
  if (props.loading || !props.online || !props.active) {
    computing.value = false;
    stale.value = true;
    return;
  }
  const nextController = new AbortController();
  controller = nextController;
  computing.value = true;
  stale.value = false;
  try {
    await waitForNextPaint(nextController.signal);
    if (nextController.signal.aborted || currentRun !== runId) return;
    const result = await compareJsonAsync(props.local, props.online, {
      signal: nextController.signal,
    });
    if (nextController.signal.aborted || currentRun !== runId) return;
    measuredHeights.clear();
    heightVersion.value += 1;
    comparison.value = result;
    syncActiveBlock();
    await nextTick();
    if (nextController.signal.aborted || currentRun !== runId) return;
    computing.value = false;
    await nextTick();
    if (nextController.signal.aborted || currentRun !== runId) return;
    updateViewportHeight();
    await scrollToActive();
  } catch (error) {
    if (
      isAbortError(error) ||
      nextController.signal.aborted ||
      currentRun !== runId
    )
      return;
    computing.value = false;
    throw error;
  } finally {
    if (controller === nextController) controller = null;
  }
}

watch(
  [
    () => props.local,
    () => props.online,
    () => props.revision,
    () => props.loading,
  ],
  () => {
    void runComparison();
  },
  { immediate: true },
);

watch(
  () => props.active,
  (isActive) => {
    if (!isActive) {
      if (computing.value) stale.value = true;
      cancelComparison();
      computing.value = false;
      return;
    }
    if ((stale.value || !comparison.value) && !props.loading && props.online)
      void runComparison();
    else {
      void nextTick().then(() => {
        updateViewportHeight();
        return scrollToActive();
      });
    }
  },
);

watch(navigation, async () => {
  if (isLoading.value) return;
  syncActiveBlock();
  await nextTick();
  await scrollToActive();
});

onMounted(() => {
  updateViewportHeight();
  if (viewport.value && typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(updateViewportHeight);
    resizeObserver.observe(viewport.value);
  }
});

onUpdated(measureRenderedRows);

onBeforeUnmount(() => {
  cancelComparison();
  resizeObserver?.disconnect();
});

async function navigate(direction: -1 | 1) {
  if (isLoading.value) return;
  const target = navigation.value[position.value + direction];
  if (!target) return;
  activeBlockId.value = target.id;
  await nextTick();
  await scrollToActive();
}
function keyboardNavigate(event: KeyboardEvent) {
  if (isLoading.value || event.key !== 'F7') return;
  event.preventDefault();
  void navigate(event.shiftKey ? -1 : 1);
}
async function copyJson(value: string) {
  if (isLoading.value) return;
  try {
    await copyText(value);
    message.success(t('jsonCopied'));
  } catch {
    message.error($t('verification.copyFailed'));
  }
}
</script>

<template>
  <section
    class="catalog-ide-compare"
    data-testid="catalog-json-comparison"
    :aria-label="t('jsonDiff')"
    :aria-busy="isLoading ? 'true' : undefined"
  >
    <div class="catalog-ide-toolbar">
      <div class="catalog-ide-navigation">
        <Tooltip placement="bottom" :title="t('previousChange')">
          <Button
            type="text"
            size="small"
            :aria-label="t('previousChange')"
            :disabled="isLoading || position <= 0"
            @click="navigate(-1)"
          >
            <template #icon><IconifyIcon icon="lucide:arrow-up" /></template>
          </Button>
        </Tooltip>
        <Tooltip placement="bottom" :title="t('nextChange')">
          <Button
            type="text"
            size="small"
            :aria-label="t('nextChange')"
            :disabled="
              isLoading || position < 0 || position >= navigation.length - 1
            "
            @click="navigate(1)"
          >
            <template #icon><IconifyIcon icon="lucide:arrow-down" /></template>
          </Button>
        </Tooltip>
        <span
          v-skeleton="isLoading"
          class="catalog-ide-position"
          role="status"
          aria-live="polite"
        >
          {{ t('changePosition') }} {{ position + 1 }} / {{ navigation.length }}
        </span>
      </div>
      <span
        v-if="isLoading"
        v-skeleton="true"
        class="catalog-ide-status-skeleton"
        aria-hidden="true"
      >
        {{ t('noDifferences') }}
      </span>
      <code
        v-else-if="position >= 0"
        class="catalog-ide-path"
        :title="activePath.join(' / ') || '$'"
        >{{ catalogPathLabel(activePath) }}</code
      >
      <span v-else class="catalog-muted">{{
        t(blocks.length ? 'noMatchingDifferences' : 'noDifferences')
      }}</span>
    </div>
    <div
      ref="viewport"
      class="catalog-ide-viewport"
      tabindex="0"
      :aria-label="t('jsonDiff')"
      @scroll="handleViewportScroll"
      @keydown="keyboardNavigate"
    >
      <div ref="columnsHeader" class="catalog-ide-columns">
        <header class="catalog-ide-column-heading">
          <strong>{{ t('localDraft') }}</strong>
          <div class="catalog-json-heading-actions">
            <span>{{ t('fullJson') }}</span>
            <Tooltip
              placement="bottom"
              :mouse-enter-delay="0.5"
              :title="t('copyJson')"
            >
              <Button
                type="text"
                size="small"
                class="catalog-json-copy"
                :disabled="isLoading || !comparison"
                :aria-label="t('copyLocalJson')"
                @click="copyJson(comparison?.localText ?? '')"
              >
                <template #icon><IconifyIcon icon="lucide:copy" /></template>
              </Button>
            </Tooltip>
          </div>
        </header>
        <div class="catalog-ide-gutter-heading" :aria-label="t('lineNumbers')">
          <span>{{ t('localLine') }}</span
          ><span>{{ t('onlineLine') }}</span>
        </div>
        <header class="catalog-ide-column-heading">
          <strong>{{ t('onlineLatest') }}</strong>
          <div class="catalog-json-heading-actions">
            <span>{{ t('fullJson') }}</span>
            <Tooltip
              placement="bottom"
              :mouse-enter-delay="0.5"
              :title="t('copyJson')"
            >
              <Button
                type="text"
                size="small"
                class="catalog-json-copy"
                :disabled="isLoading || !comparison"
                :aria-label="t('copyOnlineJson')"
                @click="copyJson(comparison?.onlineText ?? '')"
              >
                <template #icon><IconifyIcon icon="lucide:copy" /></template>
              </Button>
            </Tooltip>
          </div>
        </header>
      </div>
      <div
        v-if="isLoading"
        v-skeleton="{
          loading: true,
          targets: '.catalog-ide-skeleton-line,.catalog-ide-skeleton-number',
        }"
        class="catalog-ide-skeleton"
        data-testid="catalog-json-skeleton"
        aria-hidden="true"
      >
        <div
          v-for="(line, index) in skeletonRows"
          :key="index"
          class="catalog-ide-row"
        >
          <pre class="catalog-ide-code catalog-ide-code-local"><span
            class="catalog-ide-skeleton-line"
            :style="{
              marginInlineStart: `${line.indent * 16}px`,
              width: `${line.left}%`,
            }"
          >&nbsp;</span></pre>
          <div class="catalog-ide-gutter">
            <span><span class="catalog-ide-skeleton-number">&nbsp;</span></span>
            <span><span class="catalog-ide-skeleton-number">&nbsp;</span></span>
          </div>
          <pre class="catalog-ide-code catalog-ide-code-online"><span
            class="catalog-ide-skeleton-line"
            :style="{
              marginInlineStart: `${line.indent * 16}px`,
              width: `${line.right}%`,
            }"
          >&nbsp;</span></pre>
        </div>
      </div>
      <template v-else>
        <div
          v-if="windowRange.top > 0"
          class="catalog-ide-spacer"
          :style="{ height: `${windowRange.top}px` }"
          aria-hidden="true"
        ></div>
        <div
          v-for="{ row, index } in visibleRows"
          :key="index"
          class="catalog-ide-row"
          :class="{
            'catalog-ide-row-current':
              row.block !== null && row.block === activeBlockId,
            'catalog-ide-block-start':
              row.block !== null && blocks[row.block]?.start === index,
            'catalog-ide-block-end':
              row.block !== null && blocks[row.block]?.end === index,
          }"
          :data-row-index="index"
          :data-block-start="
            row.block !== null && blocks[row.block]?.start === index
              ? row.block
              : undefined
          "
          :data-diff-block="row.block ?? undefined"
        >
          <pre
            class="catalog-ide-code catalog-ide-code-local"
            :class="{
              'catalog-ide-line-local': row.block !== null && !!row.local,
              'catalog-ide-line-empty': !row.local,
            }"
            :data-local-line="row.local?.number"
          ><span v-for="(token, tokenIndex) in row.local?.tokens" :key="tokenIndex" :class="`catalog-ide-token-${token.kind}`">{{ token.text }}</span></pre>
          <div class="catalog-ide-gutter" aria-hidden="true">
            <span>{{ row.local?.number }}</span>
            <span>{{ row.online?.number }}</span>
          </div>
          <pre
            class="catalog-ide-code catalog-ide-code-online"
            :class="{
              'catalog-ide-line-online': row.block !== null && !!row.online,
              'catalog-ide-line-empty': !row.online,
            }"
            :data-online-line="row.online?.number"
          ><span v-for="(token, tokenIndex) in row.online?.tokens" :key="tokenIndex" :class="`catalog-ide-token-${token.kind}`">{{ token.text }}</span></pre>
        </div>
        <div
          v-if="windowRange.bottom > 0"
          class="catalog-ide-spacer"
          :style="{ height: `${windowRange.bottom}px` }"
          aria-hidden="true"
        ></div>
      </template>
    </div>
  </section>
</template>
