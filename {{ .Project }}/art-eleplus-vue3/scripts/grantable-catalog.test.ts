import assert from 'node:assert/strict'
import test from 'node:test'
import type { PermissionCatalog } from '../src/api/permission-catalog'
import { filterGrantablePermissionCatalog } from '../src/views/system/components/grantable-catalog'

function sampleCatalog(): PermissionCatalog {
  return {
    schema_version: 2,
    default_locale: 'zh-CN',
    scopes: ['admin', 'h5'],
    enabled_scopes: ['admin'],
    operations: ['read', 'create', 'update', 'delete'],
    locales: [
      { tag: 'zh-CN', name: '中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true }
    ],
    messages: {},
    resource_catalog: {
      resources: {
        'admin:system': { kind: 'directory', sort: 0 },
        'admin:system:user': {
          kind: 'resource',
          parent: 'admin:system',
          sort: 0,
          operations: {
            read: { entry_keys: [], button_keys: ['admin:system:user:query'] },
            delete: { entry_keys: [], button_keys: ['admin:system:user:delete'] }
          }
        },
        'admin:system:role': {
          kind: 'resource',
          parent: 'admin:system',
          sort: 1,
          operations: {
            read: { entry_keys: [], button_keys: ['admin:system:role:query'] }
          }
        },
        'h5:home': { kind: 'directory', sort: 0 },
        'h5:home:feed': {
          kind: 'resource',
          parent: 'h5:home',
          sort: 0,
          operations: {
            read: { entry_keys: [], button_keys: ['h5:home:feed:view'] }
          }
        }
      },
      buttons: {
        'admin:system:user:query': { btn: [], http: [], grpc: [] },
        'admin:system:user:delete': { btn: [], http: [], grpc: [] },
        'admin:system:role:query': { btn: [], http: [], grpc: [] },
        'h5:home:feed:view': { btn: [], http: [], grpc: [] }
      }
    },
    grantable: {
      super: false,
      catalog_admin_scopes: [],
      bindings: [
        {
          scope: 'admin',
          resource_key: 'admin:system:user',
          operation: 'read',
          feature_keys: ['admin:system:user:query']
        }
      ]
    }
  }
}

test('assignment mode hides ungrantable resources and disabled scopes while keeping bound items', () => {
  const filtered = filterGrantablePermissionCatalog(sampleCatalog(), {
    mode: 'assignment',
    keepBindings: [
      {
        scope: 'admin',
        resource_key: 'admin:system:role',
        operation: 'read',
        feature_keys: ['admin:system:role:query']
      }
    ]
  })
  assert.deepEqual(filtered.scopes, ['admin'])
  assert.deepEqual(filtered.enabled_scopes, ['admin'])
  assert.ok(filtered.resource_catalog.resources['admin:system:user'])
  assert.ok(filtered.resource_catalog.resources['admin:system:role'])
  assert.equal(filtered.resource_catalog.resources['h5:home:feed'], undefined)
  assert.deepEqual(
    Object.keys(filtered.resource_catalog.resources['admin:system:user']!.operations ?? {}),
    ['read']
  )
})

test('definition mode retains catalog admin scopes and honors super grantable', () => {
  const catalog = sampleCatalog()
  const scoped = filterGrantablePermissionCatalog(catalog, { mode: 'definition' })
  assert.deepEqual(
    Object.keys(scoped.resource_catalog.resources['admin:system:user']!.operations ?? {}),
    ['read']
  )
  assert.equal(scoped.resource_catalog.resources['admin:system:role'], undefined)

  catalog.grantable = { super: false, catalog_admin_scopes: ['admin'], bindings: [] }
  const scopeAdmin = filterGrantablePermissionCatalog(catalog, { mode: 'definition' })
  assert.ok(scopeAdmin.resource_catalog.resources['admin:system:user']!.operations?.delete)
  assert.ok(scopeAdmin.resource_catalog.resources['admin:system:role'])
  assert.equal(scopeAdmin.resource_catalog.resources['h5:home:feed'], undefined)

  catalog.grantable = { super: true, catalog_admin_scopes: [], bindings: [] }
  const superAdmin = filterGrantablePermissionCatalog(catalog, { mode: 'definition' })
  assert.equal(superAdmin, catalog)
})
