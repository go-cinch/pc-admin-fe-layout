<script setup lang="ts">
import type { Catalog } from './catalog-model';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';
import { registerTabCloseGuard } from '@vben/stores';
import { formatDateTime } from '@vben/utils';

import {
  Alert,
  Button,
  Drawer,
  Empty,
  message,
  Modal,
  Result,
  TabPane,
  Tabs,
  Tag,
} from 'ant-design-vue';

import { showRequestErrorToast } from '#/api/request-feedback';
import { vSkeleton } from '#/directives/skeleton';
import { $t } from '#/locales';
import { refreshI18nCatalog } from '#/locales/catalog';
import { useAuthStore } from '#/store';

import { legacyGroupRenames } from '../components/action-group-model';
import CatalogDiff from './catalog-diff.vue';
import CatalogDraftScope from './catalog-draft-scope.vue';
import CatalogGroups from './catalog-groups.vue';
import CatalogLanguages from './catalog-languages.vue';
import CatalogMessages from './catalog-messages.vue';
import { isCatalog, normalizeCatalog } from './catalog-model';
import CatalogResources from './catalog-resources.vue';
import CatalogScopes from './catalog-scopes.vue';
import { repairResourcePreviewDraft } from './resource-preview';
import {
  legacyResourceRenames,
  pendingResourceRenames,
  readRenameMap,
} from './resource-renames';
import { useCatalogDraft } from './use-catalog-draft';

const t = (key: string) => $t(`developer.${key}`);
const draft = useCatalogDraft();
const {
  state,
  canEdit,
  canReadDeveloper,
  changes,
  pending,
  conflicts,
  problems,
} = draft;
const content = ref<HTMLElement>();
let scrollContainer: HTMLElement | null = null;
function handlePageScroll() {
  if (state.draft && scrollContainer) {
    state.draft.ui.scroll = scrollContainer.scrollTop;
  }
}
function bindScrollContainer() {
  const next =
    content.value?.closest<HTMLElement>('[data-layout-region="scroll"]') ??
    null;
  if (next === scrollContainer) return;
  scrollContainer?.removeEventListener('scroll', handlePageScroll);
  scrollContainer = next;
  scrollContainer?.addEventListener('scroll', handlePageScroll, {
    passive: true,
  });
}
onBeforeUnmount(() => {
  scrollContainer?.removeEventListener('scroll', handlePageScroll);
  scrollContainer = null;
});
async function refreshGroupCatalog() {
  if (
    !canEdit.value ||
    state.draft?.ui.resourceEditor ||
    state.draft?.ui.groupEditor ||
    state.draft?.ui.buffer ||
    !(await draft.refresh()) ||
    !state.draft ||
    !state.online
  )
    return;
  draft.mergeOnlineUpdates();
}
const draftInfo = ref(false);
const importFile = ref<HTMLInputElement>();
const errors = computed(() => problems.value.filter((p) => !p.warning));
let confirmingNavigation = false;
async function navigate(action: () => void): Promise<boolean> {
  const ui = state.draft?.ui;
  if (!ui?.resourceEditor) {
    action();
    return true;
  }
  if (confirmingNavigation) return false;
  confirmingNavigation = true;
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      title: t('unsavedNodeTitle'),
      content: t('unsavedNodeHint'),
      okText: t('discardAndLeave'),
      cancelText: t('continue'),
      okButtonProps: { danger: true },
      onOk() {
        ui.resourceEditor = null;
        confirmingNavigation = false;
        action();
        resolve(true);
      },
      onCancel() {
        confirmingNavigation = false;
        resolve(false);
      },
    });
  });
}
function selectTab(key: number | string) {
  if (state.draft?.ui.tab === String(key)) return;
  void navigate(() => {
    if (state.draft) state.draft.ui.tab = String(key);
  });
}
onBeforeRouteLeave((to) => to.path.startsWith('/auth/') || navigate(() => {}));
const unregisterCloseGuard = registerTabCloseGuard(useRoute().path, () =>
  navigate(() => {}),
);
onBeforeUnmount(unregisterCloseGuard);
function beforeUnload(event: BeforeUnloadEvent) {
  if (canReadDeveloper.value && state.draft?.ui.resourceEditor) {
    event.preventDefault();
    event.returnValue = '';
  }
}
window.addEventListener('beforeunload', beforeUnload);
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload));
watch(
  () => state.ready,
  async (ready) => {
    if (ready) {
      await nextTick();
      bindScrollContainer();
      if (scrollContainer && state.draft) {
        scrollContainer.scrollTop = state.draft.ui.scroll;
      }
    }
  },
);
watch(
  () => state.draft?.ui.tab,
  async () => {
    await nextTick();
    bindScrollContainer();
    if (!content.value || !scrollContainer) return;
    const contentTop =
      content.value.getBoundingClientRect().top -
      scrollContainer.getBoundingClientRect().top;
    if (contentTop >= 0) return;
    const targetTop = Math.max(0, scrollContainer.scrollTop + contentTop - 12);
    const prefersReducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (typeof scrollContainer.scrollTo === 'function') {
      scrollContainer.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    } else {
      scrollContainer.scrollTop = targetTop;
    }
  },
);
function confirmDiscard() {
  Modal.confirm({
    title: t('discardConfirm'),
    content: t('discardHint'),
    okText: t('discard'),
    cancelText: t('cancel'),
    okButtonProps: { danger: true },
    onOk: draft.discard,
  });
}
async function showPublicationResult(result: 'matched' | boolean) {
  if (!result) return;
  message.success(
    t(result === 'matched' ? 'publicationMatched' : 'submitSuccess'),
  );
  if (result === 'matched') {
    await refreshI18nCatalog(() =>
      message.warning(t('translationRefreshFailed')),
    );
  }
  void useAuthStore()
    .fetchUserInfo({ fresh: true })
    .catch(showRequestErrorToast);
}
async function recheckPublication() {
  if (await draft.checkPublication()) await showPublicationResult('matched');
}
async function submit() {
  if (state.draft?.ui.resourceEditor || state.draft?.ui.groupEditor) return;
  if (!(await draft.refresh()) || !state.draft) return;
  if (conflicts.value.length > 0 || errors.value.length > 0) {
    state.draft.ui.tab = 'diff';
    return;
  }
  Modal.confirm({
    title: t('submitConfirm'),
    content: `${t('submitConfirmHint')} ${changes.value.length}`,
    okText: t('submit'),
    cancelText: t('cancel'),
    async onOk() {
      await showPublicationResult(await draft.publish());
    },
  });
}
function openDiff() {
  void navigate(() => {
    if (state.draft) state.draft.ui.tab = 'diff';
    void draft.refresh();
  });
}
async function importDraft(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file || !state.draft || !canEdit.value) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('size');
    const data: unknown = JSON.parse(await file.text());
    let imported: Catalog | undefined;
    let groupRenames: Record<string, string> = {};
    let resourceRenames: Record<string, string> = {};
    let featureRenames: Record<string, string> = {};
    if (isCatalog(data)) imported = data;
    else if (
      typeof data === 'object' &&
      data &&
      'document' in data &&
      isCatalog(data.document)
    ) {
      imported = data.document;
      if ('ui' in data && data.ui && typeof data.ui === 'object') {
        const ui = data.ui as Record<string, unknown>;
        resourceRenames = readRenameMap(ui.resourceRenames);
        featureRenames = readRenameMap(ui.featureRenames);
      }
      if (
        'ui' in data &&
        data.ui &&
        typeof data.ui === 'object' &&
        'groupRenames' in data.ui &&
        data.ui.groupRenames &&
        typeof data.ui.groupRenames === 'object' &&
        !Array.isArray(data.ui.groupRenames)
      ) {
        const entries = Object.entries(data.ui.groupRenames);
        if (entries.some(([, value]) => typeof value !== 'string'))
          throw new Error('groupRenames');
        groupRenames = Object.fromEntries(entries) as Record<string, string>;
      }
    }
    if (!imported) throw new Error('schema');
    groupRenames = {
      ...legacyGroupRenames(state.draft.base, imported),
      ...groupRenames,
    };
    const renames = legacyResourceRenames(state.draft.base, imported);
    resourceRenames = { ...renames.resources, ...resourceRenames };
    featureRenames = { ...renames.features, ...featureRenames };
    const pendingRenames = pendingResourceRenames(
      state.draft.base,
      imported,
      resourceRenames,
      featureRenames,
    );
    resourceRenames = pendingRenames.resources;
    featureRenames = pendingRenames.features;
    Modal.confirm({
      title: t('importConfirm'),
      content: t('importHint'),
      okText: t('import'),
      cancelText: t('cancel'),
      onOk() {
        if (state.draft) {
          state.draft.document = repairResourcePreviewDraft(
            normalizeCatalog(imported),
            state.draft.base,
            state.online ?? state.draft.base,
          );
          state.draft.ui.groupRenames = groupRenames;
          state.draft.ui.resourceRenames = resourceRenames;
          state.draft.ui.featureRenames = featureRenames;
          state.draft.ui.buffer = null;
          state.draft.ui.resourceEditor = null;
          state.draft.ui.groupEditor = null;
          state.draft.ui.tab = 'diff';
        }
      },
    });
  } catch {
    message.error(t('importFailed'));
  } finally {
    if (importFile.value) importFile.value.value = '';
  }
}
async function useExternal() {
  if (await navigate(() => {})) await draft.initialize();
}
</script>
<template>
  <Page class="developer-page-shell" content-class="developer-page">
    <Result
      v-if="!canReadDeveloper"
      status="403"
      :title="t('restricted')"
      :sub-title="t('restrictedHint')"
    />
    <template v-else>
      <div class="catalog-toolbar">
        <div class="catalog-draft-state">
          <template v-if="state.draft || state.storageError">
            <span
              role="status"
              aria-live="polite"
              data-testid="draft-status"
              :class="
                state.storageError || state.external
                  ? 'catalog-error'
                  : 'catalog-success'
              "
            >
              <IconifyIcon
                :icon="
                  state.storageError || state.external
                    ? 'lucide:circle-alert'
                    : 'lucide:circle-check'
                "
              />{{
                t(
                  state.external
                    ? 'externalDraft'
                    : state.storageError
                      ? 'saveFailed'
                      : 'savedLocally',
                )
              }}
            </span>
            <small v-if="state.draft?.savedAt">
              {{ t('lastSaved') }} {{ formatDateTime(state.draft.savedAt) }}
            </small>
          </template>
          <div
            v-else-if="state.loading"
            v-skeleton="true"
            class="catalog-draft-state-skeleton"
            aria-hidden="true"
          >
            <span class="catalog-skeleton-status">&nbsp;</span>
            <small class="catalog-skeleton-timestamp">&nbsp;</small>
          </div>
        </div>
        <div class="catalog-actions">
          <Button :disabled="!state.draft" @click="draftInfo = true">
            <template #icon>
              <IconifyIcon icon="lucide:file-pen-line" />
            </template>
            {{ t('localDraft') }}
          </Button>
          <Button
            :disabled="!state.draft || state.loading"
            data-testid="compare-online"
            data-permission-key="admin:btn:system:developer:compare-online"
            @click="openDiff"
          >
            <template #icon>
              <IconifyIcon icon="lucide:git-compare-arrows" />
            </template>
            {{ t('compareOnline') }}
            <span
              v-skeleton="state.loading && !state.online"
              class="catalog-change-count"
              >{{ changes.length }}</span
            >
          </Button>
          <Button
            type="primary"
            data-permission-key="admin:btn:system:developer:publish"
            :loading="state.publishing"
            :disabled="
              !canEdit ||
              state.storageError ||
              !state.online ||
              !!state.draft?.ui.buffer ||
              !!state.draft?.ui.resourceEditor ||
              !!state.draft?.ui.groupEditor ||
              !changes.length
            "
            data-testid="submit-catalog"
            @click="submit"
          >
            <template #icon><IconifyIcon icon="lucide:upload" /></template>
            {{ t('submit') }}
          </Button>
        </div>
      </div>
      <Alert
        v-if="state.publicationCheck"
        type="warning"
        show-icon
        :message="
          t(
            state.publicationCheck === 'checking'
              ? 'publicationChecking'
              : 'publicationUnknown',
          )
        "
      >
        <template v-if="state.publicationCheck === 'unknown'" #action>
          <Button @click="recheckPublication">{{
            t('publicationRecheck')
          }}</Button>
        </template>
      </Alert>
      <Alert
        v-else-if="state.error"
        type="error"
        show-icon
        :message="
          t(
            ['gateway', 'loadFailed'].includes(state.error)
              ? state.draft
                ? 'loadFailed'
                : 'initialLoadFailed'
              : state.error,
          )
        "
      >
        <template #action>
          <Button
            :loading="state.loading"
            @click="state.ready ? draft.refresh() : draft.initialize()"
          >
            {{ t('retry') }}
          </Button>
        </template>
      </Alert>
      <Alert
        v-if="state.storageError && !state.external"
        type="error"
        show-icon
        :message="t('storageFailedHint')"
      >
        <template #action>
          <Button @click="draft.persist">{{ t('retry') }}</Button
          ><Button @click="draft.exportDraft">
            {{ t('exportDraft') }}
          </Button>
        </template>
      </Alert>
      <Alert
        v-if="state.external"
        type="warning"
        show-icon
        :message="t('externalHint')"
      >
        <template #action>
          <Button @click="draft.exportDraft">{{ t('exportMine') }}</Button
          ><Button data-testid="load-external-draft" @click="useExternal">
            {{ t('loadExternal') }}
          </Button>
        </template>
      </Alert>
      <template v-if="state.loading && !state.draft">
        <div
          v-skeleton="{
            loading: true,
            targets:
              '.catalog-skeleton-tab,.catalog-skeleton-heading,.catalog-skeleton-subtext,.catalog-skeleton-button,.catalog-skeleton-panel-line',
          }"
          class="catalog-content catalog-page-skeleton"
          data-testid="catalog-page-skeleton"
          aria-hidden="true"
        >
          <div class="catalog-skeleton-tabs">
            <span v-for="index in 6" :key="index" class="catalog-skeleton-tab"
              >&nbsp;</span
            >
          </div>
          <div class="catalog-skeleton-body">
            <div class="catalog-card">
              <div class="catalog-row">
                <div class="catalog-skeleton-title-group">
                  <span class="catalog-skeleton-heading">&nbsp;</span>
                  <span class="catalog-skeleton-subtext">&nbsp;</span>
                </div>
                <span class="catalog-skeleton-button">&nbsp;</span>
              </div>
              <div class="catalog-skeleton-panel-rows">
                <span
                  v-for="width in [86, 62, 74, 54, 80, 68]"
                  :key="width"
                  class="catalog-skeleton-panel-line"
                  :style="{ width: `${width}%` }"
                  >&nbsp;</span
                >
              </div>
            </div>
            <div class="catalog-card">
              <div class="catalog-skeleton-panel-rows">
                <span
                  v-for="width in [42, 92, 78, 84, 66]"
                  :key="width"
                  class="catalog-skeleton-panel-line"
                  :style="{ width: `${width}%` }"
                  >&nbsp;</span
                >
              </div>
            </div>
          </div>
        </div>
        <div v-skeleton="true" class="catalog-bottom" aria-hidden="true">
          <span class="catalog-local-hint">{{ t('localOnlyHint') }}</span>
          <div class="catalog-health">
            <span>{{ t('pending') }} <strong>0</strong></span>
            <span>{{ t('errors') }} <strong>0</strong></span>
            <span>{{ t('conflicts') }} <strong>0</strong></span>
          </div>
        </div>
      </template>
      <div
        v-if="state.draft"
        ref="content"
        class="catalog-content"
        :class="{
          'catalog-content--resources': state.draft.ui.tab === 'resources',
        }"
      >
        <CatalogDraftScope :draft="state.draft">
          <Tabs
            :active-key="state.draft.ui.tab"
            :animated="false"
            class="catalog-tabs"
            @change="selectTab"
          >
            <TabPane key="languages">
              <template #tab>
                <span class="catalog-tab-label"
                  ><IconifyIcon icon="lucide:languages" />{{
                    t('languages')
                  }}</span
                >
              </template>
              <CatalogLanguages :disabled="!canEdit" />
            </TabPane>
            <TabPane key="scopes">
              <template #tab>
                <span class="catalog-tab-label">
                  <IconifyIcon icon="lucide:layers" />{{ t('scopes') }}
                </span>
              </template>
              <CatalogScopes
                :disabled="!canEdit"
                :scope-access="state.record?.scope_access"
              />
            </TabPane>
            <TabPane key="resources">
              <template #tab>
                <span class="catalog-tab-label"
                  ><IconifyIcon icon="lucide:folder-tree" />{{
                    t('resources')
                  }}</span
                >
              </template>
              <CatalogResources :disabled="!canEdit" :navigate="navigate" />
            </TabPane>
            <TabPane key="groups">
              <template #tab
                ><span class="catalog-tab-label"
                  ><IconifyIcon icon="lucide:folder-key" />{{
                    t('permissionGroups')
                  }}</span
                ></template
              >
              <CatalogGroups
                :base="state.draft.base"
                :catalog="state.draft.document"
                v-model:renames="state.draft.ui.groupRenames"
                :active="state.draft.ui.tab === 'groups'"
                :disabled="!canEdit"
                @update:catalog="state.draft.document = $event"
                @refresh-catalog="refreshGroupCatalog"
              />
            </TabPane>
            <TabPane key="messages">
              <template #tab>
                <span class="catalog-tab-label"
                  ><IconifyIcon icon="lucide:message-square-text" />{{
                    t('messages')
                  }}</span
                >
              </template>
              <CatalogMessages
                :disabled="!canEdit"
                @open-resources="selectTab('resources')"
              />
            </TabPane>
            <TabPane key="diff">
              <template #tab>
                <span class="catalog-tab-label"
                  ><IconifyIcon icon="lucide:git-compare-arrows" />{{
                    t('diff')
                  }}</span
                >
              </template>
              <CatalogDiff
                v-if="state.online || state.loading"
                :base="state.draft.base"
                :document="state.draft.document"
                :online="state.online"
                :changes="changes"
                :conflicts="conflicts"
                :problems="problems"
                :fetched-at="state.fetchedAt"
                :disabled="!canEdit"
                :loading="state.loading"
                :active="state.draft.ui.tab === 'diff'"
                @refresh="draft.refresh"
                @rebase="draft.rebase"
                @export="draft.exportDraft"
              />
              <Empty
                v-else
                v-show="!state.error"
                :description="t('loadFailed')"
              >
                <Button @click="draft.refresh">{{ t('retry') }}</Button>
              </Empty>
            </TabPane>
          </Tabs>
        </CatalogDraftScope>
      </div>
      <div v-if="state.draft" class="catalog-bottom">
        <span class="catalog-local-hint"
          ><IconifyIcon icon="lucide:hard-drive" aria-hidden="true" />{{
            t('localOnlyHint')
          }}</span
        >
        <div class="catalog-health">
          <span
            >{{ t('pending') }} <strong>{{ pending.length }}</strong></span
          >
          <span :class="{ 'catalog-error': errors.length }"
            >{{ t('errors') }} <strong>{{ errors.length }}</strong></span
          >
          <span :class="{ 'catalog-warning': conflicts.length }"
            >{{ t('conflicts') }} <strong>{{ conflicts.length }}</strong></span
          >
        </div>
      </div>
      <Drawer
        :open="draftInfo"
        :title="t('localDraft')"
        :width="480"
        @close="draftInfo = false"
      >
        <div class="catalog-editor">
          <div class="catalog-actions">
            <Tag>METADATA</Tag><Tag>schema v2</Tag>
          </div>
          <Alert
            :type="state.storageError ? 'error' : 'success'"
            show-icon
            :message="t(state.storageError ? 'saveFailed' : 'savedLocally')"
          />
          <p>
            {{ t('lastSaved') }}<br />{{
              state.draft?.savedAt ? formatDateTime(state.draft.savedAt) : '—'
            }}
          </p>
          <p>{{ t('pending') }} {{ pending.length }}</p>
          <h3>{{ t('restoreIncludes') }}</h3>
          <ul>
            <li>{{ t('restoreFields') }}</li>
            <li>{{ t('restoreNavigation') }}</li>
            <li>{{ t('restoreEditor') }}</li>
          </ul>
          <p class="catalog-muted">{{ t('storageIsolation') }}</p>
          <div class="catalog-actions">
            <Button @click="draft.exportDraft">{{ t('exportDraft') }}</Button
            ><Button :disabled="!canEdit" @click="importFile?.click()">
              {{ t('import') }}
            </Button>
          </div>
          <input
            ref="importFile"
            data-testid="import-catalog-draft"
            type="file"
            accept=".json,application/json"
            hidden
            @change="importDraft"
          />
          <Button
            danger
            :disabled="!canEdit || !state.online"
            @click="confirmDiscard"
          >
            {{ t('discardDraft') }}
          </Button>
        </div>
      </Drawer>
    </template>
  </Page>
</template>
<style src="./developer.css"></style>
