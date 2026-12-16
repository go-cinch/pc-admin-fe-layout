import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL
    ) {
      const tsUrl = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(tsUrl))) {
        return nextResolve(`${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  }
});

const { filterGrantableCatalog, filterGrantablePermissionCatalog } = await import(
  '../src/features/permissions/grantable-catalog.ts'
);

function fixtureCatalog() {
  return {
    resources: {
      'admin:system': { kind: 'directory', sort: 1 },
      'admin:system:user': {
        kind: 'resource',
        parent: 'admin:system',
        sort: 1,
        entries: { 'admin:menu:system:user': { path: '/system/user' } },
        operations: {
          read: { entry_keys: ['admin:menu:system:user'], button_keys: ['feat:user:read'] },
          update: { entry_keys: [], button_keys: ['feat:user:edit', 'feat:user:lock'] }
        }
      },
      'admin:system:secret': {
        kind: 'resource',
        parent: 'admin:system',
        sort: 2,
        entries: { 'admin:menu:system:secret': { path: '/system/secret' } },
        operations: {
          read: { entry_keys: ['admin:menu:system:secret'], button_keys: [] }
        }
      },
      'admin:empty': { kind: 'directory', sort: 2 },
      'admin:empty:only-entry': {
        kind: 'resource',
        parent: 'admin:empty',
        sort: 1,
        entries: { 'admin:menu:entry': { path: '/entry' } },
        operations: {
          read: { entry_keys: ['admin:menu:entry'], button_keys: [] }
        }
      }
    },
    buttons: {
      'feat:user:read': { btn: ['btn:user:read'], http: [], grpc: [] },
      'feat:user:edit': { btn: ['btn:user:edit'], http: [], grpc: [] },
      'feat:user:lock': { btn: ['btn:user:lock'], http: [], grpc: [] }
    }
  };
}

test('assignment mode prunes non-grantable features, operations, and empty directories', () => {
  const catalog = fixtureCatalog();
  const grantable = {
    super: false,
    catalog_admin_scopes: [],
    bindings: [
      { resource_key: 'admin:system:user', operation: 'read', feature_keys: ['feat:user:read'] },
      { resource_key: 'admin:system:user', operation: 'update', feature_keys: ['feat:user:edit'] },
      { resource_key: 'admin:empty:only-entry', operation: 'read', feature_keys: [] }
    ]
  };
  const filtered = filterGrantableCatalog(catalog, grantable, { mode: 'assignment' });
  assert.ok(filtered.resources['admin:system:user']);
  assert.deepEqual(filtered.resources['admin:system:user'].operations.update.button_keys, [
    'feat:user:edit'
  ]);
  assert.equal(filtered.resources['admin:system:secret'], undefined);
  assert.ok(filtered.resources['admin:empty:only-entry']);
  assert.equal(filtered.resources['admin:system:user'].operations.update.button_keys.includes('feat:user:lock'), false);
});

test('keepBindings preserves already-selected permissions when editing existing records', () => {
  const catalog = fixtureCatalog();
  const grantable = {
    super: false,
    catalog_admin_scopes: [],
    bindings: []
  };
  const filtered = filterGrantableCatalog(catalog, grantable, {
    mode: 'assignment',
    keepBindings: [
      { resource_key: 'admin:system:user', operation: 'update', feature_keys: ['feat:user:lock'] }
    ]
  });
  assert.ok(filtered.resources['admin:system']);
  assert.deepEqual(filtered.resources['admin:system:user'].operations.update.button_keys, [
    'feat:user:lock'
  ]);
  assert.equal(filtered.resources['admin:system:user'].operations.read, undefined);
});

test('definition mode lets catalog_admin_scopes see full scope even without holding grants', () => {
  const catalog = fixtureCatalog();
  const grantable = {
    super: false,
    catalog_admin_scopes: ['admin'],
    bindings: []
  };
  const inAssignment = filterGrantableCatalog(catalog, grantable, { mode: 'assignment' });
  assert.deepEqual(Object.keys(inAssignment.resources), []);

  const inDefinition = filterGrantableCatalog(catalog, grantable, { mode: 'definition' });
  assert.ok(inDefinition.resources['admin:system:secret']);
  assert.ok(inDefinition.buttons['feat:user:lock']);
});

test('filterGrantablePermissionCatalog narrows scopes to those with remaining resources', () => {
  const full = {
    scopes: ['admin', 'app'],
    enabled_scopes: ['admin', 'app'],
    operations: ['read', 'create', 'update', 'delete'],
    resource_catalog: fixtureCatalog(),
    grantable: {
      super: false,
      catalog_admin_scopes: [],
      bindings: [
        { resource_key: 'admin:system:user', operation: 'read', feature_keys: ['feat:user:read'] }
      ]
    }
  };
  const filtered = filterGrantablePermissionCatalog(full, { mode: 'assignment' });
  assert.deepEqual(filtered.scopes, ['admin']);
  assert.deepEqual(filtered.enabled_scopes, ['admin']);
});
