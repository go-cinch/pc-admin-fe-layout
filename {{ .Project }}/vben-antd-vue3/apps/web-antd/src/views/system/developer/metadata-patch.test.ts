import type { Catalog } from './catalog-model';

import { describe, expect, it } from 'vitest';

import { clone, isCatalog, validate } from './catalog-model';
import { buildMetadataPatch, buildObjectMergePatch } from './metadata-patch';

function sampleCatalog(): Catalog {
  return {
    schema_version: 2,
    default_locale: 'zh-CN',
    scopes: [
      { key: 'admin', enabled: true },
      { key: 'h5', enabled: true },
      { key: 'mini', enabled: true },
    ],
    operations: ['read', 'create', 'update', 'delete'],
    group_order: ['admin:system:user'],
    group_defaults: { 'admin:system:user': true },
    locales: [
      { tag: 'zh-CN', name: '简体中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true },
    ],
    messages: {
      'zh-CN': {
        frontend: {
          groups: { 'admin:system:user': '用户' },
          scopes: { admin: '管理后台', h5: '移动网页', mini: '小程序' },
          keep: '保留',
        },
      },
      'en-US': {
        frontend: {
          groups: { 'admin:system:user': 'Users' },
          scopes: { admin: 'Admin', h5: 'H5', mini: 'Mini' },
          keep: 'Keep',
        },
      },
    },
    resource_catalog: {
      resources: {
        'admin:system': { kind: 'directory', sort: 1 },
        'admin:system:user': {
          kind: 'resource',
          parent: 'admin:system',
          sort: 1,
          operations: {
            read: { entry_keys: [], button_keys: ['admin:system:user:query'] },
          },
        },
      },
      buttons: {
        'admin:system:user:query': {
          btn: [],
          http: [{ method: 'GET', path: '/user' }],
          grpc: [],
        },
      },
    },
  };
}

describe('metadata patch & scope visibility model', () => {
  it('builds minimal node-level patches without sending untouched nodes or expected_value', () => {
    const base = sampleCatalog();
    const next = clone(base);
    next.resource_catalog.resources['admin:system:role'] = {
      kind: 'resource',
      parent: 'admin:system',
      sort: 2,
    };
    delete next.resource_catalog.buttons['admin:system:user:query'];
    delete next.resource_catalog.resources['admin:system:user']?.operations;
    (next.messages['zh-CN']!.frontend as Record<string, unknown>).added =
      '新增';
    delete (next.messages['zh-CN']!.frontend as Record<string, unknown>).keep;
    next.scopes[1]!.enabled = false;
    delete next.group_defaults!['admin:system:user'];

    const patch = buildMetadataPatch(base, next, {
      expected_revision: 7,
      expected_revisions: {
        core: 1,
        scopes: { admin: 1, h5: 1, mini: 1 },
        locales: { 'en-US': 1, 'zh-CN': 1 },
      },
    });

    expect(patch).toEqual({
      expected_revision: 7,
      expected_revisions: {
        core: 1,
        scopes: { admin: 1, h5: 1, mini: 1 },
        locales: { 'en-US': 1, 'zh-CN': 1 },
      },
      scopes: [
        { key: 'admin', enabled: true },
        { key: 'h5', enabled: false },
        { key: 'mini', enabled: true },
      ],
      group_defaults_patch: {
        'admin:system:user': null,
      },
      resource_catalog_patch: {
        resources: {
          'admin:system:user': {
            kind: 'resource',
            parent: 'admin:system',
            sort: 1,
          },
          'admin:system:role': {
            kind: 'resource',
            parent: 'admin:system',
            sort: 2,
          },
        },
        buttons: {
          'admin:system:user:query': null,
        },
      },
      messages_patch: {
        'zh-CN': {
          frontend: {
            added: '新增',
            keep: null,
          },
        },
      },
    });
    expect(patch.resource_catalog_patch?.resources).not.toHaveProperty(
      'admin:system',
    );
    expect(patch.messages_patch).not.toHaveProperty('en-US');
    expect(patch).not.toHaveProperty('default_locale');
    expect(patch).not.toHaveProperty('locales');
    expect(patch).not.toHaveProperty('group_order');
  });

  it('validates scope objects and rejects disabling every scope or legacy string scopes', () => {
    const catalog = sampleCatalog();
    catalog.scopes[1]!.enabled = false;
    expect(isCatalog(catalog)).toBe(true);
    expect(validate(catalog).filter((issue) => !issue.warning)).toEqual([]);

    for (const scope of catalog.scopes) scope.enabled = false;
    expect(validate(catalog)).toContainEqual({
      path: ['scopes'],
      code: 'atLeastOneEnabledScope',
      warning: false,
    });

    expect(
      isCatalog({
        ...sampleCatalog(),
        scopes: ['admin', 'h5'],
      }),
    ).toBe(false);
  });

  it('computes recursive merge patches cleanly', () => {
    expect(
      buildObjectMergePatch(
        { a: { x: '1', y: '2' }, same: { z: '3' } },
        { a: { x: '1', y: 'updated', w: '4' }, same: { z: '3' } },
      ),
    ).toEqual({
      a: { y: 'updated', w: '4' },
    });
  });
});
