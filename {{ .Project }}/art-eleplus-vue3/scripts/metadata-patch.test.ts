import assert from 'node:assert/strict'
import test from 'node:test'
import type { Catalog } from '../src/views/system/developer/catalog-model'
import {
  buildMetadataPatch,
  buildObjectMergePatch
} from '../src/views/system/developer/metadata-patch'

function sampleCatalog(): Catalog {
  return {
    schema_version: 2,
    default_locale: 'zh-CN',
    scopes: [
      { key: 'admin', enabled: true },
      { key: 'h5', enabled: false }
    ],
    group_order: ['admin:group:system'],
    group_defaults: { 'admin:group:default': true },
    operations: ['read', 'create', 'update', 'delete'],
    locales: [
      { tag: 'zh-CN', name: '中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true }
    ],
    messages: {
      'zh-CN': { frontend: { resources: { 'admin:system': '系统' } } },
      'en-US': { frontend: { resources: { 'admin:system': 'System' } } }
    },
    resource_catalog: {
      resources: {
        'admin:system': { kind: 'directory', sort: 0 },
        'admin:system:user': {
          kind: 'resource',
          parent: 'admin:system',
          sort: 0,
          operations: {
            read: { entry_keys: [], button_keys: ['admin:system:user:query'] }
          }
        }
      },
      buttons: {
        'admin:system:user:query': {
          btn: ['admin:btn:system:user:query'],
          http: [{ method: 'GET', path: '/user' }],
          grpc: []
        }
      }
    }
  }
}

test('buildObjectMergePatch computes recursive RFC 7396 diffs with null tombstones', () => {
  const patch = buildObjectMergePatch(
    { a: 1, b: { keep: 'x', drop: 'y', change: 'old' }, removed: true },
    { a: 1, b: { keep: 'x', change: 'new', added: 2 }, fresh: 'ok' }
  )
  assert.deepEqual(patch, {
    removed: null,
    b: { drop: null, change: 'new', added: 2 },
    fresh: 'ok'
  })
})

test('buildMetadataPatch produces empty payload when unchanged and minimal patch when edited', () => {
  const base = sampleCatalog()
  assert.deepEqual(buildMetadataPatch(base, structuredClone(base)), {})

  const next = structuredClone(base)
  next.scopes[1]!.enabled = true
  next.group_defaults = { 'admin:group:extra': true }
  next.resource_catalog.resources['admin:system:user']!.frontend_visible = false
  delete next.resource_catalog.buttons['admin:system:user:query']
  ;(next.messages['en-US']!.frontend as any).resources['admin:system'] = 'System Admin'

  const patch = buildMetadataPatch(base, next, {
    expected_revisions: { core: 3, scopes: { admin: 2 }, locales: { 'en-US': 1 } },
    resource_renames: { 'admin:old': 'admin:new' }
  })

  assert.deepEqual(patch, {
    expected_revisions: { core: 3, scopes: { admin: 2 }, locales: { 'en-US': 1 } },
    scopes: [
      { key: 'admin', enabled: true },
      { key: 'h5', enabled: true }
    ],
    group_defaults_patch: {
      'admin:group:default': null,
      'admin:group:extra': true
    },
    resource_catalog_patch: {
      resources: {
        'admin:system:user': next.resource_catalog.resources['admin:system:user']
      },
      buttons: {
        'admin:system:user:query': null
      }
    },
    messages_patch: {
      'en-US': {
        frontend: {
          resources: {
            'admin:system': 'System Admin'
          }
        }
      }
    },
    resource_renames: { 'admin:old': 'admin:new' }
  })
})
