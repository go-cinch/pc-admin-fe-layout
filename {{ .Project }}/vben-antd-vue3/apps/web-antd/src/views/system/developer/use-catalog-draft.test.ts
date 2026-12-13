import type { Catalog } from './catalog-model';

/* oxlint-disable typescript/no-non-null-assertion -- Fixtures explicitly populate these records. */
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, reactive, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clone } from './catalog-model';
import { DraftStorage } from './draft-storage';
import { useCatalogDraft } from './use-catalog-draft';

const mock = vi.hoisted(() => ({
  load: vi.fn(),
  update: vi.fn(),
  refreshI18n: vi.fn(),
  user: {} as { userInfo: { userId: string } },
  allowed: {} as { value: boolean },
  canPublish: {} as { value: boolean },
}));
vi.mock('#/locales/catalog', () => ({ refreshI18nCatalog: mock.refreshI18n }));
vi.mock('@vben/stores', () => ({ useUserStore: () => mock.user }));
vi.mock('#/composables/use-permissions', () => ({
  usePermissions: () => ({
    canReadDeveloper: mock.allowed,
    canManageDeveloper: mock.canPublish,
  }),
}));
vi.mock('#/api/system', () => ({
  getSystemMetadata: mock.load,
  publishSystemMetadata: mock.update,
}));

function catalog(): Catalog {
  return {
    schema_version: 2,
    default_locale: 'en-US',
    scopes: [{ key: 'admin', enabled: true }],
    operations: ['read', 'create', 'update', 'delete'],
    locales: [
      { tag: 'en-US', name: 'English', enabled: true },
      { tag: 'zh-CN', name: '中文', enabled: true },
    ],
    messages: {
      'en-US': { frontend: { label: 'User' } },
      'zh-CN': { frontend: { label: '用户' } },
    },
    resource_catalog: { resources: {}, buttons: {} },
  };
}
const record = (value = catalog()) => ({
  revision: 4,
  revisions: {
    core: 1,
    scopes: Object.fromEntries(value.scopes.map((scope) => [scope.key, 1])),
    locales: Object.fromEntries(value.locales.map((locale) => [locale.tag, 1])),
  },
  updated_at: 1,
  value,
});
describe('developer draft workflow', () => {
  let result: ReturnType<typeof useCatalogDraft>;
  let wrapper: ReturnType<typeof mount>;
  async function start() {
    wrapper = mount(
      defineComponent({
        setup() {
          result = useCatalogDraft();
          return () => h('div');
        },
      }),
    );
    await flushPromises();
    return result!;
  }
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    mock.user = reactive({ userInfo: { userId: '1' } });
    mock.allowed = ref(true);
    mock.canPublish = ref(true);
    mock.load.mockResolvedValue(record());
    mock.update.mockImplementation(async (patch) => {
      const next = clone(catalog());
      if (patch.messages_patch) {
        for (const [tag, msgPatch] of Object.entries(
          patch.messages_patch as Record<string, Record<string, unknown>>,
        )) {
          next.messages[tag] = {
            ...next.messages[tag],
            ...msgPatch,
          };
        }
      }
      return record(next);
    });
  });
  afterEach(() => {
    wrapper?.unmount();
    vi.restoreAllMocks();
  });
  it('seeds editable resources once and preserves local changes after reload', async () => {
    const online = catalog();
    online.resource_catalog.resources['admin:default'] = {
      kind: 'directory',
      sort: 0,
      frontend_visible: false,
    };
    mock.load.mockResolvedValue(record(online));
    const a = await start();
    const key = 'admin:high-risk:permission-admin';
    expect(
      Object.keys(
        a.state.draft!.document.resource_catalog.resources[key]?.operations ??
          {},
      ),
    ).toEqual(['read', 'create', 'update', 'delete']);
    expect(a.state.draft!.ui.resourcePreviewVersion).toBe(5);
    a.state.draft!.document.resource_catalog.resources[key]!.entries = {
      'admin:menu:high-risk:permission-admin': { path: '/custom-access' },
    };
    delete a.state.draft!.document.resource_catalog.resources[
      'admin:high-risk:all'
    ];
    wrapper.unmount();
    const b = await start();
    expect(
      b.state.draft!.document.resource_catalog.resources[key]?.entries?.[
        'admin:menu:high-risk:permission-admin'
      ]?.path,
    ).toBe('/custom-access');
    expect(
      b.state.draft!.document.resource_catalog.resources['admin:high-risk:all'],
    ).toBeUndefined();
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('upgrades old read placeholders without discarding configured resource data', async () => {
    const online = catalog();
    online.resource_catalog.resources['admin:default'] = {
      kind: 'directory',
      sort: 0,
      frontend_visible: false,
    };
    mock.load.mockResolvedValue(record(online));
    const a = await start();
    const resources = a.state.draft!.document.resource_catalog.resources;
    resources['admin:high-risk:all']!.operations = {
      read: { entry_keys: [], button_keys: [] },
    };
    resources['admin:high-risk:permission-admin']!.operations = {
      read: {
        entry_keys: [],
        button_keys: ['admin:high-risk:permission-admin:manage'],
      },
    };
    a.state.draft!.ui.resourcePreviewVersion = 1;
    wrapper.unmount();
    const b = await start();
    expect(
      b.state.draft!.document.resource_catalog.resources['admin:high-risk:all']
        ?.operations,
    ).toBeUndefined();
    expect(
      b.state.draft!.document.resource_catalog.resources[
        'admin:high-risk:permission-admin'
      ]?.operations?.read?.button_keys,
    ).toEqual(['admin:high-risk:permission-admin:manage']);
    expect(b.state.draft!.ui.resourcePreviewVersion).toBe(5);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('saves the last input synchronously and restores it after remount', async () => {
    const a = await start();
    a.state.draft!.document.messages['en-US']!.frontend = { label: '' };
    a.state.draft!.ui.query = 'unsent search';
    wrapper.unmount();
    const b = await start();
    expect(b.state.restored).toBe(true);
    expect(b.state.draft!.document.messages['en-US']!.frontend).toEqual({
      label: '',
    });
    expect(b.state.draft!.ui.query).toBe('unsent search');
  });
  it('adopts a newer online baseline when the restored draft has no unpublished edits', async () => {
    const a = await start();
    a.state.draft!.ui.messageQuery = 'saved view state';
    wrapper.unmount();
    const online = catalog();
    online.messages['en-US']!.frontend = { label: 'Updated baseline' };
    mock.load.mockResolvedValue(record(online));
    const b = await start();
    expect(b.state.draft!.document).toEqual(online);
    expect(b.state.draft!.base).toEqual(online);
    expect(b.pending.value).toHaveLength(0);
    expect(b.state.draft!.ui.messageQuery).toBe('saved view state');
  });
  it('persists unfinished group edits synchronously and blocks publication until they are finished', async () => {
    const a = await start();
    a.state.draft!.ui.group = 'admin:system:user';
    a.state.draft!.ui.groupEditor = {
      original: 'admin:system:user',
      word: 'admin:unfinished:',
      names: { 'en-US': '', 'zh-CN': '未完成' },
      attempted: true,
    };
    a.state.draft!.document.messages['en-US']!.frontend = {
      label: 'Other local change',
    };
    wrapper.unmount();
    const b = await start();
    expect(b.state.draft!.ui.group).toBe('admin:system:user');
    expect(b.state.draft!.ui.groupEditor).toEqual({
      original: 'admin:system:user',
      word: 'admin:unfinished:',
      names: { 'en-US': '', 'zh-CN': '未完成' },
      attempted: true,
      isDefault: false,
    });
    expect(await b.publish()).toBe(false);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('fetches authoritative online fields and never overwrites local edits on refresh', async () => {
    const a = await start();
    a.state.draft!.document.messages['en-US']!.frontend = { label: 'Local' };
    const online = catalog();
    online.messages['en-US']!.frontend = { label: 'Online' };
    mock.load.mockResolvedValue(record(online));
    await a.refresh();
    expect(mock.refreshI18n).not.toHaveBeenCalled();
    expect(a.state.draft!.document.messages['en-US']!.frontend).toEqual({
      label: 'Local',
    });
    expect(a.conflicts.value).toHaveLength(1);
    expect(mock.load).toHaveBeenCalled();
  });
  it('merges unrelated online changes and submits a minimal node-level patch without expected_value', async () => {
    const a = await start();
    a.state.draft!.document.messages['en-US']!.frontend = { label: 'Local' };
    const online = catalog();
    online.messages['zh-CN']!.frontend = { label: '线上' };
    mock.load.mockResolvedValue(record(online));
    const expectedAfter = clone(online);
    expectedAfter.messages['en-US']!.frontend = { label: 'Local' };
    mock.update.mockResolvedValueOnce(record(expectedAfter));
    expect(mock.refreshI18n).not.toHaveBeenCalled();
    expect(await a.publish()).toBe(true);
    // publishSystemMetadata owns the refresh; publishing must not request it again.
    expect(mock.refreshI18n).not.toHaveBeenCalled();
    const submittedPatch = mock.update.mock.calls[0]?.[0];
    expect(submittedPatch).toEqual({
      expected_revision: 4,
      expected_revisions: {
        core: 1,
        scopes: { admin: 1 },
        locales: { 'en-US': 1, 'zh-CN': 1 },
      },
      messages_patch: {
        'en-US': { frontend: { label: 'Local' } },
      },
    });
    expect(submittedPatch).not.toHaveProperty('expected_value');
    expect(submittedPatch).not.toHaveProperty('resource_catalog_patch');
    expect(a.pending.value).toHaveLength(0);
  });
  it('blocks unresolved conflicts and preserves the draft after submission failure', async () => {
    const a = await start();
    a.state.draft!.document.messages['en-US']!.frontend = { label: 'Local' };
    const online = catalog();
    online.messages['en-US']!.frontend = { label: 'Online' };
    mock.load.mockResolvedValue(record(online));
    expect(await a.publish()).toBe(false);
    expect(mock.update).not.toHaveBeenCalled();
    a.rebase(clone(a.state.draft!.document));
    mock.update.mockRejectedValue(new Error('network'));
    expect(await a.publish()).toBe(false);
    expect(mock.refreshI18n).not.toHaveBeenCalled();
    expect(a.state.draft!.ui.tab).toBe('diff');
    expect(a.state.draft!.document.messages['en-US']!.frontend).toEqual({
      label: 'Local',
    });
  });
  it('rechecks menu paths against refreshed online changes after a rejected publish', async () => {
    const online = catalog();
    online.resource_catalog.resources['admin:system'] = {
      kind: 'directory',
      sort: 1,
    };
    mock.load.mockResolvedValue(record(online));
    const a = await start();
    const resource = (menu: string) => ({
      kind: 'resource' as const,
      parent: 'admin:system',
      sort: 1,
      entries: { [menu]: { path: '/shared' } },
    });
    a.state.draft!.document.resource_catalog.resources['admin:system:local'] =
      resource('admin:menu:local');
    mock.update.mockImplementationOnce(() => {
      const latest = clone(online);
      latest.resource_catalog.resources['admin:system:remote'] =
        resource('admin:menu:remote');
      mock.load.mockResolvedValue(record(latest));
      throw Object.assign(new Error('version conflict'), {
        response: {
          status: 409,
          data: { error_code: 'METADATA_VERSION_CONFLICT' },
        },
      });
    });
    expect(await a.publish()).toBe(false);
    expect(mock.update).toHaveBeenCalledTimes(1);
    expect(a.state.error).toBe('duplicateMenuPath');
    expect(
      a.state.draft!.document.resource_catalog.resources['admin:system:local'],
    ).toBeDefined();
  });
  it('does not report a failed local write as saved and refuses publication', async () => {
    const a = await start();
    vi.spyOn(DraftStorage.prototype, 'save').mockImplementation(() => {
      throw new Error('quota');
    });
    a.state.draft!.document.messages['en-US']!.frontend = { label: 'Local' };
    expect(a.state.storageError).toBe(true);
    expect(await a.publish()).toBe(false);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('makes no catalog request without page access and isolates a new account', async () => {
    mock.allowed.value = false;
    const a = await start();
    expect(mock.load).not.toHaveBeenCalled();
    expect(a.state.draft).toBeNull();
    mock.allowed.value = true;
    await flushPromises();
    a.state.draft!.document.messages['en-US']!.frontend = {
      label: 'Account one',
    };
    mock.user.userInfo.userId = '2';
    await flushPromises();
    expect(a.state.draft!.document.messages['en-US']!.frontend).toEqual({
      label: 'User',
    });
  });
  it('allows catalog reading without publication authority and blocks writes', async () => {
    mock.canPublish.value = false;
    const a = await start();
    expect(mock.load).toHaveBeenCalled();
    expect(a.state.draft).not.toBeNull();
    a.state.draft!.document.messages['en-US']!.frontend = {
      label: 'Unpublished',
    };
    expect(await a.publish()).toBe(false);
    expect(mock.update).not.toHaveBeenCalled();
  });

  it('rechecks publication authority after a draft was opened', async () => {
    const a = await start();
    a.state.draft!.document.messages['en-US']!.frontend = {
      label: 'Unpublished',
    };
    mock.canPublish.value = false;
    expect(await a.publish()).toBe(false);
    expect(mock.update).not.toHaveBeenCalled();
    expect(a.state.draft!.document.messages['en-US']!.frontend).toEqual({
      label: 'Unpublished',
    });
  });
});
