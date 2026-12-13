import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { required } from '../../../../../scripts/test-utils/required';
import {
  createAction,
  createDictionary,
  createRole,
  createUser,
  deleteActions,
  deleteDictionaries,
  deleteRoles,
  deleteUserGroups,
  deleteUsers,
  getAction,
  getEffectivePermissionPaths,
  getPermissionCatalog,
  getSystemMetadata,
  getSystemRecord,
  listActionGroups,
  listActions,
  listDictionaries,
  listRoles,
  listUserGroups,
  listUsers,
  lockUserAccount,
  publishSystemMetadata,
  reorderActionGroups,
  resetUserPassword,
  reviewUser,
  systemDetailFields,
  unlockUserAccount,
  updateAction,
  updateActionGroup,
  updateDictionary,
  updateRole,
  updateUser,
} from './index';

const {
  createRegistrationPasswordCredentialApi,
  get,
  post,
  refreshI18nCatalog,
  remove,
  request,
} = vi.hoisted(() => ({
  createRegistrationPasswordCredentialApi: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  refreshI18nCatalog: vi.fn(),
  remove: vi.fn(),
  request: vi.fn(),
}));

vi.mock('#/api/request', () => ({
  authRequestClient: {
    get,
    post,
    delete: remove,
    request,
  },
}));

vi.mock('../core/auth', () => ({
  createRegistrationPasswordCredentialApi,
}));
vi.mock('#/locales/catalog', () => ({ refreshI18nCatalog }));

beforeEach(() => vi.resetAllMocks());

describe('action detail API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the selected fields and returns only their declared types', async () => {
    const response = { id: 7, names: { 'en-US': 'Read users' } };
    get.mockResolvedValue(response);

    const record = await getAction(7, { f: 'id,names' });

    expect(get).toHaveBeenCalledWith('/action/7', {
      params: { f: 'id,names' },
    });
    expect(record).toEqual(response);
    expectTypeOf(record).toEqualTypeOf<{
      id: number;
      names?: Record<string, string>;
    }>();
  });

  it('preserves the full response contract when f is omitted', async () => {
    get.mockResolvedValue({ id: 7 });
    await getAction(7);
    expect(get).toHaveBeenCalledWith('/action/7', { params: {} });
  });
});

describe('listActionGroups', () => {
  it('queries the dedicated action group endpoint', async () => {
    get.mockResolvedValue({ items: ['User'] });

    await expect(listActionGroups('user')).resolves.toEqual({
      items: ['User'],
    });
    expect(get).toHaveBeenCalledWith('/action/group', {
      params: { keyword: 'user' },
    });
  });
});

describe('dictionary API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses the dictionary CRUD endpoints with arbitrary JSON values', async () => {
    get.mockResolvedValue({ items: [], p: 1, s: 10, t: 0 });
    post.mockResolvedValue({ id: 1 });
    request.mockResolvedValue({ id: 1 });
    remove.mockResolvedValue(undefined);

    await listDictionaries({ key: 'POINT_CAPTCHA', p: 1, s: 10 });
    expect(get).toHaveBeenCalledWith('/dictionary', {
      params: { key: 'POINT_CAPTCHA', p: 1, s: 10 },
    });

    const payload = {
      enabled: true,
      key: 'POINT_CAPTCHA_TEST',
      name: 'Captcha test',
      value: ['A', 'B'],
    };
    await createDictionary('idempotency-key', payload);
    expect(post).toHaveBeenCalledWith('/dictionary', payload, {
      headers: { 'x-idempotent': 'idempotency-key' },
    });

    await updateDictionary(1, { value: { enabled: false } });
    expect(request).toHaveBeenCalledWith('/dictionary/1', {
      data: { value: { enabled: false } },
      method: 'PATCH',
    });

    await deleteDictionaries([1, 2]);
    expect(remove).toHaveBeenCalledWith('/dictionary/1,2');
  });
});

describe('createUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRegistrationPasswordCredentialApi.mockResolvedValue({
      challenge_id: 'challenge-id',
      credential: 'encrypted-credential',
    });
    post.mockResolvedValue({ id: 1 });
    request.mockResolvedValue({ id: 1 });
  });

  it('encrypts credentials and posts the user fields to /user', async () => {
    const draft = {
      action_codes: ['ABCDEFGH'],
      metadata: { source: 'admin' },
      password: 'secret1',
      role_id: 2,
      status: 0,
      username: ' operator ',
    };
    await createUser('idempotency-key', draft);

    expect(createRegistrationPasswordCredentialApi).toHaveBeenCalledWith(
      'secret1',
    );
    expect(post).toHaveBeenCalledWith(
      '/user',
      {
        action_codes: ['ABCDEFGH'],
        challenge_id: 'challenge-id',
        credential: 'encrypted-credential',
        metadata: { source: 'admin' },
        role_id: 2,
        username: 'operator',
      },
      {
        headers: { 'x-idempotent': 'idempotency-key' },
        verificationRetryCredential: expect.any(Function),
      },
    );
    const requestBody = post.mock.calls[0]?.[1];
    expect(requestBody).toHaveProperty('username', 'operator');
    expect(requestBody).not.toHaveProperty('password');
    expect(requestBody).not.toHaveProperty('status');
  });

  it('rejects missing plaintext credentials before requesting a challenge', async () => {
    await expect(createUser('idempotency-key', {})).rejects.toThrow(
      'Username and password are required',
    );
    expect(createRegistrationPasswordCredentialApi).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('updateUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRegistrationPasswordCredentialApi.mockResolvedValue({
      challenge_id: 'challenge-id',
      credential: 'encrypted-credential',
    });
    request.mockResolvedValue({ id: 1 });
  });

  it('sends an encrypted password only to the reset action, including on verification retry', async () => {
    await resetUserPassword(7, ' secret2 ');
    expect(createRegistrationPasswordCredentialApi).toHaveBeenCalledWith(
      'secret2',
    );
    expect(post).toHaveBeenCalledWith(
      '/user/7/reset-password',
      {
        challenge_id: 'challenge-id',
        credential: 'encrypted-credential',
      },
      { verificationRetryCredential: expect.any(Function) },
    );
    await required(post.mock.calls[0])[2].verificationRetryCredential();
    expect(createRegistrationPasswordCredentialApi).toHaveBeenCalledTimes(2);
    expect(request).not.toHaveBeenCalled();
  });

  it('sends only the state transition inputs to their individual actions', async () => {
    await lockUserAccount(7, 0);
    expect(post).toHaveBeenCalledWith('/user/7/lock', { lock_expired_at: 0 });
    await unlockUserAccount(7);
    expect(post).toHaveBeenCalledWith('/user/7/unlock');
    await reviewUser(7, 'reject', 'Duplicate');
    expect(request).toHaveBeenCalledWith('/user/7', {
      data: { review_decision: 'reject', reject_reason: 'Duplicate' },
      method: 'PATCH',
    });
    await updateUser(7, { role_id: 2 });
    expect(request).toHaveBeenCalledWith('/user/7', {
      data: { role_id: 2 },
      method: 'PATCH',
    });
    expect(createRegistrationPasswordCredentialApi).not.toHaveBeenCalled();
  });
});

describe('bounded user group requests', () => {
  it('selects lightweight fields on list, create and update, and pages members separately', async () => {
    const {
      listUserGroups,
      listUserGroupMembers,
      createUserGroup,
      updateUserGroup,
    } = await import('./index');
    const f = 'actions,member_count,member_preview';
    await listUserGroups({ p: 1, s: 20 });
    expect(get).toHaveBeenLastCalledWith('/user-group', {
      params: { p: 1, s: 20, f },
    });
    await listUserGroupMembers(7, { p: 2, s: 20, q: 'reader' });
    expect(get).toHaveBeenLastCalledWith('/user-group/7/member', {
      params: { p: 2, s: 20, q: 'reader' },
    });
    await createUserGroup('create-group', {
      name: 'Group',
      word: 'group',
      user_ids: [],
    });
    expect(post).toHaveBeenLastCalledWith(
      '/user-group',
      { name: 'Group', word: 'group', user_ids: [] },
      { headers: { 'x-idempotent': 'create-group' }, params: { f } },
    );
    await updateUserGroup(7, { add_user_ids: [1001], remove_user_ids: [1] });
    expect(request).toHaveBeenLastCalledWith('/user-group/7', {
      data: { add_user_ids: [1001], remove_user_ids: [1] },
      method: 'PATCH',
      params: { f },
    });
  });
});

describe('management resource contracts', () => {
  it.each([
    ['action', listActions],
    ['role', listRoles],
    ['user', listUsers],
    ['dictionary', listDictionaries],
    ['user-group', listUserGroups],
  ] as const)(
    'forwards sparse fields and exact filters for %s',
    async (resource, load) => {
      const params = { f: 'id,name', p: 2, s: 20, q: 'reader', enabled: false };
      const response = { items: [{ id: 7 }], p: 2, s: 20, t: 1 };
      get.mockResolvedValue(response);
      await expect(load(params)).resolves.toBe(response);
      expect(get).toHaveBeenCalledWith(`/${resource}`, { params });
    },
  );

  it.each([
    ['action', deleteActions],
    ['role', deleteRoles],
    ['user', deleteUsers],
    ['dictionary', deleteDictionaries],
    ['user-group', deleteUserGroups],
  ] as const)(
    'deletes selected %s records with service-internal paths',
    async (resource, removeRecords) => {
      await removeRecords([7, 9]);
      expect(remove).toHaveBeenCalledExactlyOnceWith(`/${resource}/7,9`);
    },
  );

  it('preserves explicit assignment clearing and bindings when saving roles', async () => {
    const payload = {
      name: 'Reader',
      action_codes: [],
      action_bindings: [
        {
          resource_key: 'admin:system:user',
          operation: 'read',
          feature_keys: [],
        },
      ],
    };
    await createRole('role-once', payload);
    expect(post).toHaveBeenCalledWith('/role', payload, {
      headers: { 'x-idempotent': 'role-once' },
    });
    await updateRole(7, payload);
    expect(request).toHaveBeenCalledWith('/role/7', {
      method: 'PATCH',
      data: payload,
    });
    expect(refreshI18nCatalog).not.toHaveBeenCalled();
  });

  it('hydrates sparse rows through detail endpoints, with bounded group fields', async () => {
    await getSystemRecord('user', 7);
    expect(get).toHaveBeenLastCalledWith('/user/7', {
      params: { f: systemDetailFields.user },
    });
    expect(required(systemDetailFields.user).split(',')).toContain(
      'role_summary',
    );
    expect(required(systemDetailFields.user).split(',')).not.toContain('role');
    await getSystemRecord('role', 9);
    expect(get).toHaveBeenLastCalledWith('/role/9', {
      params: { f: systemDetailFields.role },
    });
    await getSystemRecord('dictionary', 3);
    expect(get).toHaveBeenLastCalledWith('/dictionary/3', { params: {} });
    await getSystemRecord('user-group', 8);
    expect(get).toHaveBeenLastCalledWith('/user-group/8', {
      params: { f: 'actions,member_count,member_preview' },
    });
  });

  it('keeps inspection scope in the query and allows compact catalog field selection', async () => {
    await getPermissionCatalog();
    expect(get).toHaveBeenLastCalledWith('/action/catalog', {
      params: {
        f: 'scopes,enabled_scopes,operations,resource_catalog,defined_actions,grantable',
      },
    });
    await getPermissionCatalog('scopes,resource_catalog');
    expect(get).toHaveBeenLastCalledWith('/action/catalog', {
      params: { f: 'scopes,resource_catalog' },
    });
    await getEffectivePermissionPaths('mini');
    expect(get).toHaveBeenLastCalledWith('/action/effective', {
      params: { scope: 'mini', f: 'btn,http,grpc' },
    });
    await listActionGroups();
    expect(get).toHaveBeenLastCalledWith('/action/group', { params: {} });
  });

  it('does not refresh i18n for ordinary writes or failed saves', async () => {
    const record = { id: 7, name: 'Read users' };
    post.mockResolvedValue(record);
    request.mockResolvedValue(record);
    await expect(
      createAction('action-once', { name: record.name }),
    ).resolves.toBe(record);
    await expect(updateAction(7, { group: 'admin:users' })).resolves.toBe(
      record,
    );
    request.mockResolvedValue({ id: 3, key: 'OTHER_SETTINGS' });
    await updateDictionary(3, { value: { enabled: true } });
    expect(refreshI18nCatalog).not.toHaveBeenCalled();
    request.mockRejectedValue(new Error('conflict'));
    post.mockRejectedValue(new Error('conflict'));
    await expect(updateDictionary(3, { value: {} })).rejects.toThrow(
      'conflict',
    );
    await expect(
      updateAction(7, { names: { 'en-US': 'Users' } }),
    ).rejects.toThrow('conflict');
    await expect(
      createAction('once', { names: { 'en-US': 'Users' } }),
    ).rejects.toThrow('conflict');
    expect(refreshI18nCatalog).not.toHaveBeenCalled();
  });

  it('refreshes i18n once after each successful localized action save', async () => {
    const record = { id: 7, name: 'Read users' };
    let finish!: (value: typeof record) => void;
    post.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const pending = createAction('once', { names: { 'en-US': 'Users' } });
    expect(refreshI18nCatalog).not.toHaveBeenCalled();
    finish(record);
    await expect(pending).resolves.toBe(record);
    expect(refreshI18nCatalog).toHaveBeenCalledOnce();

    request.mockResolvedValue(record);
    await updateAction(7, { names: { 'en-US': 'Operators' } });
    expect(refreshI18nCatalog).toHaveBeenCalledTimes(2);
    await updateAction(7, { word: 'admin:read:account:operators' });
    expect(refreshI18nCatalog).toHaveBeenCalledTimes(3);
  });

  it('reads system metadata from /metadata', async () => {
    const record = {
      revision: 4,
      revisions: {
        core: 2,
        scopes: { admin: 1 },
        locales: { 'zh-CN': 1 },
      },
      updated_at: 1_760_000_000_000,
    };
    get.mockResolvedValueOnce(record);
    await expect(getSystemMetadata()).resolves.toBe(record);
    expect(get).toHaveBeenLastCalledWith('/metadata');
  });

  it('refreshes the shared catalog once after a successful metadata patch', async () => {
    request.mockResolvedValue({
      revision: 5,
      revisions: { core: 3, scopes: { admin: 1 }, locales: { 'zh-CN': 1 } },
      updated_at: 1_760_000_000_001,
    });
    const update = {
      expected_revision: 4,
      expected_revisions: {
        core: 2,
        scopes: { admin: 1 },
        locales: { 'zh-CN': 1 },
      },
      scopes: [{ key: 'admin', enabled: true }],
      resource_catalog_patch: {
        resources: { 'admin:system:user': null },
      },
      group_renames: { old: 'new' },
      resource_renames: { a: 'b' },
      feature_renames: { x: 'y' },
    };
    await publishSystemMetadata(update);
    expect(request).toHaveBeenLastCalledWith('/metadata', {
      method: 'PATCH',
      data: update,
      suppressErrorMessage: true,
    });
    expect(refreshI18nCatalog).toHaveBeenCalledOnce();
    request.mockRejectedValue(new Error('conflict'));
    await expect(publishSystemMetadata(update)).rejects.toThrow('conflict');
    expect(refreshI18nCatalog).toHaveBeenCalledOnce();
  });

  it('does not create or update a user if credential encryption fails', async () => {
    createRegistrationPasswordCredentialApi.mockRejectedValue(
      new Error('challenge failed'),
    );
    await expect(
      createUser('once', { username: 'reader', password: 'secret' }),
    ).rejects.toThrow('challenge failed');
    await expect(resetUserPassword(7, 'secret')).rejects.toThrow(
      'challenge failed',
    );
    expect(post).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});

it('writes group commands only to the action service routes and refreshes after success', async () => {
  const data = {
    operation: 'create' as const,
    word: 'admin:test:new',
    names: { 'en-US': 'New' },
  };
  await updateActionGroup(data);
  expect(request).toHaveBeenLastCalledWith('/action/group', {
    method: 'PATCH',
    data,
  });
  await reorderActionGroups(['admin:test:new'], []);
  expect(request).toHaveBeenLastCalledWith('/action/group/order', {
    method: 'PATCH',
    data: { order: ['admin:test:new'], expected_order: [] },
  });
  expect(refreshI18nCatalog).toHaveBeenCalledTimes(2);
  request.mockRejectedValueOnce(new Error('conflict'));
  await expect(updateActionGroup(data)).rejects.toThrow('conflict');
  expect(refreshI18nCatalog).toHaveBeenCalledTimes(2);
  const stale = {
    response: { status: 409, data: { error_code: 'ACTION_GROUP_CONFLICT' } },
  };
  request.mockRejectedValueOnce(stale);
  await expect(reorderActionGroups([], [])).rejects.toBe(stale);
  expect(refreshI18nCatalog).toHaveBeenCalledTimes(3);
});

it('omits an empty translation object when creating an ordinary action', async () => {
  await createAction('new', { word: 'admin:read:test:new', names: {} });
  expect(post).toHaveBeenLastCalledWith(
    '/action',
    { word: 'admin:read:test:new' },
    { headers: { 'x-idempotent': 'new' } },
  );
  expect(refreshI18nCatalog).not.toHaveBeenCalled();
});
