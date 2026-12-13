<script setup lang="ts">
import type { PermissionGroupType } from '../components/action-group-model';
import type { GroupCatalog } from '../components/action-groups';
import type { Catalog } from './catalog-model';

import type { LoadFailure } from '#/api/request-error';
import type { SystemSummaryGroup } from '#/api/system/insights';

import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/icons';
import { i18n } from '@vben/locales';

import { Alert, Button, Empty, Modal, Tag } from 'ant-design-vue';

import { authRequestClient } from '#/api/request';
import { loadFailure } from '#/api/request-error';
import { $t } from '#/locales';
import { catalogGroupWords } from '#/locales/catalog';
import { requiredEntry } from '#/utils/required-entry';

import ActionGroupForm from '../components/action-group-form.vue';
import { pendingGroupRenames } from '../components/action-group-model';
import ActionGroupNav from '../components/action-group-nav.vue';
import {
  applyGroupOrder,
  groupNames,
  groupWords,
  recordGroupRename,
  removePermissionGroup,
} from '../components/action-groups';
import { useCatalogEditor } from './catalog-editor-context';
import groupPreview from './data/permission-groups.json';

const props = defineProps<{
  base: Catalog;
  catalog: Catalog;

  renames: Record<string, string>;
  active: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{
  'update:catalog': [Catalog];
  'update:renames': [Record<string, string>];
  refreshCatalog: [];
}>();
const { ui } = useCatalogEditor();
const loading = ref(false);
const failed = ref<LoadFailure>(false);
const counts = ref<SystemSummaryGroup[]>([]);
const workspaceContainer = ref<HTMLElement>();
const detailContainer = ref<HTMLElement>();
const detailMinHeight = ref<number>();
let scrollSettleTimer: ReturnType<typeof setTimeout> | undefined;
let activeScrollParent: HTMLElement | undefined;
let activeScrollEndListener: (() => void) | undefined;

function clearDetailMinHeight() {
  clearTimeout(scrollSettleTimer);
  scrollSettleTimer = undefined;
  if (activeScrollParent && activeScrollEndListener) {
    activeScrollParent.removeEventListener(
      'scrollend',
      activeScrollEndListener,
    );
  }
  activeScrollParent = undefined;
  activeScrollEndListener = undefined;
  detailMinHeight.value = undefined;
}
onBeforeUnmount(clearDetailMinHeight);
const selected = computed({
  get: () => ui.value.group || undefined,
  set: (word: string | undefined) => {
    ui.value.group = word ?? '';
  },
});
const editing = computed(() => ui.value.groupEditor !== null);
const original = computed(() => ui.value.groupEditor?.original || undefined);
let loaded = false;
const editable = computed(
  () => !props.disabled && !loading.value && !failed.value,
);
// Legacy presentation types never determine default permission assignment.
const previewGroups = import.meta.env.DEV ? groupPreview.groups : [];
const previewGroup = (word: string) =>
  previewGroups.find((group) => group.key === word);
function namesForGroup(word: string) {
  const names = groupNames(props.catalog, word);
  const fallback = previewGroup(word)?.names as
    | Record<string, string>
    | undefined;
  return Object.fromEntries(
    props.catalog.locales.map((locale) => [
      locale.tag,
      names[locale.tag] || fallback?.[locale.tag] || '',
    ]),
  );
}
const pendingRenames = computed(() =>
  pendingGroupRenames(props.base, props.catalog, props.renames),
);
const groups = computed(() => {
  const usage = new Map<string, number>();
  for (const group of counts.value) {
    const key = pendingRenames.value[group.name] ?? group.name;
    usage.set(key, (usage.get(key) ?? 0) + group.count);
  }
  const words = [...new Set([...usage.keys(), ...groupWords(props.catalog)])];
  return applyGroupOrder(
    words.map((name) => ({ name, count: usage.get(name) ?? 0 })),
    props.catalog.group_order ?? [],
  );
});
const current = computed(() =>
  groups.value.find((group) => group.name === selected.value),
);
const displayName = (word: string) => {
  const values = namesForGroup(word);
  return (
    values[String(i18n.global.locale.value)] ||
    values[props.catalog.default_locale] ||
    Object.values(values).find(Boolean) ||
    word
  );
};
watch(
  groups,
  (values) => {
    if (
      !editing.value &&
      !values.some((group) => group.name === selected.value)
    )
      selected.value = values[0]?.name;
  },
  { immediate: true },
);
async function refreshCounts() {
  emit('refreshCatalog');
  loading.value = true;
  failed.value = false;
  try {
    const result = await authRequestClient.get<{
      groups: SystemSummaryGroup[];
    }>('/action/summary', { params: { f: 'groups' } });
    counts.value = result.groups;
  } catch (requestError) {
    failed.value = loadFailure(requestError);
  } finally {
    loading.value = false;
    loaded = true;
  }
}
function refreshIfActive() {
  if (props.active && loaded && !loading.value && !editing.value)
    void refreshCounts();
}
watch(() => props.active, refreshIfActive);
watch(() => catalogGroupWords().join('|'), refreshIfActive);
onActivated(refreshIfActive);
function edit(word?: string) {
  ui.value.groupEditor = {
    original: word ?? '',
    word: word ?? '',
    names: word ? namesForGroup(word) : {},
    type: word ? groupType(word) : 0,
    isDefault: word ? props.catalog.group_defaults?.[word] === true : false,
    attempted: false,
  };
}
const existingWords = computed(() => [
  ...new Set([
    ...groups.value.map((group) => group.name),
    ...Object.entries(props.renames)
      .filter(([, to]) => to !== original.value)
      .map(([from]) => from),
  ]),
]);
function groupType(word: string) {
  return (
    ui.value.groupTypes[word] ??
    (previewGroup(word)?.type as PermissionGroupType | undefined) ??
    0
  );
}
function groupTypeLabel(word: string) {
  return $t(
    requiredEntry(
      [
        'action-editor.groupTypeNormal',
        'action-editor.groupTypeDefault',
        'action-editor.groupTypeRisk',
      ][groupType(word)],
      'resource catalog entry',
    ),
  );
}
function saved(
  word: string,
  document?: GroupCatalog,
  type: PermissionGroupType = 0,
) {
  if (original.value && original.value !== word)
    Reflect.deleteProperty(ui.value.groupTypes, original.value);
  ui.value.groupTypes[word] = type;
  if (original.value && original.value !== word)
    emit(
      'update:renames',
      recordGroupRename(props.renames, original.value, word),
    );
  if (document) emit('update:catalog', document as Catalog);
  selected.value = word;
  ui.value.groupEditor = null;
}
function saveOrder(order: string[]) {
  emit('update:catalog', { ...props.catalog, group_order: order });
}
function remove(word: string) {
  if (
    !editable.value ||
    groups.value.find((group) => group.name === word)?.count !== 0
  )
    return;
  Modal.confirm({
    title: $t('action-editor.deleteGroup'),
    content: $t('action-editor.deleteGroupConfirm', {
      name: displayName(word),
    }),
    okText: $t('system.common.delete'),
    cancelText: $t('system-editor.cancel'),
    okButtonProps: { danger: true },
    onOk() {
      Reflect.deleteProperty(ui.value.groupTypes, word);
      emit('update:catalog', removePermissionGroup(props.catalog, word));
    },
  });
}
onMounted(refreshCounts);
watch(
  () => [selected.value, editing.value],
  async () => {
    const workspace = workspaceContainer.value;
    const scrollParent = workspace?.closest<HTMLElement>(
      '[data-layout-region="scroll"]',
    );
    const previousHeight = detailContainer.value?.offsetHeight ?? 0;
    const workspaceTop =
      workspace && scrollParent
        ? workspace.getBoundingClientRect().top -
          scrollParent.getBoundingClientRect().top
        : 0;
    const prefersReducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    clearDetailMinHeight();
    if (
      scrollParent &&
      workspaceTop < 0 &&
      !prefersReducedMotion &&
      previousHeight > 0
    ) {
      detailMinHeight.value = previousHeight;
    }

    await nextTick();
    if (!workspace || !scrollParent) return;
    const currentTop =
      workspace.getBoundingClientRect().top -
      scrollParent.getBoundingClientRect().top;
    if (currentTop >= 0) {
      clearDetailMinHeight();
      return;
    }
    const targetTop = Math.max(0, scrollParent.scrollTop + currentTop - 12);
    if (typeof scrollParent.scrollTo === 'function') {
      scrollParent.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    } else {
      scrollParent.scrollTop = targetTop;
    }
    if (detailMinHeight.value) {
      const release = () => clearDetailMinHeight();
      activeScrollParent = scrollParent;
      activeScrollEndListener = release;
      scrollParent.addEventListener('scrollend', release, { once: true });
      scrollSettleTimer = setTimeout(release, 450);
    }
  },
);
</script>

<template>
  <div ref="workspaceContainer" class="catalog-group-workspace">
    <ActionGroupNav
      :counts-unavailable="loading || !!failed"
      :groups="groups"
      :selected="selected ? [selected] : []"
      :total="counts.reduce((total, group) => total + group.count, 0)"
      :editable="editable"
      :disabled="editing"
      :show-delete="false"
      :loading="loading"
      :group-label="displayName"
      :save-order="saveOrder"
      @select="selected = $event"
      @create="edit()"
    />
    <section
      ref="detailContainer"
      class="catalog-group-detail"
      :style="
        detailMinHeight ? { minHeight: `${detailMinHeight}px` } : undefined
      "
    >
      <div
        :key="
          editing
            ? `edit:${original ?? 'new'}`
            : (current?.name ?? 'empty')
        "
        class="catalog-resource-body"
      >
      <Alert
        v-if="failed"
        type="warning"
        show-icon
        :message="$t('action-editor.groupCountsFailed')"
      >
        <template #action
          ><Button size="small" @click="refreshCounts">{{
            $t('developer.retry')
          }}</Button></template
        >
      </Alert>
      <template v-if="editing">
        <header class="group-detail-heading">
          <h2>
            {{
              $t(
                original
                  ? 'action-editor.editGroup'
                  : 'action-editor.createGroup',
              )
            }}
          </h2>
        </header>
        <ActionGroupForm
          :key="original ?? 'new-group'"
          :document="catalog"
          :draft="ui.groupEditor ?? undefined"
          :original-word="original"
          :existing-words="existingWords"
          :disabled="!editable"
          show-actions
          @saved="saved"
          @cancel="ui.groupEditor = null"
        />
      </template>
      <template v-else-if="current">
        <header class="group-detail-heading">
          <h2>{{ displayName(current.name) }}</h2>
          <div class="group-detail-actions">
            <Button
              :disabled="loading"
              :title="$t('system.common.refresh')"
              :aria-label="$t('system.common.refresh')"
              @click="refreshCounts"
              ><IconifyIcon icon="lucide:refresh-cw"
            /></Button>
            <Button :disabled="!editable" @click="edit(current.name)"
              ><IconifyIcon icon="lucide:pencil" />{{
                $t('system.common.edit')
              }}</Button
            >
            <Button
              v-if="!loading && !failed && current.count === 0"
              danger
              :disabled="!editable"
              @click="remove(current.name)"
              ><IconifyIcon icon="lucide:trash-2" />{{
                $t('system.common.delete')
              }}</Button
            >
          </div>
        </header>
        <dl>
          <dt>{{ $t('action-editor.groupWord') }}</dt>
          <dd>{{ current.name }}</dd>
          <dt>{{ $t('action-editor.groupType') }}</dt>
          <dd data-testid="permission-group-type-value">
            <Tag
              :color="
                groupType(current.name) === 2
                  ? 'red'
                  : groupType(current.name) === 1
                    ? 'blue'
                    : undefined
              "
              >{{ groupTypeLabel(current.name) }}</Tag
            >
          </dd>
          <dt>{{ $t('action-editor.groupIsDefault') }}</dt>
          <dd data-testid="permission-group-default-value">
            <Tag
              :color="
                catalog.group_defaults?.[current.name] ? 'green' : undefined
              "
              >{{
                $t(
                  catalog.group_defaults?.[current.name]
                    ? 'action-editor.groupDefaultYes'
                    : 'action-editor.groupDefaultNo',
                )
              }}</Tag
            >
            <p class="group-default-hint">
              {{ $t('action-editor.groupDefaultHint') }}
            </p>
          </dd>
          <dt>{{ $t('action-editor.groupPermissionCount') }}</dt>
          <dd>
            <Tag>{{ loading || failed ? '—' : current.count }}</Tag>
          </dd>
        </dl>
      </template>
      <Empty
        v-else
        :image="Empty.PRESENTED_IMAGE_SIMPLE"
        :description="$t('action-editor.selectGroup')"
      />
      </div>
    </section>
  </div>
</template>

<style scoped>
.catalog-group-workspace {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.catalog-group-workspace > :first-child {
  position: sticky;
  top: 16px;
}

.catalog-group-workspace :deep(.group-items) {
  max-height: max(
    460px,
    calc(
      var(--vben-viewport-height, 100dvh) - var(--vben-header-height, 88px) -
        var(--vben-footer-height, 0px) - 180px
    )
  );
}

.catalog-group-detail {
  align-self: stretch;
  min-width: 0;
  min-height: max(
    540px,
    calc(
      var(--vben-viewport-height, 100dvh) - var(--vben-header-height, 88px) -
        var(--vben-footer-height, 0px) - 240px
    )
  );
  padding: 22px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
}

.group-detail-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 22px;
}

.group-detail-heading h2 {
  flex: 1;
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.group-default-hint {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: hsl(var(--muted-foreground));
}

.group-detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

dl {
  display: grid;
  grid-template-columns: 100px minmax(0, 1fr);
  gap: 12px;
  margin-bottom: 28px;
}

dt {
  color: hsl(var(--muted-foreground));
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 900px) {
  .catalog-group-workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .catalog-group-workspace > :first-child {
    position: static;
  }

  .catalog-group-detail {
    min-height: 0;
  }
}

@media (max-width: 600px) {
  .catalog-group-detail {
    padding: 16px;
  }
}
</style>
