/* oxlint-disable react/set-state-in-effect -- Hydrate and reset local request state when the authenticated owner changes. */
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { API_BASE, request } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { refreshCatalog } from '@/features/permissions/catalog-context';
import { pendingGroupRenames } from '@/features/permissions/action-group-model';
import type { MetadataRecord, MetadataScopeAccess } from '@/features/permissions/types';
import {
  assign,
  at,
  clone,
  differences,
  enabledScopes,
  initialUI,
  isCatalog,
  merge,
  normalizeCatalog,
  validate,
  type Catalog,
  type Draft
} from './catalog-model';
import { DraftStorage } from './draft-storage';
import { buildMetadataPatch } from './metadata-patch';
import { pendingResourceRenames } from './resource-renames';
import {
  expandedCacheKey,
  mergeScopeExpanded,
  readScopeExpandedCache,
  resolveScopeExpanded,
  writeScopeExpandedCache
} from './resource-tree-expanded-cache';

export function useCatalogDraft() {
  const auth = useAuth();
  const { pick } = useLocale();
  const permission = auth.user?.permission;
  const userID = auth.user?.id;
  const canRead = !!permission?.menus.includes('/system/developer');
  const canPublish = !!permission?.btns.includes('admin:btn:system:developer:publish');
  const [draft, setDraft] = useState<Draft>();
  const [online, setOnline] = useState<Catalog>();
  const [scopeAccess, setScopeAccess] = useState<MetadataScopeAccess>();
  const [fetchedAt, setFetchedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [external, setExternal] = useState(false);
  const repository = useRef<DraftStorage>(undefined);
  const readVersion = useRef(0);
  const current = useRef<Draft>(undefined);
  const writer = useRef('');
  const generation = useRef(0);

  const fetchOnline = useCallback(async () => {
    const item = await request<MetadataRecord>('/metadata', { method: 'GET' });
    if (!item || !isCatalog(item.value)) throw new Error('catalogMissing');
    return {
      raw: clone(item.value),
      value: normalizeCatalog(item.value),
      revision: item.revision,
      revisions: item.revisions,
      scopeAccess: item.scope_access
    };
  }, []);

  const persist = useCallback(
    (next: Draft) => {
      current.current = next;
      setDraft(next);
      if (!canPublish || external || !repository.current) return;
      try {
        next.savedAt = Date.now();
        next.owner = writer.current;
        next.sequence++;
        repository.current.save(next);
        setStorageError(false);
      } catch (err) {
        setStorageError(true);
        if (err instanceof Error && err.message === 'LOCAL_DRAFT_CHANGED') setExternal(true);
      }
    },
    [canPublish, external]
  );

  const initialize = useCallback(async () => {
    const run = ++generation.current;
    setPublishing(false);
    setDraft(undefined);
    current.current = undefined;
    setOnline(undefined);
    setScopeAccess(undefined);
    setError('');
    setExternal(false);
    setStorageError(false);
    repository.current = undefined;
    setLoading(false);
    if (!userID || !canRead) return;
    setLoading(true);
    writer.current ||= crypto.randomUUID();
    try {
      const ownerKey = encodeURIComponent(`${location.origin}|${API_BASE}|${userID}`);
      const key = `metadata-draft/${ownerKey}`;
      let saved: Draft | null = null;
      try {
        repository.current = new DraftStorage(localStorage, key);
        saved = repository.current.load();
      } catch {
        // Preserve unreadable drafts and still allow viewing the online catalog.
        setStorageError(true);
        setExternal(true);
      }
      const { value: latest, scopeAccess: access } = await fetchOnline();
      if (run !== generation.current) return;
      setOnline(latest);
      setScopeAccess(access);
      setFetchedAt(Date.now());
      const firstEnabled = enabledScopes(latest)[0] ?? latest.scopes[0]?.key ?? 'admin';
      const next = saved ?? {
        version: 1,
        owner: writer.current,
        sequence: 0,
        savedAt: 0,
        base: clone(latest),
        document: clone(latest),
        ui: { ...initialUI(), scope: firstEnabled }
      };
      if (!saved) {
        next.ui.resource = latest.resource_catalog.resources['admin:system:user']
          ? 'admin:system:user'
          : '';
      }
      const cacheKey = expandedCacheKey(userID, API_BASE);
      const expandedCache = readScopeExpandedCache(localStorage, cacheKey);
      const activeScope = next.ui.scope || firstEnabled;
      const resolvedScope = resolveScopeExpanded(
        expandedCache,
        next.document.resource_catalog.resources,
        activeScope
      );
      next.ui.expanded = mergeScopeExpanded(next.ui.expanded, activeScope, resolvedScope.keys);
      if (!resolvedScope.hit) {
        writeScopeExpandedCache(localStorage, cacheKey, {
          ...expandedCache,
          [activeScope]: resolvedScope.keys
        });
      }
      if (
        saved &&
        !saved.ui.buffer &&
        !saved.ui.resourceEditor &&
        !saved.ui.groupEditor &&
        differences(saved.base, saved.document).length === 0
      ) {
        next.base = clone(latest);
        next.document = clone(latest);
      }
      current.current = next;
      setDraft(next);
    } catch {
      if (run === generation.current) setError('loadFailed');
    } finally {
      if (run === generation.current) setLoading(false);
    }
  }, [userID, canRead, fetchOnline]);

  useEffect(() => {
    void initialize();
    return () => {
      generation.current++;
    };
  }, [initialize]);

  useEffect(() => {
    const check = () => {
      if (repository.current?.changed()) setExternal(true);
    };
    window.addEventListener('storage', check);
    window.addEventListener('focus', check);
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  const mutate = (action: (value: Draft) => void) => {
    if (!current.current || !canRead || external) return;
    const next = clone(current.current);
    action(next);
    persist(next);
  };

  async function refreshSnapshot() {
    const version = ++readVersion.current;
    const owner = generation.current;
    const currentRead = () => owner === generation.current && version === readVersion.current;
    setLoading(true);
    setError('');
    try {
      const snapshot = await fetchOnline();
      if (!currentRead()) return;
      setOnline(snapshot.value);
      setScopeAccess(snapshot.scopeAccess);
      setFetchedAt(Date.now());
      const local = current.current;
      if (
        local &&
        !external &&
        !storageError &&
        !local.ui.buffer &&
        !local.ui.resourceEditor &&
        !local.ui.groupEditor &&
        !differences(local.base, local.document).length &&
        differences(local.base, snapshot.value).length
      ) {
        persist({ ...local, base: clone(snapshot.value), document: clone(snapshot.value) });
      }
      return snapshot;
    } catch {
      if (currentRead()) setError('loadFailed');
    } finally {
      if (currentRead()) setLoading(false);
    }
  }

  async function refresh() {
    return (await refreshSnapshot())?.value;
  }

  const changes = draft && online ? differences(online, draft.document) : [];
  const pending = draft ? differences(draft.base, draft.document) : [];
  const merged = draft && online ? merge(draft.base, draft.document, online) : undefined;
  const problems = draft ? validate(draft.document) : [];

  async function preparePublish() {
    if (
      !current.current ||
      !canPublish ||
      external ||
      storageError ||
      current.current.ui.buffer ||
      current.current.ui.resourceEditor ||
      current.current.ui.groupEditor
    )
      return;
    const latest = await refreshSnapshot();
    if (!latest || !current.current) return;
    const combined = merge(current.current.base, current.current.document, latest.value);
    if (
      combined.conflicts.length ||
      validate(current.current.document).some((problem) => !problem.warning) ||
      validate(combined.document).some((problem) => !problem.warning)
    ) {
      mutate((draft) => {
        draft.ui.tab = 'diff';
      });
      setError('validationFailed');
      return;
    }
    return latest;
  }

  async function publish() {
    const owner = generation.current;
    const latest = await preparePublish();
    if (!latest || !current.current || owner !== generation.current) return false;
    const next = clone(current.current);
    const combined = merge(next.base, next.document, latest.value);
    const normalizedTarget = normalizeCatalog(combined.document);
    if (!differences(latest.value, normalizedTarget).length) return false;
    // Recheck synchronous persistence immediately before making a remote write.
    try {
      if (!repository.current) return false;
      next.savedAt = Date.now();
      next.owner = writer.current;
      next.sequence++;
      repository.current.save(next);
    } catch (err) {
      setStorageError(true);
      if (err instanceof Error && err.message === 'LOCAL_DRAFT_CHANGED') setExternal(true);
      return false;
    }
    setPublishing(true);
    try {
      const renames = pendingResourceRenames(
        next.base,
        normalizedTarget,
        next.ui.resourceRenames,
        next.ui.featureRenames
      );
      const patch = buildMetadataPatch(latest.value, normalizedTarget, {
        expected_revision: latest.revision,
        expected_revisions: latest.revisions,
        group_renames: pendingGroupRenames(next.base, normalizedTarget, next.ui.groupRenames),
        resource_renames: renames.resources,
        feature_renames: renames.features
      });
      const response = await request<MetadataRecord>('/metadata', {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      if (owner !== generation.current) return false;
      if (!isCatalog(response.value)) throw new Error('Invalid catalog');
      const document = normalizeCatalog(response.value);
      ++readVersion.current;
      setLoading(false);
      setOnline(document);
      if (response.scope_access) setScopeAccess(response.scope_access);
      next.base = clone(document);
      next.document = clone(document);
      next.ui.groupRenames = {};
      next.ui.resourceRenames = {};
      next.ui.featureRenames = {};
      persist(next);
      try {
        await refreshCatalog();
      } catch {
        toast.warning(
          pick(
            'Catalog saved. Reload the page to refresh translations.',
            '目录已保存。翻译未刷新，请重新加载页面。'
          )
        );
      }
      await auth.reload(false, true);
      return true;
    } catch (err) {
      if (owner !== generation.current) return false;
      const failure = err as { status?: number; data?: { error_code?: string } };
      await refresh();
      if (failure.status === 409 && failure.data?.error_code === 'METADATA_VERSION_CONFLICT') {
        setError('submitFailed');
      } else {
        setError('submitFailed');
      }
      mutate((draft) => {
        draft.ui.tab = 'diff';
      });
      return false;
    } finally {
      if (owner === generation.current) setPublishing(false);
    }
  }

  function rebase(latest: Catalog | undefined = online) {
    if (!current.current || !latest || external) return;
    const combined = merge(current.current.base, current.current.document, latest);
    const base = clone(latest);
    for (const conflict of combined.conflicts) {
      if (!conflict.path.length) return;
      assign(base, conflict.path, conflict.base);
    }
    mutate((draft) => {
      draft.base = base;
      draft.document = clone(combined.document);
    });
  }

  function resolve(choices: Array<{ path: string[]; value: unknown }>) {
    if (!online || !current.current) return;
    const latest = online;
    mutate((draft) => {
      for (const { path, value } of choices) {
        assign(draft.document, path, clone(value));
        assign(draft.base, path, clone(at(latest, path)));
      }
    });
  }

  function discard() {
    if (online)
      mutate((draft) => {
        draft.base = clone(online);
        draft.document = clone(online);
        const firstEnabled = enabledScopes(online)[0] ?? online.scopes[0]?.key ?? 'admin';
        draft.ui = { ...initialUI(), scope: firstEnabled };
        const cacheKey = expandedCacheKey(userID ?? '', API_BASE);
        const expandedCache = readScopeExpandedCache(localStorage, cacheKey);
        const activeScope = draft.ui.scope || firstEnabled;
        const resolvedScope = resolveScopeExpanded(
          expandedCache,
          online.resource_catalog.resources,
          activeScope
        );
        draft.ui.expanded = mergeScopeExpanded([], activeScope, resolvedScope.keys);
        if (!resolvedScope.hit) {
          writeScopeExpandedCache(localStorage, cacheKey, {
            ...expandedCache,
            [activeScope]: resolvedScope.keys
          });
        }
      });
  }

  return {
    draft,
    online,
    scopeAccess,
    fetchedAt,
    loading,
    publishing,
    error,
    storageError,
    external,
    canRead,
    canEdit: !!draft && canPublish && !external && !loading && !publishing,
    changes,
    pending,
    problems,
    conflicts: merged?.conflicts ?? [],
    mutate,
    persistCurrent: () => {
      if (current.current) persist(clone(current.current));
    },
    initialize,
    refresh,
    publish,
    preparePublish,
    rebase,
    resolve,
    discard
  };
}
