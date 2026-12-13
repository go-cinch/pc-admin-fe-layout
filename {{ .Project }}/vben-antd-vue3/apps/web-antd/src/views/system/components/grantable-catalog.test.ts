import type { PermissionCatalog, ResourceCatalog } from '#/api/system';

import { describe, expect, it } from 'vitest';

import {
  filterGrantableCatalog,
  filterGrantablePermissionCatalog,
} from './grantable-catalog';

function sampleCatalog(): ResourceCatalog {
  return {
    resources: {
      'admin:system': {
        kind: 'directory',
        sort: 0,
        child_order: [
          { kind: 'node', key: 'admin:system:user' },
          { kind: 'node', key: 'admin:system:role' },
        ],
      },
      'admin:system:user': {
        kind: 'resource',
        parent: 'admin:system',
        sort: 0,
        entries: {
          'admin:menu:system:user': {
            path: '/system/user',
            parent_menu_key: 'admin:menu:system',
          },
        },
        operations: {
          read: {
            entry_keys: ['admin:menu:system:user'],
            button_keys: [
              'admin:system:user:query',
              'admin:system:user:view-detail',
            ],
          },
          create: {
            entry_keys: [],
            button_keys: ['admin:system:user:create'],
          },
        },
      },
      'admin:system:role': {
        kind: 'resource',
        parent: 'admin:system',
        sort: 1,
        entries: {
          'admin:menu:system:role': {
            path: '/system/role',
            parent_menu_key: 'admin:menu:system',
          },
        },
        operations: {
          read: {
            entry_keys: ['admin:menu:system:role'],
            button_keys: ['admin:system:role:query'],
          },
        },
      },
      'admin:high-risk': {
        kind: 'directory',
        sort: 1,
        child_order: [{ kind: 'node', key: 'admin:high-risk:all' }],
      },
      'admin:high-risk:all': {
        kind: 'resource',
        parent: 'admin:high-risk',
        permission_scope: '*',
        sort: 0,
      },
      'h5:dashboard': {
        kind: 'directory',
        sort: 0,
        child_order: [{ kind: 'node', key: 'h5:dashboard:workspace' }],
      },
      'h5:dashboard:workspace': {
        kind: 'resource',
        parent: 'h5:dashboard',
        sort: 0,
        entries: {
          'h5:menu:dashboard:workspace': {
            path: '/workspace',
            parent_menu_key: 'h5:menu:dashboard',
          },
        },
        operations: {
          read: {
            entry_keys: ['h5:menu:dashboard:workspace'],
            button_keys: [],
          },
        },
      },
    },
    buttons: {
      'admin:system:user:query': {
        btn: ['admin:btn:system:user:query'],
        http: [{ method: 'GET', path: '/user' }],
        grpc: [],
      },
      'admin:system:user:view-detail': {
        btn: ['admin:btn:system:user:view-detail'],
        http: [{ method: 'GET', path: '/user/{id}' }],
        grpc: [],
      },
      'admin:system:user:create': {
        btn: ['admin:btn:system:user:create'],
        http: [{ method: 'POST', path: '/user' }],
        grpc: [],
      },
      'admin:system:role:query': {
        btn: ['admin:btn:system:role:query'],
        http: [{ method: 'GET', path: '/role' }],
        grpc: [],
      },
    },
  };
}

describe('filterGrantableCatalog', () => {
  it('hides unheld resources, operations, features, wildcard and empty directories', () => {
    const filtered = filterGrantableCatalog(
      sampleCatalog(),
      {
        bindings: [
          {
            resource_key: 'admin:system:user',
            operation: 'read',
            feature_keys: ['admin:system:user:query'],
          },
        ],
      },
      { mode: 'assignment' },
    );

    expect(Object.keys(filtered.resources)).toEqual([
      'admin:system',
      'admin:system:user',
    ]);
    expect(
      Object.keys(filtered.resources['admin:system:user']?.operations ?? {}),
    ).toEqual(['read']);
    expect(
      filtered.resources['admin:system:user']?.operations?.read?.button_keys,
    ).toEqual(['admin:system:user:query']);
    expect(filtered.resources['admin:system']?.child_order).toEqual([
      { kind: 'node', key: 'admin:system:user' },
    ]);
  });

  it('keeps full catalog for super admins', () => {
    const catalog = sampleCatalog();
    const filtered = filterGrantableCatalog(
      catalog,
      { super: true, bindings: [] },
      { mode: 'assignment' },
    );
    expect(filtered).toBe(catalog);
  });

  it('keeps catalog-admin scopes in definition mode but still restricts assignment mode', () => {
    const grantable = {
      catalog_admin_scopes: ['admin'],
      bindings: [
        {
          resource_key: 'admin:system:user',
          operation: 'read',
          feature_keys: ['admin:system:user:query'],
        },
      ],
    };

    const definition = filterGrantableCatalog(sampleCatalog(), grantable, {
      mode: 'definition',
    });
    expect(definition.resources['admin:system:role']).toBeDefined();
    expect(definition.resources['admin:high-risk:all']).toBeDefined();
    expect(definition.resources['h5:dashboard:workspace']).toBeUndefined();

    const assignment = filterGrantableCatalog(sampleCatalog(), grantable, {
      mode: 'assignment',
    });
    expect(assignment.resources['admin:system:role']).toBeUndefined();
    expect(assignment.resources['admin:high-risk:all']).toBeUndefined();
  });

  it('filters enabled scopes to scopes with grantable resources', () => {
    const document: PermissionCatalog = {
      scopes: ['admin', 'h5'],
      enabled_scopes: ['admin', 'h5'],
      operations: ['read', 'create', 'update', 'delete'],
      resource_catalog: sampleCatalog(),
      grantable: {
        bindings: [
          {
            resource_key: 'admin:system:user',
            operation: 'read',
            feature_keys: ['admin:system:user:query'],
          },
        ],
      },
    };
    const filtered = filterGrantablePermissionCatalog(document, {
      mode: 'assignment',
    });
    expect(filtered.enabled_scopes).toEqual(['admin']);
    expect(filtered.scopes).toEqual(['admin']);
  });
});
