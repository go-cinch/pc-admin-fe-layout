import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import UnbindEmail from './unbind-email.vue';

const mocks = vi.hoisted(() => ({
  applyUI: vi.fn(),
  confirm: vi.fn(),
  getLoginPrefs: vi.fn(),
  inspect: vi.fn(),
  loadLocale: vi.fn(async () => {}),
  preferences: {
    app: { authPageLayout: 'panel-right', locale: 'en-US' },
    theme: { builtinType: 'default', colorPrimary: '', mode: 'dark' },
  },
  replace: vi.fn(),
  route: { hash: '', path: '/auth/unbind-email' },
  updateLoginPrefs: vi.fn(),
  updatePrefs: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock('#/api/core/auth', () => ({
  confirmEmailUnlinkApi: mocks.confirm,
  inspectEmailUnlinkApi: mocks.inspect,
}));

vi.mock('@vben/locales', () => ({
  loadLocaleMessages: mocks.loadLocale,
}));

vi.mock('@vben/preferences', () => ({
  preferences: mocks.preferences,
  updatePreferences: mocks.updatePrefs,
}));

vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/locales/catalog', () => ({
  resolveCatalogLocale: (tag: string) => tag,
}));
vi.mock('#/store/login-page-preferences', () => ({
  getLoginPagePreferences: mocks.getLoginPrefs,
  updateLoginPagePreferences: mocks.updateLoginPrefs,
}));
vi.mock('#/store/ui-preferences-contract', () => ({
  applyUIPreferences: mocks.applyUI,
}));

const render = () =>
  mount(UnbindEmail, {
    global: {
      stubs: {
        Alert: {
          props: ['message'],
          template: '<div class="alert">{{ message }}</div>',
        },
        Button: {
          template: '<button type="button" @click="$emit(\'click\')"><slot /></button>',
        },
        Skeleton: {
          template: '<div class="skeleton" />',
        },
        'Skeleton.Button': {
          template: '<div class="skeleton-btn" />',
        },
      },
    },
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadLocale.mockResolvedValue(undefined);
  mocks.getLoginPrefs.mockReturnValue(undefined);
  mocks.preferences.app = { authPageLayout: 'panel-right', locale: 'en-US' };
  mocks.preferences.theme = {
    builtinType: 'default',
    colorPrimary: '',
    mode: 'dark',
  };
  mocks.route.hash = '#token=fixture.sig';
  window.history.replaceState(
    { current: '/auth/unbind-email#token=fixture.sig' },
    '',
    '/auth/unbind-email#token=fixture.sig',
  );
});

describe('email unlink landing', () => {
  it('inspects the token without auto-confirming, syncs user UI preferences and language, and unlinks only after clicking confirm', async () => {
    mocks.inspect.mockResolvedValue({
      account: 'alice',
      email: 'alice@example.test',
      expired_at: Date.now() + 300_000,
      language: 'zh-CN',
      status: 'active',
      ui_preferences: {
        vben_pc: {
          app: { auth_page_layout: 'panel-center' },
          theme: { mode: 'light' },
        },
      },
    });
    mocks.confirm.mockResolvedValue({ already_confirmed: false });

    const page = render();
    await flushPromises();

    expect(mocks.replace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
    expect(window.history.state?.current).toBe('/auth/unbind-email');
    expect(mocks.inspect).toHaveBeenCalledWith('fixture.sig');
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.applyUI).toHaveBeenCalledWith({
      app: { auth_page_layout: 'panel-center' },
      theme: { mode: 'light' },
    });
    expect(mocks.loadLocale).toHaveBeenCalledWith('zh-CN');
    expect(mocks.updatePrefs).toHaveBeenCalledWith({
      app: { locale: 'zh-CN' },
    });

    const summary = page.get('[data-testid="unbind-summary"]').text();
    expect(summary).toContain('alice');
    expect(summary).toContain('alice@example.test');

    await page.get('[data-testid="unbind-confirm"]').trigger('click');
    await flushPromises();

    expect(mocks.confirm).toHaveBeenCalledWith('fixture.sig');
    const done = page.get('[data-testid="unbind-done"]');
    expect(done.text()).toContain('email-auth.unlinkDone');
    expect(done.text()).toContain('alice');
    expect(done.text()).toContain('alice@example.test');

    await page.get('[data-testid="unbind-sign-in"]').trigger('click');
    expect(mocks.replace).toHaveBeenCalledWith({ path: '/auth/login' });
    page.unmount();

    // Preserves the done receipt after remounting without fragment.
    mocks.route.hash = '';
    const reloaded = render();
    await flushPromises();
    expect(reloaded.get('[data-testid="unbind-done"]').text()).toContain(
      'alice@example.test',
    );
    expect(mocks.inspect).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    reloaded.unmount();
  });

  it('shows unified unavailable state for used, expired, or invalid links', async () => {
    for (const status of ['used', 'expired', 'invalid'] as const) {
      mocks.inspect.mockResolvedValueOnce({ status });
      mocks.route.hash = '#token=fixture.sig';
      const page = render();
      await flushPromises();
      const unavailable = page.get('[data-testid="unbind-unavailable"]');
      expect(unavailable.text()).toContain('email-auth.unlinkUnavailable');
      await page.get('[data-testid="unbind-sign-in"]').trigger('click');
      expect(mocks.replace).toHaveBeenCalledWith({ path: '/auth/login' });
      page.unmount();
    }
  });

  it('transitions to unavailable when confirm reports already_confirmed or AUTH_UNLINK_INVALID', async () => {
    mocks.inspect.mockResolvedValueOnce({
      account: 'alice',
      email: 'alice@example.test',
      status: 'active',
    });
    mocks.confirm.mockRejectedValueOnce({
      response: {
        status: 409,
        data: { error_code: 'AUTH_UNLINK_INVALID', msg: 'backend detail' },
      },
    });
    const page = render();
    await flushPromises();
    await page.get('[data-testid="unbind-confirm"]').trigger('click');
    await flushPromises();
    expect(page.get('[data-testid="unbind-unavailable"]').text()).toContain(
      'email-auth.unlinkUnavailable',
    );
    expect(page.text()).not.toContain('backend detail');
    page.unmount();
  });

  it('allows retrying inspect on transient failure and keeps confirm screen on transient submit error', async () => {
    mocks.inspect
      .mockRejectedValueOnce({
        response: { status: 503, data: { msg: '邮件服务暂不可用' } },
      })
      .mockResolvedValueOnce({
        account: 'alice',
        email: 'alice@example.test',
        status: 'active',
      });
    mocks.confirm
      .mockRejectedValueOnce({
        response: { status: 503, data: { msg: '服务繁忙，请稍后重试' } },
      })
      .mockResolvedValueOnce({ already_confirmed: false });

    const page = render();
    await flushPromises();
    expect(page.text()).toContain('邮件服务暂不可用');
    await page.get('[data-testid="unbind-retry"]').trigger('click');
    await flushPromises();
    expect(page.find('[data-testid="unbind-summary"]').exists()).toBe(true);

    await page.get('[data-testid="unbind-confirm"]').trigger('click');
    await flushPromises();
    expect(page.get('[role="alert"]').text()).toContain('服务繁忙，请稍后重试');

    await page.get('[data-testid="unbind-confirm"]').trigger('click');
    await flushPromises();
    expect(page.find('[data-testid="unbind-done"]').exists()).toBe(true);
    page.unmount();
  });

  it('ignores late inspect responses after unmount without updating preferences or history state', async () => {
    const pending = Promise.withResolvers<{
      language: string;
      status: 'invalid';
      ui_preferences: { vben_pc: { theme: { mode: 'light' } } };
    }>();
    mocks.inspect.mockReturnValueOnce(pending.promise);

    const page = render();
    page.unmount();
    pending.resolve({
      language: 'zh-CN',
      status: 'invalid',
      ui_preferences: { vben_pc: { theme: { mode: 'light' } } },
    });
    await flushPromises();

    expect(mocks.applyUI).not.toHaveBeenCalled();
    expect(mocks.loadLocale).not.toHaveBeenCalled();
    expect(mocks.updatePrefs).not.toHaveBeenCalled();
    expect(window.history.state?.emailUnlinkResult).toBeUndefined();
  });
});
