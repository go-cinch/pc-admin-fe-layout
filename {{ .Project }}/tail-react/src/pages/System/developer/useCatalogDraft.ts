import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSystemMetadata,
  publishSystemMetadata,
  type MetadataRecord,
  type MetadataScopeAccess,
} from "@/api/system";
import { ApiError } from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import {
  assign,
  clone,
  differences,
  enabledScopes,
  initialUI,
  isCatalog,
  merge,
  normalizeCatalog,
  scopeKeys,
  validate,
  type Catalog,
  type Draft,
} from "./catalog-model";
import { DraftStorage } from "./draft-storage";
import { buildMetadataPatch } from "./metadata-patch";
import { pendingGroupRenames } from "../components/action-group-model";
import { pendingResourceRenames } from "./resource-renames";
import {
  expandedCacheKey,
  mergeScopeExpanded,
  readScopeExpandedCache,
  resolveScopeExpanded,
  writeScopeExpandedCache,
} from "./resource-tree-expanded-cache";

export default function useCatalogDraft() {
  const auth = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [online, setOnline] = useState<Catalog | null>(null);
  const [scopeAccess, setScopeAccess] = useState<MetadataScopeAccess>();
  const [fetchedAt, setFetchedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const generation = useRef(0);
  const refreshFlight = useRef<{
    run: number;
    merge: boolean;
    promise: Promise<Catalog | null>;
  } | null>(null);
  const [external, setExternal] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const repository = useRef<DraftStorage | null>(null);
  const current = useRef<Draft | null>(null);
  const record = useRef<MetadataRecord | null>(null);
  const canRead = auth.canMenu("/system/developer");
  const canCompare =
    canRead && auth.canButton("system.developer.compare-online");
  const canRefresh = canRead && auth.canButton("system.developer.refresh");
  const canWrite =
    canRead &&
    auth.canButton("system.developer.publish") &&
    !external &&
    !publishing;
  const canEdit = canWrite && !loading;

  const fetchOnline = async (
    run = generation.current,
    isCurrent: () => boolean = () => run === generation.current,
  ) => {
    const value = await getSystemMetadata();
    if (!value || !isCatalog(value.value)) throw new Error("catalogMissing");
    if (!isCurrent()) throw new Error("staleRequest");
    record.current = value;
    setScopeAccess(value.scope_access);
    const normalized = normalizeCatalog(value.value);
    setOnline(normalized);
    setFetchedAt(Date.now());
    return normalized;
  };

  const initialize = useCallback(async () => {
    const run = ++generation.current;
    current.current = null;
    record.current = null;
    setDraft(null);
    setOnline(null);
    setScopeAccess(undefined);
    setFetchedAt(0);
    repository.current = null;
    if (!canRead || !auth.user) return;
    setLoading(true);
    setPublishing(false);
    setError("");
    setExternal(false);
    setStorageError(false);
    try {
      const owner = encodeURIComponent(
        `${location.origin}|${import.meta.env.VITE_GLOB_AUTH_API_URL ?? "/api/auth"}|${auth.user.id}`,
      );
      const key = `metadata-draft/${owner}`;
      let restored: Draft | null = null;
      try {
        const storage = new DraftStorage(localStorage, key);
        repository.current = storage;
        restored = storage.load();
      } catch {
        setStorageError(true);
        setError("storageFailed");
      }
      const value = await fetchOnline(run);
      if (run !== generation.current) return;
      const defaultScope =
        enabledScopes(value)[0] ?? scopeKeys(value)[0] ?? "admin";
      const next: Draft = restored ?? {
        version: 1,
        owner: crypto.randomUUID(),
        sequence: 0,
        savedAt: Date.now(),
        base: clone(value),
        document: clone(value),
        ui: { ...initialUI(), scope: defaultScope },
      };
      if (!restored) {
        next.ui.resource = value.resource_catalog.resources["admin:system:user"]
          ? "admin:system:user"
          : "";
      }
      const enabled = enabledScopes(next.document);
      if (enabled.length && !enabled.includes(next.ui.scope)) {
        next.ui.scope = enabled[0]!;
      }
      const cacheKey = expandedCacheKey(auth.user.id);
      const expandedCache = readScopeExpandedCache(localStorage, cacheKey);
      const activeScope = next.ui.scope || defaultScope;
      const resolvedScope = resolveScopeExpanded(
        expandedCache,
        next.document.resource_catalog.resources,
        activeScope,
      );
      next.ui.expanded = mergeScopeExpanded(
        next.ui.expanded,
        activeScope,
        resolvedScope.keys,
      );
      if (!resolvedScope.hit) {
        writeScopeExpandedCache(localStorage, cacheKey, {
          ...expandedCache,
          [activeScope]: resolvedScope.keys,
        });
      }
      if (
        restored &&
        !restored.ui.resourceEditor &&
        !restored.ui.groupEditor &&
        !restored.ui.buffer
      ) {
        const result = merge(restored.base, restored.document, value);
        const base = clone(value);
        for (const conflict of result.conflicts)
          assign(base, conflict.path, conflict.base);
        next.base = base;
        next.document = result.document;
      }
      current.current = next;
      setDraft(next);
    } catch (cause) {
      if (run === generation.current)
        setError(cause instanceof Error ? cause.message : "loadFailed");
    } finally {
      if (run === generation.current) setLoading(false);
    }
  }, [auth.user?.id, canRead]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void initialize();
    return () => {
      generation.current++;
      current.current = null;
    };
  }, [initialize]);

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (
        (event.key === null || event.key === repository.current?.key) &&
        repository.current?.changed()
      )
        setExternal(true);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  function persist(value: Draft) {
    try {
      if (!repository.current) throw new Error("storageFailed");
      repository.current.save(value);
      setStorageError(false);
      setError("");
      return true;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "storageFailed";
      setStorageError(true);
      setError(message);
      if (message === "LOCAL_DRAFT_CHANGED") setExternal(true);
      return false;
    }
  }

  function applyUpdate(
    transform: (draft: Draft) => void,
    allowWrite: boolean,
  ) {
    if (!current.current) return;
    const next = clone(current.current);
    try {
      transform(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "invalid");
      return;
    }
    if (!allowWrite) {
      if (
        differences(current.current.document, next.document).length ||
        JSON.stringify(next.ui.resourceEditor) !==
          JSON.stringify(current.current.ui.resourceEditor) ||
        JSON.stringify(next.ui.groupEditor) !==
          JSON.stringify(current.current.ui.groupEditor) ||
        JSON.stringify(next.ui.buffer) !==
          JSON.stringify(current.current.ui.buffer)
      )
        return;
      current.current = next;
      setDraft(next);
      return;
    }
    next.sequence++;
    next.savedAt = Date.now();
    current.current = next;
    setDraft(next);
    persist(next);
  }

  function update(transform: (draft: Draft) => void) {
    applyUpdate(transform, canEdit);
  }

  async function refresh(options?: { merge?: boolean }) {
    const run = generation.current;
    if (refreshFlight.current && refreshFlight.current.run === run) {
      if (options?.merge) refreshFlight.current.merge = true;
      return refreshFlight.current.promise;
    }
    const flight = {
      run,
      merge: Boolean(options?.merge),
      promise: Promise.resolve<Catalog | null>(null),
    };
    const isCurrent = () =>
      run === generation.current && refreshFlight.current === flight;
    setLoading(true);
    flight.promise = (async () => {
      try {
        const latest = await fetchOnline(run, isCurrent);
        if (!isCurrent()) return null;
        if (latest && flight.merge) mergeOnlineUpdates(latest);
        return latest;
      } catch {
        if (isCurrent()) setError("loadFailed");
        return null;
      } finally {
        if (isCurrent()) {
          refreshFlight.current = null;
          setLoading(false);
        }
      }
    })();
    refreshFlight.current = flight;
    return flight.promise;
  }

  async function preparePublish() {
    if (
      !canEdit ||
      storageError ||
      !current.current ||
      current.current.ui.resourceEditor ||
      current.current.ui.groupEditor ||
      current.current.ui.buffer
    )
      return false;
    const run = generation.current;
    setLoading(true);
    setError("");
    try {
      const latest = await fetchOnline(run);
      if (run !== generation.current || !current.current) return false;
      const value = current.current;
      const candidate = merge(value.base, value.document, latest);
      if (candidate.conflicts.length) {
        setError("conflicts");
        return false;
      }
      if (validate(candidate.document).some((problem) => !problem.warning)) {
        setError("validationFailed");
        return false;
      }
      if (!differences(latest, candidate.document).length) {
        setError("noChanges");
        return false;
      }
      return true;
    } catch (cause) {
      if (run === generation.current)
        setError(cause instanceof Error ? cause.message : "loadFailed");
      return false;
    } finally {
      if (run === generation.current) setLoading(false);
    }
  }

  async function publish() {
    if (
      !canEdit ||
      storageError ||
      !current.current ||
      current.current.ui.resourceEditor ||
      current.current.ui.groupEditor ||
      current.current.ui.buffer
    )
      return false;
    const run = generation.current;
    setPublishing(true);
    setError("");
    try {
      if (!persist(current.current)) return false;
      const latest = await fetchOnline();
      if (run !== generation.current || !current.current) return false;
      const value = current.current;
      const merged = merge(value.base, value.document, latest);
      if (merged.conflicts.length) {
        setError("conflicts");
        return false;
      }
      if (validate(merged.document).some((issue) => !issue.warning))
        throw new Error("validationFailed");
      if (!differences(latest, merged.document).length)
        throw new Error("noChanges");
      const renames = pendingResourceRenames(
        value.base,
        merged.document,
        value.ui.resourceRenames,
        value.ui.featureRenames,
      );
      const patch = buildMetadataPatch(
        latest,
        normalizeCatalog(merged.document),
        {
          expected_revisions: record.current?.revisions,
          group_renames: pendingGroupRenames(
            value.base,
            merged.document,
            value.ui.groupRenames,
          ),
          resource_renames: renames.resources,
          feature_renames: renames.features,
        },
      );
      const result = await publishSystemMetadata(patch);
      if (run !== generation.current) return false;
      if (!isCatalog(result.value)) throw new Error("submitFailed");
      record.current = result;
      setScopeAccess(result.scope_access);
      const normalized = normalizeCatalog(result.value);
      const next: Draft = {
        ...value,
        base: clone(normalized),
        document: clone(normalized),
        sequence: value.sequence + 1,
        savedAt: Date.now(),
        ui: {
          ...value.ui,
          groupRenames: {},
          resourceRenames: {},
          featureRenames: {},
        },
      };
      current.current = next;
      setDraft(next);
      setOnline(clone(normalized));
      persist(next);
      await auth.reloadUser();
      return true;
    } catch (cause) {
      if (run === generation.current) {
        if (
          cause instanceof ApiError &&
          cause.status === 409 &&
          cause.data.error_code === "METADATA_VERSION_CONFLICT"
        ) {
          setError("conflicts");
          void fetchOnline(run).catch(() => {});
        } else {
          setError(
            cause instanceof ApiError || !(cause instanceof Error)
              ? "submitFailed"
              : cause.message,
          );
        }
      }
      return false;
    } finally {
      if (run === generation.current) setPublishing(false);
    }
  }

  function rebase(document: Catalog, base: Catalog | null = online) {
    if (!current.current || !base) return;
    applyUpdate((d) => {
      d.base = clone(base);
      d.document = clone(document);
    }, canWrite);
  }

  function mergeOnlineUpdates(latest: Catalog | null = online) {
    if (!current.current || !latest || external) return;
    const result = merge(
      current.current.base,
      current.current.document,
      latest,
    );
    const base = clone(latest);
    for (const conflict of result.conflicts) {
      if (!conflict.path.length) return;
      assign(base, conflict.path, conflict.base);
    }
    rebase(result.document, base);
  }

  function discard() {
    if (!online || !canEdit) return;
    update((d) => {
      d.base = clone(online);
      d.document = clone(online);
      d.ui.groupRenames = {};
      d.ui.resourceRenames = {};
      d.ui.featureRenames = {};
      d.ui.buffer = null;
      d.ui.resourceEditor = null;
      d.ui.groupEditor = null;
    });
  }

  return {
    draft,
    online,
    scopeAccess,
    fetchedAt,
    loading,
    error,
    setError,
    external,
    storageError,
    publishing,
    canRead,
    canEdit,
    canCompare,
    canRefresh,
    initialize,
    update,
    persist: () => (current.current ? persist(current.current) : false),
    rebase,
    mergeOnlineUpdates,
    discard,
    refresh,
    preparePublish,
    publish,
    changes: draft && online ? differences(online, draft.document) : [],
    pending: draft ? differences(draft.base, draft.document) : [],
    conflicts:
      draft && online
        ? merge(draft.base, draft.document, online).conflicts
        : [],
    problems: draft ? validate(draft.document) : [],
  };
}
