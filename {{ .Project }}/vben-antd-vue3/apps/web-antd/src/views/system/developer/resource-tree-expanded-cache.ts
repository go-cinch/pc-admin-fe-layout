import type { ResourceNode } from '#/api/system';

import { userCache } from '@vben/utils/cache';

export type ScopeExpandedCache = Record<string, string[]>;

type CacheStore = {
  getItem: (key: string) => null | string;
  setItem: (key: string, value: string) => void;
};

export function expandedCacheKey(owner: string): string {
  return `catalog-resource-expanded/${owner}`;
}

export function getUserExpandedCacheStore(): CacheStore {
  const cache = userCache.current();
  return {
    getItem: (key) => cache.getItem(key),
    setItem: (key, value) => cache.setItem(key, value, true),
  };
}

export function topLevelDirectoryKeys(
  resources: Record<string, ResourceNode>,
  scope: string,
): string[] {
  const prefix = `${scope}:`;
  return Object.entries(resources)
    .filter(
      ([key, node]) =>
        key.startsWith(prefix) && node.kind === 'directory' && !node.parent,
    )
    .map(([key]) => key);
}

export function readScopeExpandedCache(
  store: Pick<CacheStore, 'getItem'>,
  key: string,
): ScopeExpandedCache {
  try {
    const raw = store.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {};
    const result: ScopeExpandedCache = {};
    for (const [scope, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (Array.isArray(value)) {
        result[scope] = [
          ...new Set(value.filter((item): item is string => typeof item === 'string')),
        ];
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writeScopeExpandedCache(
  store: Pick<CacheStore, 'setItem'>,
  key: string,
  cache: ScopeExpandedCache,
): void {
  try {
    store.setItem(key, JSON.stringify(cache));
  } catch {
    /* ignore storage quota or security errors */
  }
}

export function resolveScopeExpanded(
  cache: ScopeExpandedCache,
  resources: Record<string, ResourceNode>,
  scope: string,
): { hit: boolean; keys: string[] } {
  const prefix = `${scope}:`;
  if (Object.prototype.hasOwnProperty.call(cache, scope)) {
    const saved = cache[scope] ?? [];
    return {
      hit: true,
      keys: [
        ...new Set(
          saved.filter(
            (key) =>
              key.startsWith(prefix) && resources[key]?.kind === 'directory',
          ),
        ),
      ],
    };
  }
  return {
    hit: false,
    keys: topLevelDirectoryKeys(resources, scope),
  };
}

export function mergeScopeExpanded(
  expanded: string[],
  scope: string,
  nextScopeKeys: string[],
): string[] {
  const prefix = `${scope}:`;
  const others = expanded.filter((key) => !key.startsWith(prefix));
  const scoped = nextScopeKeys.filter((key) => key.startsWith(prefix));
  return [...new Set([...others, ...scoped])];
}

export function remapScopeExpandedCache(
  cache: ScopeExpandedCache,
  resourceKeys: Record<string, string>,
): ScopeExpandedCache {
  const next: ScopeExpandedCache = {};
  for (const [scope, keys] of Object.entries(cache)) {
    next[scope] = [...new Set(keys.map((id) => resourceKeys[id] ?? id))];
  }
  return next;
}
