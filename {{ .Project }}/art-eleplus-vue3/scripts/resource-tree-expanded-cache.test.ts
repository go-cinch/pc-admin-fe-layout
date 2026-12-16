import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mergeScopeExpanded,
  readScopeExpandedCache,
  remapScopeExpandedCache,
  resolveScopeExpanded,
  topLevelDirectoryKeys,
  writeScopeExpandedCache,
  type ResourceNodeLike
} from '../src/views/system/developer/resource-tree-expanded-cache'

const resources: Record<string, ResourceNodeLike> = {
  'admin:system': { kind: 'directory', order: 1, parent: '' },
  'admin:system:nested': { kind: 'directory', order: 1, parent: 'admin:system' },
  'admin:system:user': { kind: 'resource', order: 2, parent: 'admin:system' },
  'admin:audit': { kind: 'directory', order: 2, parent: '' },
  'h5:home': { kind: 'directory', order: 1, parent: '' }
}

test('defaults to top-level directories only and keeps level-2 closed on cache miss', () => {
  assert.deepEqual(topLevelDirectoryKeys(resources, 'admin'), ['admin:system', 'admin:audit'])
  assert.deepEqual(resolveScopeExpanded({}, resources, 'admin'), {
    hit: false,
    keys: ['admin:system', 'admin:audit']
  })
})

test('prioritizes cached per-scope keys including explicit empty collapse and prunes stale keys', () => {
  const map = new Map<string, string>()
  const store = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    }
  }
  writeScopeExpandedCache(store, 'k', {
    admin: ['admin:system:nested', 'admin:deleted', 'admin:system:user'],
    h5: []
  })
  const cache = readScopeExpandedCache(store, 'k')
  assert.deepEqual(resolveScopeExpanded(cache, resources, 'admin'), {
    hit: true,
    keys: ['admin:system:nested']
  })
  assert.deepEqual(resolveScopeExpanded(cache, resources, 'h5'), {
    hit: true,
    keys: []
  })
})

test('merges scoped keys without affecting other scopes and remaps renamed directories', () => {
  assert.deepEqual(
    mergeScopeExpanded(['admin:system', 'h5:home'], 'admin', ['admin:audit']),
    ['h5:home', 'admin:audit']
  )
  assert.deepEqual(
    remapScopeExpandedCache({ admin: ['admin:system'] }, { 'admin:system': 'admin:core' }),
    { admin: ['admin:core'] }
  )
})
