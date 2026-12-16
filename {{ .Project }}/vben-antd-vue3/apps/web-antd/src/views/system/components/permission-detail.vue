<script setup lang="ts">
import type { AssignmentAction } from './permission-selection';
import type { ResolvedPermissionSource } from './permission-sources';

import type { LoadFailure } from '#/api/request-error';
import type {
  ActionResourceBinding,
  PermissionCatalog,
  UserPermissionSource,
} from '#/api/system';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { Alert, Empty, Segmented, Spin } from 'ant-design-vue';

import { loadFailure } from '#/api/request-error';
import { getPermissionCatalog, listActions } from '#/api/system';
import LoadWarning from '#/components/load-warning.vue';
import { $t } from '#/locales';

import PermissionResourceEditor from './permission-resource-editor.vue';
import { permissionResult } from './permission-result';
import { actionSelection, normalizeSelection } from './permission-selection';
import { expandEffectiveSelection } from './permission-sources';
import { menuResourceKeys, resolveResourceBindings } from './resource-catalog';

const props = withDefaults(
  defineProps<{
    actions?: AssignmentAction[];
    codes?: string[];
    sources?: UserPermissionSource[];
    focusField?: 'button' | 'menu';
  }>(),
  {
    sources: undefined,
    focusField: undefined,
    actions: () => [],
    codes: () => [],
  },
);
const root = ref<HTMLElement>();
const highlightedField = ref<'button' | 'menu'>();
const catalog = ref<PermissionCatalog>();
const selections = ref<ActionResourceBinding[]>([]);
const scope = ref('admin');
const loading = ref(false);
const failed = ref<LoadFailure>(false);
const unresolvedCodes = ref<string[]>([]);
const resolvedSources = ref<ResolvedPermissionSource[]>([]);
const sourceFilter = ref<'all' | UserPermissionSource['kind']>('all');
const sourceOptions = computed(() =>
  ['direct', 'role', 'group', 'all'].map((value) => ({
    value,
    label: $t(`permission-display.source.${value}`),
  })),
);
const visibleSources = computed(() =>
  resolvedSources.value.filter(
    (source) =>
      sourceFilter.value === 'all' || source.kind === sourceFilter.value,
  ),
);
const visibleCodes = computed(() =>
  props.sources
    ? new Set(
        (props.sources ?? [])
          .filter(
            (source) =>
              sourceFilter.value === 'all' ||
              source.kind === sourceFilter.value,
          )
          .flatMap((source) => [
            ...source.action_codes,
            ...source.actions.map((action) => action.code),
          ]),
      )
    : new Set(assignedCodes.value),
);
const unresolved = computed(
  () =>
    unresolvedCodes.value.filter((code) => visibleCodes.value.has(code)).length,
);
const visibleSelections = computed(() =>
  props.sources && catalog.value
    ? normalizeSelection(
        catalog.value.resource_catalog,
        visibleSources.value.flatMap((source) => source.bindings),
      )
    : selections.value,
);
const sourceNames = computed(() =>
  sourceFilter.value === 'role' || sourceFilter.value === 'group'
    ? (props.sources ?? [])
        .filter((source) => source.kind === sourceFilter.value)
        .map((source) => source.name)
        .join('、')
    : '',
);
let request = 0;
const config = computed(() =>
  catalog.value
    ? resolveResourceBindings(
        catalog.value.resource_catalog,
        scope.value,
        visibleSelections.value.filter((item) =>
          item.resource_key.startsWith(`${scope.value}:`),
        ),
      )
    : undefined,
);
const assignedActions = computed(() =>
  props.sources
    ? props.sources.flatMap((source) => source.actions)
    : props.actions,
);
const assignedCodes = computed(() => [
  ...new Set([
    ...(props.sources
      ? props.sources.flatMap((source) => source.action_codes)
      : props.codes),
    ...assignedActions.value.map((item) => item.code),
  ]),
]);
const hasAssignments = computed(() => assignedCodes.value.length > 0);
async function load() {
  const current = ++request;
  catalog.value = undefined;
  selections.value = [];
  unresolvedCodes.value = [];
  resolvedSources.value = [];
  failed.value = false;
  if (!hasAssignments.value && !props.sources) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const document = await getPermissionCatalog(
      'scopes,enabled_scopes,operations,resource_catalog',
    );
    if (current !== request) return;
    const definitions = new Map(
      assignedActions.value
        .filter((item) => item.config)
        .map((item) => [item.code, item]),
    );
    const codes = assignedCodes.value;
    const missing = codes.filter((code) => !definitions.has(code));
    for (let offset = 0; offset < missing.length; offset += 100) {
      const chunk = missing.slice(offset, offset + 100);
      let page = 1;
      while (true) {
        const result = await listActions({
          code: `${chunk.join(',')},`,
          f: 'code,word,config',
          p: page,
          s: 100,
        });
        if (current !== request) return;
        for (const item of result.items) definitions.set(item.code, item);
        if (result.p * result.s >= result.t) break;
        page++;
      }
    }
    if (current !== request) return;
    const valid: ActionResourceBinding[] = [];
    const byCode = new Map<string, ActionResourceBinding[]>();
    const unknown: string[] = [];
    for (const code of codes) {
      const definition = definitions.get(code);
      try {
        if (!definition) throw new Error('Missing definition');
        const bindings = actionSelection(document.resource_catalog, definition);
        const effective = props.sources
          ? expandEffectiveSelection(document.resource_catalog, bindings)
          : bindings;
        byCode.set(code, effective);
        valid.push(...effective);
      } catch {
        unknown.push(code);
      }
    }
    selections.value = normalizeSelection(document.resource_catalog, valid);
    resolvedSources.value = (props.sources ?? []).map((source) => ({
      ...source,
      bindings: normalizeSelection(
        document.resource_catalog,
        [
          ...new Set([
            ...source.action_codes,
            ...source.actions.map((item) => item.code),
          ]),
        ].flatMap((code) => byCode.get(code) ?? []),
      ),
    }));
    unresolvedCodes.value = unknown;
    const enabledScopes = document.enabled_scopes?.length
      ? document.enabled_scopes
      : document.scopes;
    const enabledScopeSet = new Set(enabledScopes);
    scope.value =
      selections.value
        .map((item) => item.resource_key.split(':')[0] ?? '')
        .find((key) => enabledScopeSet.has(key)) ??
      enabledScopes[0] ??
      'admin';
    catalog.value = document;
  } catch (requestError) {
    if (current === request) failed.value = loadFailure(requestError);
  } finally {
    if (current === request) loading.value = false;
  }
}
watch(() => [props.actions, props.codes, props.sources], load, {
  immediate: true,
  deep: true,
});
watch(
  [() => props.focusField, loading, config, scope],
  async ([field], _previous, onCleanup) => {
    let cancelled = false;
    let targets: HTMLElement[] = [];
    const clearHighlight = () => {
      targets.forEach((target) => delete target.dataset.permissionHighlight);
      highlightedField.value = undefined;
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
      cancelled = true;
      clearTimeout(timer);
      clearHighlight();
    });
    highlightedField.value = undefined;
    if (!field || loading.value || failed.value || !config.value) return;
    await nextTick();
    if (cancelled) return;
    if (!catalog.value || !config.value) return;
    const result = permissionResult(props.actions[0]?.config ?? config.value);
    const owners = menuResourceKeys(catalog.value.resource_catalog);
    const uiMenus = [
      ...new Set(
        (props.actions[0]?.config?.ui?.length
          ? props.actions[0].config.ui
          : (config.value.ui ?? [])
        ).map((item) => item.menu_key),
      ),
    ];
    const keys = new Set(
      field === 'menu'
        ? uiMenus.map((menu) => owners.get(menu)).filter(Boolean)
        : result.features,
    );
    const attribute =
      field === 'menu'
        ? 'data-permission-resource-key'
        : 'data-permission-feature-key';
    // Highlight each matching item once, skipping directory aliases and unselected features.
    for (const target of root.value?.querySelectorAll<HTMLElement>(
      `[${attribute}]`,
    ) ?? []) {
      const key = target.getAttribute(attribute) ?? '';
      const item =
        field === 'button'
          ? target.closest<HTMLElement>('.ant-checkbox-wrapper')
          : target;
      if (!item || !keys.delete(key)) continue;
      targets.push(item);
    }
    const first = targets[0];
    const region = first?.closest<HTMLElement>('[data-permission-region]');
    const body = first?.closest<HTMLElement>('.drawer-body');
    if (!first || !region || !body) return;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const scroller = first.closest<HTMLElement>(
      '.resource-tree-area, .selected-resources',
    );
    if (scroller) {
      const scrollTarget =
        field === 'button'
          ? (first.closest<HTMLElement>('[data-resource-key]') ?? first)
          : first;
      scroller.scrollTo({
        top: Math.max(
          0,
          scroller.scrollTop +
            scrollTarget.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top -
            16,
        ),
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
    body.scrollTo({
      top: Math.max(
        0,
        body.scrollTop +
          region.getBoundingClientRect().top -
          body.getBoundingClientRect().top -
          24,
      ),
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
    targets.forEach((target) => (target.dataset.permissionHighlight = field));
    highlightedField.value = field;
    timer = setTimeout(clearHighlight, 2200);
  },
  { immediate: true, flush: 'post' },
);
onBeforeUnmount(() => {
  request++;
});
</script>
<template>
  <div
    ref="root"
    class="permission-detail"
    data-testid="permission-detail"
    :data-highlighted-field="highlightedField"
    :aria-busy="loading"
  >
    <div v-if="sources" class="permission-provenance">
      <Segmented
        v-model:value="sourceFilter"
        block
        :options="sourceOptions"
        :aria-label="$t('permission-display.sourceFilter')"
        data-testid="permission-source-filter"
      />
      <p v-if="sourceNames" class="source-names">{{ sourceNames }}</p>
    </div>
    <LoadWarning
      v-if="failed"
      :failure="failed"
      :retry-label="$t('system-cards.retry')"
      retry-size="small"
      @retry="load"
    />
    <Alert
      v-if="!failed && !loading && unresolved"
      class="unresolved"
      type="warning"
      show-icon
      :message="$t('permission-display.unresolved', { count: unresolved })"
    />
    <Empty
      v-if="!hasAssignments && !sources"
      :image="Empty.PRESENTED_IMAGE_SIMPLE"
      :description="$t('system-cards.noPermissions')"
    />
    <Spin v-else :spinning="loading" :tip="$t('action-editor.catalogLoading')">
      <PermissionResourceEditor
        v-if="catalog && config"
        :key="sourceFilter"
        :catalog="catalog"
        :scope="scope"
        :config="config"
        :effective-view="Boolean(sources)"
        read-only
        @update:scope="scope = $event"
      />
      <div v-else-if="loading" class="permission-loading"></div>
    </Spin>
  </div>
</template>
<style scoped>
.permission-detail {
  min-width: 0;
}

.permission-provenance {
  margin-bottom: 20px;
}

.permission-provenance :deep(.ant-segmented-item-label) {
  min-height: 38px;
  padding-inline: 20px;
  line-height: 38px;
}

.permission-provenance :deep(.ant-segmented-item-selected) {
  color: hsl(var(--primary-text, var(--primary)));
}

.permission-provenance :deep(.ant-segmented-item:has(input:focus-visible)) {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 2px;
}

.source-names {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: hsl(var(--muted-foreground));
  overflow-wrap: anywhere;
}

.permission-detail :deep([data-permission-highlight]) {
  position: relative;
}

.permission-detail :deep([data-permission-highlight])::after {
  position: absolute;
  inset: -3px;
  z-index: 1;
  display: block;
  width: auto;
  height: auto;
  pointer-events: none;
  content: '';
  border: 2px solid hsl(var(--primary));
  border-radius: calc(var(--radius) * 0.625);
  animation: permission-item-highlight 2s ease-out 160ms both;
}

@keyframes permission-item-highlight {
  0% {
    box-shadow: inset 0 0 0 0 hsl(var(--primary) / 0%);
    opacity: 0;
  }

  18%,
  55% {
    box-shadow: inset 0 0 0 4px hsl(var(--primary) / 12%);
    opacity: 1;
  }

  100% {
    box-shadow: inset 0 0 0 8px hsl(var(--primary) / 0%);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .permission-detail :deep([data-permission-highlight])::after {
    box-shadow: none;
    animation: none;
  }
}

.permission-loading {
  min-height: 240px;
}

.unresolved {
  margin-bottom: 16px;
}
</style>
