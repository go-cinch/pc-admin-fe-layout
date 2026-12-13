import type { Catalog, Draft } from './catalog-model';

import type { MetadataRecord } from '#/api/system';

import { computed, nextTick, onBeforeUnmount, reactive, watch } from 'vue';

import { useUserStore } from '@vben/stores';
import { userCache } from '@vben/utils/cache';

import {
  isServiceUnavailableError,
  isTransportFailure,
} from '#/api/request-error';
import { showRequestErrorToast } from '#/api/request-feedback';
import { getSystemMetadata, publishSystemMetadata } from '#/api/system';
import { usePermissions } from '#/composables/use-permissions';
import { VerificationCancelled } from '#/security/verification-prompt';

import { pendingGroupRenames } from '../components/action-group-model';
import {
  assign,
  clone,
  differences,
  enabledScopes,
  equal,
  initialUI,
  isCatalog,
  menuPathConflicts,
  merge,
  normalizeCatalog,
  validate,
} from './catalog-model';
import { DraftStorage } from './draft-storage';
import { buildMetadataPatch } from './metadata-patch';
import { createResourceEditor } from './resource-editor-model';
import {
  harmonizeResourceModelDraft,
  repairResourcePreviewDraft,
  seedResourceCatalog,
  upgradeResourceCatalog,
} from './resource-preview';
import { pendingResourceRenames } from './resource-renames';
import {
  expandedCacheKey,
  getUserExpandedCacheStore,
  readScopeExpandedCache,
  resolveScopeExpanded,
} from './resource-tree-expanded-cache';

export function useCatalogDraft() {
  const user = useUserStore();
  const { canReadDeveloper, canManageDeveloper } = usePermissions();
  const state = reactive({
    draft: null as Draft | null,
    online: null as Catalog | null,
    record: null as
      | null
      | (Pick<
          MetadataRecord,
          'revision' | 'revisions' | 'scope_access' | 'updated_at'
        > & {
          rawCatalog: Catalog;
          value: Catalog;
        }),
    fetchedAt: 0,
    restored: false,
    loading: false,
    publishing: false,
    publicationCheck: '' as '' | 'checking' | 'unknown',
    error: '',
    storageError: false,
    external: false,
    ready: false,
  });
  let repository: DraftStorage | undefined;
  let storageEventKey: string | undefined;
  let run = 0;
  let unconfirmedCatalog: Catalog | undefined;
  let paused = false;
  const writer = crypto.randomUUID();
  const owner = computed(() => String(user.userInfo?.userId ?? ''));
  const canEdit = computed(
    () =>
      canManageDeveloper.value &&
      state.ready &&
      !state.external &&
      !state.publishing &&
      !state.publicationCheck &&
      !state.loading,
  );
  const changes = computed(() =>
    state.draft && state.online
      ? differences(state.online, state.draft.document)
      : [],
  );
  const pending = computed(() =>
    state.draft ? differences(state.draft.base, state.draft.document) : [],
  );
  const problems = computed(() =>
    state.draft ? validate(state.draft.document) : [],
  );
  const merged = computed(() =>
    state.draft && state.online
      ? merge(state.draft.base, state.draft.document, state.online)
      : null,
  );
  const conflicts = computed(() => merged.value?.conflicts ?? []);
  const onlineChanged = computed(
    () =>
      !!state.draft &&
      !!state.online &&
      differences(state.draft.base, state.online).length > 0,
  );

  function decodeMetadataRecord(record: MetadataRecord) {
    if (!record || !isCatalog(record.value)) throw new Error('catalogMissing');
    const rawCatalog = clone(record.value);
    return {
      revision: record.revision,
      revisions: record.revisions,
      scope_access: record.scope_access,
      updated_at: record.updated_at,
      rawCatalog,
      value: normalizeCatalog(rawCatalog),
    };
  }
  async function fetchOnline() {
    const record = await getSystemMetadata();
    return decodeMetadataRecord(record);
  }
  function syncUnchangedEditor(previous: Catalog, next: Catalog) {
    const editor = state.draft?.ui.resourceEditor;
    if (
      !editor ||
      !previous.resource_catalog.resources[editor.original] ||
      !next.resource_catalog.resources[editor.original]
    )
      return;
    const scope = editor.original.split(':')[0] ?? '';
    const before = createResourceEditor(previous, scope, editor.original);
    const after = createResourceEditor(next, scope, editor.original);
    for (const field of [
      'permissionScope',
      'sort',
      'position',
      'operations',
      'entries',
      'features',
      'zh',
      'en',
    ] as const)
      if (equal(editor[field], before[field]))
        Object.assign(editor, { [field]: clone(after[field]) });
  }
  function persist() {
    if (
      paused ||
      !state.ready ||
      !state.draft ||
      !repository ||
      state.external ||
      !canManageDeveloper.value
    )
      return;
    try {
      paused = true;
      state.draft.savedAt = Date.now();
      state.draft.owner = writer;
      state.draft.sequence++;
      repository.save(state.draft);
      state.storageError = false;
    } catch (error) {
      state.storageError = true;
      if (error instanceof Error && error.message === 'LOCAL_DRAFT_CHANGED')
        state.external = true;
    } finally {
      paused = false;
    }
  }
  async function initialize() {
    const current = ++run;
    unconfirmedCatalog = undefined;
    state.publicationCheck = '';
    state.publishing = false;
    let upgradedCatalog = false;
    state.ready = false;
    state.draft = null;
    state.online = null;
    state.record = null;
    state.error = '';
    state.external = false;
    state.storageError = false;
    state.restored = false;
    repository = undefined;
    storageEventKey = undefined;
    if (!owner.value || !canReadDeveloper.value) return;
    state.loading = true;
    try {
      try {
        const cache = userCache.current();
        const key = `metadata-draft/${owner.value}`;
        storageEventKey = cache.key(key);
        repository = new DraftStorage(
          {
            getItem: (name) => cache.getItem(name),
            setItem: (name, raw) => cache.setItem(name, raw, true),
          },
          key,
        );
        state.draft = repository.load();
        state.restored = !!state.draft;
      } catch {
        state.storageError = true;
        // Never replace an unreadable existing draft. Users may export it.
        state.external = true;
      }
      const record = await fetchOnline();
      if (current !== run) return;
      state.record = record;
      state.online = clone(record.value);
      state.fetchedAt = Date.now();
      const restoredDraft = state.draft;
      const referenceUpgrade =
        restoredDraft &&
        Object.entries(record.value.resource_catalog.resources).some(
          ([key, node]) =>
            node.reference_operations !== undefined &&
            restoredDraft.base.resource_catalog.resources[key]
              ?.reference_operations === undefined,
        );
      if (state.draft && referenceUpgrade) {
        const upgrade = merge(
          state.draft.base,
          state.draft.document,
          record.value,
        );
        if (upgrade.conflicts.length === 0) {
          const editor = state.draft.ui.resourceEditor;
          if (referenceUpgrade && editor?.original) {
            const baseNode =
              state.draft.base.resource_catalog.resources[editor.original];
            const onlineNode =
              record.value.resource_catalog.resources[editor.original];
            if (onlineNode) {
              if (editor.parent === (baseNode?.parent ?? ''))
                editor.parent = onlineNode.parent ?? '';
              if (baseNode?.references === undefined)
                editor.references = clone(onlineNode.references ?? []);
              if (
                baseNode?.reference_operations === undefined &&
                onlineNode.reference_operations
              )
                editor.referenceOperations = clone(
                  onlineNode.reference_operations,
                );
            }
          }
          const directories = Object.entries(
            record.value.resource_catalog.resources,
          )
            .filter(
              ([key, node]) =>
                node.kind === 'directory' &&
                !node.parent &&
                !restoredDraft.base.resource_catalog.resources[key],
            )
            .map(([key]) => key);
          state.draft.ui.expanded = [
            ...new Set([...state.draft.ui.expanded, ...directories]),
          ];
          state.draft.base = clone(record.value);
          state.draft.document = upgrade.document;
          upgradedCatalog = true;
        }
      }
      if (
        state.draft &&
        !state.draft.ui.buffer &&
        !state.draft.ui.resourceEditor &&
        differences(state.draft.base, state.draft.document).length === 0 &&
        !equal(state.draft.base, record.value)
      ) {
        state.draft.base = clone(record.value);
        state.draft.document = clone(record.value);
        upgradedCatalog = true;
      }
      if (!state.draft)
        state.draft = {
          version: 1,
          owner: writer,
          sequence: 0,
          savedAt: 0,
          base: clone(record.value),
          document: clone(record.value),
          ui: initialUI(),
        };
      if (!state.restored) {
        state.draft.ui.resource = record.value.resource_catalog.resources[
          'admin:system:user'
        ]
          ? 'admin:system:user'
          : '';
        const expandedStore = getUserExpandedCacheStore();
        const expandedCache = readScopeExpandedCache(
          expandedStore,
          expandedCacheKey(owner.value),
        );
        const activeScope = enabledScopes(record.value)[0] ?? 'admin';
        state.draft.ui.scope = activeScope;
        const resolved = resolveScopeExpanded(
          expandedCache,
          record.value.resource_catalog.resources,
          activeScope,
        );
        state.draft.ui.expanded = resolved.keys;
      }
      if (import.meta.env.DEV && state.draft.ui.resourcePreviewVersion < 1) {
        const seeded = seedResourceCatalog(state.draft.document);
        if (seeded !== state.draft.document) {
          state.draft.document = seeded;
          state.draft.ui.expanded = [
            ...new Set([
              ...state.draft.ui.expanded,
              ...Object.entries(seeded.resource_catalog.resources)
                .filter(([, node]) => node.kind === 'directory' && !node.parent)
                .map(([key]) => key),
            ]),
          ];
          upgradedCatalog = true;
        }
        state.draft.ui.resourcePreviewVersion = 1;
      }
      if (
        import.meta.env.DEV &&
        state.draft.ui.resourcePreviewVersion < 3 &&
        state.draft.document.resource_catalog.resources['admin:high-risk']
      ) {
        const previous = state.draft.document;
        state.draft.document = upgradeResourceCatalog(previous);
        syncUnchangedEditor(previous, state.draft.document);
        const editor = state.draft.ui.resourceEditor;
        if (editor && editor.permissionScope === undefined)
          editor.permissionScope =
            state.draft.document.resource_catalog.resources[editor.original]
              ?.permission_scope ?? '';
        state.draft.ui.resourcePreviewVersion = 3;
        upgradedCatalog = true;
      }
      if (import.meta.env.DEV && state.draft.ui.resourcePreviewVersion < 4) {
        if (
          record.value.resource_catalog.resources['admin:high-risk:all']
            ?.permission_scope === '*'
        ) {
          const document = harmonizeResourceModelDraft(
            state.draft.document,
            record.value,
          );
          const rebased = merge(state.draft.base, document, record.value);
          const previous = state.draft.document;
          state.draft.document = rebased.document;
          syncUnchangedEditor(previous, state.draft.document);
          if (rebased.conflicts.length === 0)
            state.draft.base = clone(record.value);
        }
        state.draft.ui.resourcePreviewVersion = 4;
        upgradedCatalog = true;
      }
      if (state.draft.ui.resourcePreviewVersion < 5) {
        const previous = state.draft.document;
        state.draft.document = repairResourcePreviewDraft(
          previous,
          state.draft.base,
          record.value,
        );
        syncUnchangedEditor(previous, state.draft.document);
        state.draft.ui.resourcePreviewVersion = 5;
        upgradedCatalog = true;
      }
      state.ready = true;
      if (!state.restored || upgradedCatalog) persist();
    } catch (error) {
      if (current !== run) return;
      if (!(error instanceof Error && error.message === 'catalogMissing'))
        showRequestErrorToast(error);
      if (isServiceUnavailableError(error)) state.error = 'gateway';
      else
        state.error =
          error instanceof Error && error.message === 'catalogMissing'
            ? 'catalogMissing'
            : 'loadFailed';
      // An already persisted draft remains editable/exportable while offline.
      state.ready = !!state.draft;
    } finally {
      if (current === run) state.loading = false;
    }
  }
  async function refresh() {
    if (!canReadDeveloper.value) return false;
    const current = run;
    state.loading = true;
    state.error = '';
    try {
      const record = await fetchOnline();
      if (current !== run) return false;
      state.record = record;
      state.online = clone(record.value);
      state.fetchedAt = Date.now();
      return true;
    } catch (error) {
      if (current !== run) return false;
      showRequestErrorToast(error);
      state.record = null;
      state.online = null;
      state.error =
        error instanceof Error && error.message === 'catalogMissing'
          ? 'catalogMissing'
          : 'loadFailed';
      return false;
    } finally {
      if (current === run) state.loading = false;
    }
  }
  function rebase(document: Catalog, base: Catalog | null = state.online) {
    if (!state.draft || !base) return;
    paused = true;
    state.draft.base = clone(base);
    state.draft.document = clone(document);
    paused = false;
    persist();
  }
  function mergeOnlineUpdates() {
    if (!state.draft || !state.online || state.external) return;
    const latest = merge(state.draft.base, state.draft.document, state.online);
    const base = clone(state.online);
    // Advance independent fields while retaining the original comparison point
    // for unresolved conflicts, such as a locally reordered group list.
    for (const conflict of latest.conflicts) {
      if (conflict.path.length === 0) return;
      assign(base, conflict.path, conflict.base);
    }
    rebase(latest.document, base);
  }
  function finishPublication(catalog: Catalog) {
    if (!state.draft) return;
    rebase(catalog, catalog);
    state.draft.ui.groupRenames = {};
    state.draft.ui.resourceRenames = {};
    state.draft.ui.featureRenames = {};
  }
  async function checkPublication() {
    const submitted = unconfirmedCatalog;
    if (!submitted || state.publicationCheck === 'checking') return false;
    const current = run;
    state.publicationCheck = 'checking';
    const loaded = await refresh();
    if (run !== current || !state.draft) return false;
    if (!loaded || !state.online) {
      state.error = '';
      state.publicationCheck = 'unknown';
      return false;
    }
    state.publicationCheck = '';
    unconfirmedCatalog = undefined;
    if (!equal(state.online, submitted)) {
      state.draft.ui.tab = 'diff';
      state.error = 'publicationDifferent';
      return false;
    }
    finishPublication(state.online);
    return true;
  }
  async function publish() {
    if (
      !canEdit.value ||
      state.storageError ||
      state.draft?.ui.buffer ||
      state.draft?.ui.resourceEditor ||
      state.draft?.ui.groupEditor ||
      !state.draft ||
      !(await refresh())
    )
      return false;
    if (conflicts.value.length > 0) {
      state.draft.ui.tab = 'diff';
      return false;
    }
    if (onlineChanged.value && merged.value) rebase(merged.value.document);
    if (problems.value.some((problem) => !problem.warning)) {
      state.draft.ui.tab = 'diff';
      state.error = 'validationFailed';
      return false;
    }
    if (pending.value.length === 0) return false;
    persist();
    if (state.storageError || state.external) return false;
    const current = run;
    const submitted = clone(normalizeCatalog(state.draft.document));
    state.publishing = true;
    try {
      const renames = pendingResourceRenames(
        state.draft.base,
        state.draft.document,
        state.draft.ui.resourceRenames,
        state.draft.ui.featureRenames,
      );
      const patch = buildMetadataPatch(
        state.record?.rawCatalog ?? state.draft.base,
        submitted,
        {
          ...(state.record?.revision
            ? { expected_revision: state.record.revision }
            : {}),
          ...(state.record?.revisions
            ? { expected_revisions: state.record.revisions }
            : {}),
          group_renames: pendingGroupRenames(
            state.draft.base,
            state.draft.document,
            state.draft.ui.groupRenames,
          ),
          resource_renames: renames.resources,
          feature_renames: renames.features,
        },
      );
      const response = await publishSystemMetadata(patch);
      if (current !== run) return false;
      const decoded = decodeMetadataRecord(response);
      state.record = decoded;
      state.online = clone(decoded.value);
      state.fetchedAt = Date.now();
      finishPublication(decoded.value);
      return true;
    } catch (error) {
      if (current === run) {
        if (error instanceof VerificationCancelled) return false;
        if (isTransportFailure(error)) {
          unconfirmedCatalog = submitted;
          if (await checkPublication()) return 'matched' as const;
          if (current === run && state.error === 'publicationDifferent')
            showRequestErrorToast(error);
          return false;
        }
        showRequestErrorToast(error);
        const refreshed = await refresh();
        if (current === run && state.draft) {
          state.draft.ui.tab = 'diff';
          if (refreshed) {
            const candidate = merged.value?.document ?? state.draft.document;
            state.error =
              menuPathConflicts(candidate).size > 0
                ? 'duplicateMenuPath'
                : 'submitFailed';
          }
        }
      }
      return false;
    } finally {
      if (current === run) state.publishing = false;
    }
  }
  function exportDraft() {
    let raw = '';
    if (state.draft) raw = JSON.stringify(state.draft, null, 2);
    else if (repository) raw = repository.raw() ?? '';
    const url = URL.createObjectURL(
      new Blob([raw], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'metadata-draft.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function receiveStorage(event: StorageEvent) {
    if (
      !state.external &&
      (event.key === null || event.key === storageEventKey) &&
      repository?.changed()
    )
      state.external = true;
  }
  function checkStorage() {
    if (state.ready && !state.external && repository?.changed())
      state.external = true;
  }
  watch(() => state.draft, persist, { deep: true, flush: 'sync' });
  watch([owner, canReadDeveloper], initialize, {
    immediate: true,
    flush: 'sync',
  });
  window.addEventListener('storage', receiveStorage);
  window.addEventListener('focus', checkStorage);
  onBeforeUnmount(() => {
    run++;
    window.removeEventListener('storage', receiveStorage);
    window.removeEventListener('focus', checkStorage);
  });
  async function discard() {
    if (!state.online || !state.draft || !canEdit.value) return;
    rebase(state.online);
    state.draft.ui.groupRenames = {};
    state.draft.ui.resourceRenames = {};
    state.draft.ui.featureRenames = {};
    state.draft.ui.buffer = null;
    state.draft.ui.resourceEditor = null;
    await nextTick();
  }
  return {
    state,
    canEdit,
    canReadDeveloper,
    changes,
    pending,
    problems,
    conflicts,
    onlineChanged,
    persist,
    refresh,
    publish,
    checkPublication,
    rebase,
    mergeOnlineUpdates,
    exportDraft,
    initialize,
    discard,
  };
}
