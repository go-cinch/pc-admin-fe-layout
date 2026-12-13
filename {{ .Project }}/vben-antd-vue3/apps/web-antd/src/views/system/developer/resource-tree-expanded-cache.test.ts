import type { ResourceNode } from '#/api/system';

import { describe, expect, it } from 'vitest';

import {
  mergeScopeExpanded,
  readScopeExpandedCache,
  remapScopeExpandedCache,
  resolveScopeExpanded,
  topLevelDirectoryKeys,
  writeScopeExpandedCache,
} from './resource-tree-expanded-cache';

function createMemoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

const sampleResources: Record<string, ResourceNode> = {
  'admin:default': { kind: 'directory', sort: 0 },
  'admin:high-risk': { kind: 'directory', sort: 1 },
  'admin:high-risk:permission-admin': {
    kind: 'directory',
    parent: 'admin:high-risk',
    sort: 0,
  },
  'admin:system': { kind: 'directory', sort: 2 },
  'admin:system:user': {
    kind: 'resource',
    parent: 'admin:system',
    sort: 0,
  },
  'h5:default': { kind: 'directory', sort: 0 },
  'h5:high-risk': { kind: 'directory', sort: 1 },
  'h5:high-risk:permission-admin': {
    kind: 'directory',
    parent: 'h5:high-risk',
    sort: 0,
  },
};

describe('resource-tree-expanded-cache', () => {
  it('defaults to expanding only top-level directories and keeping nested subdirectories closed', () => {
    expect(topLevelDirectoryKeys(sampleResources, 'admin')).toEqual([
      'admin:default',
      'admin:high-risk',
      'admin:system',
    ]);
    expect(topLevelDirectoryKeys(sampleResources, 'h5')).toEqual([
      'h5:default',
      'h5:high-risk',
    ]);

    const first = resolveScopeExpanded({}, sampleResources, 'admin');
    expect(first).toEqual({
      hit: false,
      keys: ['admin:default', 'admin:high-risk', 'admin:system'],
    });
    expect(first.keys).not.toContain('admin:high-risk:permission-admin');
  });

  it('prefers cached state on revisit, including custom nested opens and full collapses', () => {
    const store = createMemoryStore();
    writeScopeExpandedCache(store, 'k', {
      admin: ['admin:high-risk', 'admin:high-risk:permission-admin'],
      h5: [],
    });

    const cached = readScopeExpandedCache(store, 'k');
    expect(resolveScopeExpanded(cached, sampleResources, 'admin')).toEqual({
      hit: true,
      keys: ['admin:high-risk', 'admin:high-risk:permission-admin'],
    });
    expect(resolveScopeExpanded(cached, sampleResources, 'h5')).toEqual({
      hit: true,
      keys: [],
    });
  });

  it('preserves other scopes when merging and drops deleted keys from cache', () => {
    const merged = mergeScopeExpanded(
      ['admin:default', 'h5:default'],
      'admin',
      ['admin:system'],
    );
    expect(merged).toEqual(['h5:default', 'admin:system']);

    const resolved = resolveScopeExpanded(
      { admin: ['admin:default', 'admin:removed', 'admin:system:user'] },
      sampleResources,
      'admin',
    );
    expect(resolved).toEqual({ hit: true, keys: ['admin:default'] });
  });

  it('remaps renamed directory keys across scopes', () => {
    expect(
      remapScopeExpandedCache(
        {
          admin: ['admin:old-dir', 'admin:system'],
          h5: ['h5:default'],
        },
        { 'admin:old-dir': 'admin:new-dir' },
      ),
    ).toEqual({
      admin: ['admin:new-dir', 'admin:system'],
      h5: ['h5:default'],
    });
  });
});
