<script setup lang="ts">
import type { Catalog, Change, Conflict, Problem } from './catalog-model';

import { computed, ref, watch } from 'vue';

import { formatDateTime } from '@vben/utils';

import {
  Alert,
  Button,
  Empty,
  Input,
  Pagination,
  RadioButton,
  RadioGroup,
  Select,
  Tag,
} from 'ant-design-vue';

import { vSkeleton } from '#/directives/skeleton';
import { $t } from '#/locales';
import { scrollPaginationToTop } from '#/utils/scroll-to-top';

import { pendingGroupRenames } from '../components/action-group-model';
import { useCatalogEditor } from './catalog-editor-context';
import CatalogJsonCompare from './catalog-json-compare.vue';
import {
  assign,
  merge,
  messageCategories,
  stable,
  validate,
} from './catalog-model';
import { catalogPathLabel } from './catalog-path-label';
import { pendingResourceRenames } from './resource-renames';

const props = withDefaults(
  defineProps<{
    active?: boolean;
    base: Catalog;
    document: Catalog;
    online: Catalog | null;

    changes: Change[];
    conflicts: Conflict[];
    problems: Problem[];
    fetchedAt: number;
    disabled: boolean;
    loading: boolean;
  }>(),
  {
    active: true,
  },
);
const emit = defineEmits<{ refresh: []; rebase: [Catalog]; export: [] }>();
const { ui } = useCatalogEditor();
const t = (key: string) => $t(`developer.${key}`);
const comparingOnline = computed(() => props.loading || !props.online);
const jsonRevision = ref(0);
watch(
  [() => props.document, () => props.online, () => props.changes],
  () => {
    jsonRevision.value += 1;
  },
);
const groupRenames = computed(() =>
  props.online
    ? Object.entries(
        pendingGroupRenames(
          props.online,
          props.document,
          ui.value.groupRenames,
        ),
      )
    : [],
);
const resourceRenames = computed(() => {
  if (!props.online) return [];
  const renames = pendingResourceRenames(
    props.online,
    props.document,
    ui.value.resourceRenames,
    ui.value.featureRenames,
  );
  return [
    ...Object.entries(renames.resources).map(([from, to]) => ({
      kind: 'resources',
      from,
      to,
    })),
    ...Object.entries(renames.features).map(([from, to]) => ({
      kind: 'features',
      from,
      to,
    })),
  ];
});
const page = ref(1);
const pageSize = ref(20);
const cardRef = ref<HTMLElement>();
function changePage(nextPage: number, nextSize: number) {
  if (nextSize && nextSize !== pageSize.value) {
    pageSize.value = nextSize;
    page.value = 1;
  } else {
    page.value = nextPage;
  }
  scrollPaginationToTop(cardRef.value);
}
function updateDiffQuery(value: string) {
  ui.value.diffQuery = value;
  page.value = 1;
}
const error = ref('');
const errorPath = ref('');
const errorText = computed(() =>
  error.value
    ? [t(error.value), errorPath.value].filter(Boolean).join(' · ')
    : '',
);
function display(value: unknown) {
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}
function actionLabel(change: Change) {
  let messageKey = 'useOnline';
  if (change.kind === 'added') {
    messageKey = 'undoAdd';
  } else if (change.kind === 'deleted') {
    messageKey = 'restore';
  }
  return t(messageKey);
}
const filtered = computed(() =>
  props.changes.filter(
    (c) =>
      (!ui.value.diffKind || c.kind === ui.value.diffKind) &&
      (!ui.value.diffQuery ||
        (
          catalogPathLabel(c.path) +
          c.path.join(' / ') +
          stable(c.before) +
          stable(c.after)
        )
          .toLocaleLowerCase()
          .includes(ui.value.diffQuery.toLocaleLowerCase())),
  ),
);
const rows = computed(() =>
  filtered.value.slice(
    (page.value - 1) * pageSize.value,
    page.value * pageSize.value,
  ),
);
watch([filtered, pageSize], ([changes, currentSize]) => {
  page.value = Math.min(
    page.value,
    Math.max(1, Math.ceil(changes.length / currentSize)),
  );
});
const snapshot = computed(() => (props.online ? stable(props.online) : ''));
const choice = (c: Conflict) =>
  ui.value.resolutionSnapshot === snapshot.value
    ? ui.value.resolutions[JSON.stringify(c.path)]
    : undefined;
const unresolved = computed(
  () => props.conflicts.filter((c) => !choice(c)?.choice).length,
);
function choose(c: Conflict, mode: string) {
  if (ui.value.resolutionSnapshot !== snapshot.value) ui.value.resolutions = {};
  ui.value.resolutionSnapshot = snapshot.value;
  ui.value.resolutions[JSON.stringify(c.path)] = {
    choice: mode,
    custom:
      typeof c.after === 'string'
        ? c.after
        : JSON.stringify(c.after ?? null, null, 2),
  };
}
function applyMerge() {
  if (!props.online) return;
  const next = merge(props.base, props.document, props.online).document;
  for (const c of props.conflicts) {
    const resolved = choice(c);
    if (!resolved) return;
    let value = resolved.choice === 'online' ? c.before : c.after;
    if (resolved.choice === 'custom') {
      try {
        value =
          typeof c.after === 'string' || typeof c.before === 'string'
            ? resolved.custom
            : JSON.parse(resolved.custom);
      } catch {
        error.value = 'invalidJson';
        return;
      }
    }
    assign(next, c.path, value);
  }
  const problems = validate(next).filter((p) => !p.warning);
  if (problems.length > 0) {
    error.value = 'validationFailed';
    errorPath.value = problems[0]?.path.join(' / ') ?? '';
    return;
  }
  emit('rebase', next);
  ui.value.resolutions = {};
  error.value = '';
  errorPath.value = '';
}
function locate(problem: Problem) {
  const path = problem.path;
  if (path[0] === 'locales' || path[0] === 'default_locale') {
    ui.value.tab = 'languages';
  } else if (path[0] === 'scopes') {
    ui.value.tab = 'scopes';
  } else if (
    path[0] === 'group_order' ||
    (path[0] === 'messages' && path[2] === 'frontend' && path[3] === 'groups')
  ) {
    ui.value.tab = 'groups';
  } else if (path[0] === 'messages') {
    ui.value.tab = 'messages';
    const categoryIndex = messageCategories.includes(path[1] ?? '') ? 1 : 2;
    ui.value.category =
      path[categoryIndex] === 'backend' ? 'backend' : 'frontend';
    ui.value.messageQuery = path.slice(categoryIndex + 1).join('.');
    ui.value.messagePage = 1;
  } else if (path[1] === 'resources') {
    ui.value.tab = 'resources';
    ui.value.resource = path[2] ?? '';
    ui.value.scope = ui.value.resource.split(':')[0] ?? 'admin';
  } else {
    ui.value.tab = 'resources';
  }
}
</script>
<template>
  <div class="catalog-card">
    <div class="catalog-row">
      <div>
        <h3>{{ t('versionCompare') }}</h3>
        <p class="catalog-muted">{{ t('compareHint') }}</p>
      </div>
      <Button
        data-permission-key="admin:btn:system:developer:refresh"
        :loading="loading"
        @click="emit('refresh')"
      >
        {{ t('fetchOnline') }}
      </Button>
    </div>
    <div class="catalog-snapshots">
      <span>{{ t('localDraft') }}</span>
      <span v-skeleton="comparingOnline">
        {{ t('onlineLatest') }} ·
        {{ fetchedAt ? formatDateTime(fetchedAt) : '0000-00-00 00:00:00' }}
      </span>
    </div>
    <Alert type="info" show-icon :message="t('refreshKeepsDraft')" />
  </div>
  <div
    v-if="!comparingOnline && conflicts.length"
    class="catalog-card"
    data-testid="catalog-conflicts"
  >
    <Alert
      type="warning"
      show-icon
      :message="`${t('conflictHint')} · ${conflicts.length}`"
    />
    <div class="catalog-row">
      <h3>{{ t('resolveConflicts') }}</h3>
      <Tag :color="unresolved ? 'red' : 'green'">
        {{ t('unresolved') }} {{ unresolved }}
      </Tag>
    </div>
    <article
      v-for="c in conflicts"
      :key="JSON.stringify(c.path)"
      class="catalog-conflict"
    >
      <strong class="catalog-path" :title="c.path.join(' / ')">{{
        catalogPathLabel(c.path)
      }}</strong>
      <div class="catalog-three">
        <div>
          <label>{{ t('localDraft') }}</label>
          <pre class="catalog-new">{{ display(c.after) }}</pre>
        </div>
        <div>
          <label>{{ t('editBase') }}</label>
          <pre>{{ display(c.base) }}</pre>
        </div>
        <div>
          <label>{{ t('onlineLatest') }}</label>
          <pre class="catalog-old">{{ display(c.before) }}</pre>
        </div>
      </div>
      <RadioGroup
        :value="choice(c)?.choice"
        :disabled="disabled"
        @change="(event) => choose(c, event.target.value)"
      >
        <RadioButton value="local">{{ t('keepLocal') }}</RadioButton
        ><RadioButton value="online">{{ t('useOnline') }}</RadioButton
        ><RadioButton value="custom">{{ t('manualEdit') }}</RadioButton>
      </RadioGroup>
      <Input.TextArea
        v-if="choice(c)?.choice === 'custom'"
        v-model:value="ui.resolutions[JSON.stringify(c.path)]!.custom"
        :disabled="disabled"
        :aria-label="t('mergeResult')"
        :auto-size="{ minRows: 2, maxRows: 8 }"
      />
    </article>
    <p v-if="error" role="alert" class="catalog-error">{{ errorText }}</p>
    <div class="catalog-row">
      <span>{{ t('mergeHint') }}</span
      ><Button
        type="primary"
        :disabled="disabled || unresolved > 0"
        @click="applyMerge"
      >
        {{ t('applyMerge') }}
      </Button>
    </div>
  </div>
  <div ref="cardRef" class="catalog-card catalog-comparison">
    <Alert
      v-if="!comparingOnline && resourceRenames.length"
      class="catalog-group-renames"
      type="info"
      show-icon
      :message="t('resourceIdentifierChanges')"
    >
      <template #description>
        <p>{{ t('resourceIdentifierChangesHint') }}</p>
        <ul>
          <li
            v-for="change in resourceRenames"
            :key="change.kind + change.from"
          >
            <span>{{ t(change.kind) }}</span
            ><code>{{ change.from }}</code
            ><span>→</span><code>{{ change.to }}</code>
          </li>
        </ul>
      </template>
    </Alert>
    <Alert
      v-if="!comparingOnline && groupRenames.length"
      class="catalog-group-renames"
      type="info"
      show-icon
      :message="t('groupIdentifierChanges')"
    >
      <template #description>
        <p>{{ t('groupIdentifierChangesHint') }}</p>
        <ul>
          <li v-for="[from, to] in groupRenames" :key="from">
            <code>{{ from }}</code
            ><span>→</span><code>{{ to }}</code>
          </li>
        </ul>
      </template>
    </Alert>
    <div class="catalog-filter">
      <Input
        :value="ui.diffQuery"
        :aria-label="t('searchDiff')"
        :placeholder="t('searchDiff')"
        allow-clear
        @update:value="updateDiffQuery"
      />
      <Select
        v-model:value="ui.diffKind"
        :options="
          ['', 'added', 'changed', 'deleted'].map((value) => ({
            value,
            label: `${t(value || 'all')} ${
              value
                ? changes.filter((c) => c.kind === value).length
                : changes.length
            }`,
          }))
        "
        @change="page = 1"
      />
      <RadioGroup v-model:value="ui.jsonDiff">
        <RadioButton :value="false">{{ t('structuredDiff') }}</RadioButton
        ><RadioButton :value="true">
          {{ t('jsonDiff') }}
        </RadioButton>
      </RadioGroup>
    </div>
    <template v-if="ui.jsonDiff">
      <p class="catalog-muted catalog-json-hint">{{ t('jsonCompareHint') }}</p>
      <CatalogJsonCompare
        :local="document"
        :online="online"
        :changes="filtered"
        :revision="jsonRevision"
        :filter-active="!!ui.diffQuery || !!ui.diffKind"
        :loading="loading"
        :active="active"
      />
    </template>
    <template v-else>
      <div class="catalog-diff-head">
        <span>{{ t('field') }}</span>
        <span>{{ t('localDraft') }}</span>
        <span>{{ t('onlineLatest') }}</span>
        <span>{{ t('actions') }}</span>
      </div>
      <div
        v-if="comparingOnline"
        v-skeleton="{
          loading: true,
          targets:
            '.catalog-diff-skeleton-tag,.catalog-diff-skeleton-path,.catalog-diff-skeleton-code,.catalog-diff-skeleton-action',
        }"
        data-testid="catalog-diff-skeleton"
        aria-hidden="true"
      >
        <div v-for="index in 5" :key="index" class="catalog-diff-row">
          <div class="catalog-diff-skeleton-field">
            <span class="catalog-diff-skeleton-tag">&nbsp;</span>
            <span class="catalog-diff-skeleton-path">&nbsp;</span>
          </div>
          <pre class="catalog-diff-skeleton-code">&nbsp;</pre>
          <pre class="catalog-diff-skeleton-code">&nbsp;</pre>
          <span class="catalog-diff-skeleton-action">&nbsp;</span>
        </div>
      </div>
      <template v-else>
        <div
          v-for="c in rows"
          :key="JSON.stringify(c.path)"
          class="catalog-diff-row"
          data-testid="catalog-diff-row"
          :data-change-kind="c.kind"
        >
          <div>
            <Tag
              :color="
                c.kind === 'added'
                  ? 'green'
                  : c.kind === 'deleted'
                    ? 'red'
                    : 'blue'
              "
            >
              {{ t(c.kind) }} </Tag
            ><code class="catalog-path" :title="c.path.join(' / ')">{{
              catalogPathLabel(c.path)
            }}</code>
          </div>
          <pre class="catalog-new">{{ display(c.after) }}</pre>
          <pre class="catalog-old">{{ display(c.before) }}</pre>
          <Button
            type="link"
            :disabled="disabled || !!ui.buffer"
            @click="assign(document, c.path, c.before)"
          >
            {{ actionLabel(c) }}
          </Button>
        </div>
        <Empty
          v-if="!filtered.length"
          :description="
            t(changes.length ? 'noMatchingDifferences' : 'noDifferences')
          "
        />
        <Pagination
          v-if="filtered.length"
          :current="page"
          :total="filtered.length"
          :page-size="pageSize"
          show-size-changer
          :show-total="(count: number) => $t('system.table.total', { count })"
          @change="changePage"
        />
      </template>
    </template>
  </div>
  <div class="catalog-card">
    <div class="catalog-row">
      <h3>{{ t('validation') }}</h3>
      <Tag
        v-skeleton="comparingOnline"
        :color="problems.some((p) => !p.warning) ? 'red' : 'green'"
      >
        {{ t('errors') }} {{ problems.filter((p) => !p.warning).length }} ·
        {{ t('warnings') }} {{ problems.filter((p) => p.warning).length }}
      </Tag>
    </div>
    <p class="catalog-muted">{{ t('validationHint') }}</p>
    <div
      v-if="comparingOnline"
      v-skeleton="{
        loading: true,
        targets: '.catalog-validation-skeleton-text,.catalog-diff-skeleton-action',
      }"
      aria-hidden="true"
    >
      <div v-for="index in 2" :key="index" class="catalog-row catalog-feature">
        <span class="catalog-validation-skeleton-text">&nbsp;</span>
        <span class="catalog-diff-skeleton-action">&nbsp;</span>
      </div>
    </div>
    <template v-else>
      <div
        v-for="(problem, i) in problems.slice(0, 30)"
        :key="i"
        class="catalog-row catalog-feature"
      >
        <span :class="problem.warning ? 'catalog-warning' : 'catalog-error'"
          >{{ t(problem.code) }} ·
          <code>{{ problem.path.join(' / ') }}</code></span
        ><Button type="link" @click="locate(problem)">{{ t('locate') }}</Button>
      </div>
      <p v-if="!problems.length" class="catalog-success">{{ t('valid') }}</p>
      <p v-if="problems.length > 30" class="catalog-muted">
        {{ t('moreProblems') }} {{ problems.length - 30 }}
      </p>
    </template>
  </div>
</template>
