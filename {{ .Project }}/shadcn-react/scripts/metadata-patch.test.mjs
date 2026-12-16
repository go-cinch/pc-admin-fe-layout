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

const { buildMetadataPatch, buildObjectMergePatch } = await import(
  '../src/features/developer/metadata-patch.ts'
);
const { isResourceHidden, setResourceVisibility, validate } = await import(
  '../src/features/developer/catalog-model.ts'
);

function sampleCatalog() {
  return {
    schema_version: 2,
    default_locale: 'zh-CN',
    scopes: [
      { key: 'admin', enabled: true },
      { key: 'app', enabled: true }
    ],
    operations: ['read', 'create', 'update', 'delete'],
    locales: [
      { tag: 'zh-CN', name: '简体中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true }
    ],
    group_order: ['admin:business:system'],
    group_defaults: { 'admin:business:system': false },
    resource_catalog: {
      resources: {
        'admin:system': {
          kind: 'directory',
          sort: 1,
          frontend_visible: true
        },
        'admin:system:user': {
          kind: 'resource',
          parent: 'admin:system',
          sort: 1,
          entries: {
            'admin:menu:system:user': { path: '/system/user' }
          },
          operations: {
            read: { entry_keys: ['admin:menu:system:user'], button_keys: ['admin:system:user:read'] }
          }
        }
      },
      buttons: {
        'admin:system:user:read': {
          btn: ['admin:btn:system:user:read'],
          http: [{ method: 'GET', path: '/user' }],
          grpc: []
        }
      }
    },
    messages: {
      'zh-CN': {
        frontend: {
          groups: { 'admin:business:system': '系统管理' },
          scopes: { admin: '管理后台', app: '应用' },
          resources: { 'admin:system': '系统', 'admin:system:user': '用户' },
          features: { 'admin:system:user:read': '查看' }
        },
        backend: {}
      },
      'en-US': {
        frontend: {
          groups: { 'admin:business:system': 'System' },
          scopes: { admin: 'Admin', app: 'App' },
          resources: { 'admin:system': 'System', 'admin:system:user': 'Users' },
          features: { 'admin:system:user:read': 'View' }
        },
        backend: {}
      }
    }
  };
}

test('buildObjectMergePatch computes minimal RFC 7396 diffs and null tombstones', () => {
  const before = { a: 1, b: { x: 1, y: 2 }, removed: 'old' };
  const after = { a: 1, b: { x: 1, y: 3, z: 4 } };
  assert.deepEqual(buildObjectMergePatch(before, after), {
    b: { y: 3, z: 4 },
    removed: null
  });
});

test('buildMetadataPatch emits only changed sections with per-section revisions', () => {
  const before = sampleCatalog();
  const after = sampleCatalog();
  after.scopes[1].enabled = false;
  after.resource_catalog.resources['admin:system:user'].frontend_visible = false;
  after.messages['en-US'].frontend.resources['admin:system:user'] = 'Accounts';

  const revisions = {
    catalog: 12,
    i18n_meta: 3,
    i18n_locales: { 'zh-CN': 4, 'en-US': 5 }
  };
  const payload = buildMetadataPatch(before, after, {
    expected_revision: 12,
    expected_revisions: revisions
  });
  assert.equal(payload.expected_revision, 12);
  assert.deepEqual(payload.expected_revisions, revisions);
  assert.equal(payload.locales, undefined);
  assert.deepEqual(payload.scopes, [
    { key: 'admin', enabled: true },
    { key: 'app', enabled: false }
  ]);
  assert.deepEqual(payload.resource_catalog_patch, {
    resources: {
      'admin:system:user': after.resource_catalog.resources['admin:system:user']
    }
  });
  assert.deepEqual(payload.messages_patch, {
    'en-US': { frontend: { resources: { 'admin:system:user': 'Accounts' } } }
  });
});

test('node visibility works on any directory or resource and cascades downward', () => {
  const catalog = sampleCatalog();
  const resources = catalog.resource_catalog.resources;
  assert.equal(isResourceHidden(resources, 'admin:system:user'), false);
  setResourceVisibility(resources, 'admin:system', false);
  assert.equal(isResourceHidden(resources, 'admin:system'), true);
  assert.equal(isResourceHidden(resources, 'admin:system:user'), true);
  setResourceVisibility(resources, 'admin:system', true);
  setResourceVisibility(resources, 'admin:system:user', false);
  assert.equal(isResourceHidden(resources, 'admin:system'), false);
  assert.equal(isResourceHidden(resources, 'admin:system:user'), true);
  assert.equal(
    validate(catalog).filter((issue) => !issue.warning).length,
    0
  );
});

test('catalog validation rejects disabling every scope', () => {
  const catalog = sampleCatalog();
  catalog.scopes.forEach((scope) => {
    scope.enabled = false;
  });
  const errors = validate(catalog).filter((issue) => !issue.warning);
  assert.ok(errors.some((issue) => issue.code === 'atLeastOneEnabledScope'));
});
