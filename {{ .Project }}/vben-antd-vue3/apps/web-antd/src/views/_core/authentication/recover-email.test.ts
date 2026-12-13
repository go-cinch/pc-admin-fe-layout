import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import RecoverEmail from './recover-email.vue';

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
  route: { hash: '', path: '/auth/recover-email' },
  updateLoginPrefs: vi.fn(),
  updatePrefs: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock('#/api/core/auth', () => ({
  confirmEmailRecoveryApi: mocks.confirm,
  inspectEmailRecoveryApi: mocks.inspect,
}));

vi.mock('@vben/common-ui', () => ({
  VbenInputPassword: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input type="password" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  VbenPasswordStrength: {
    props: ['password'],
    template: '<div data-testid="pwd-strength">{{ password }}</div>',
  },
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
  mount(RecoverEmail, {
    global: {
      stubs: {
        Alert: {
          props: ['message'],
          template: '<div class="alert">{{ message }}</div>',
        },
        Button: {
          props: ['htmlType'],
          template:
            '<button :type="htmlType || \'button\'" @click="$emit(\'click\')"><slot /></button>',
        },
        Form: {
          template:
            '<form @submit.prevent="$emit(\'finish\')"><slot /></form>',
        },
        FormItem: { template: '<div><slot /></div>' },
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
  mocks.route.hash = '#token=sample-token';
  window.history.replaceState(
    { current: '/auth/recover-email#token=sample-token' },
    '',
    '/auth/recover-email#token=sample-token',
  );
});

describe('email recovery landing', () => {
  it('inspects the token without auto-confirming, reveals password strength only after input, and submits new password directly', async () => {
    mocks.inspect.mockResolvedValue({
      account: 'alice',
      action: 'change',
      current_email: 'hacker@example.test',
      expired_at: Date.now() + 86_400_000,
      freeze_duration_ms: 7 * 86_400_000,
      occurred_at: Date.now() - 1000,
      restore_email: 'alice.old@example.test',
      status: 'active',
    });
    mocks.confirm.mockResolvedValue({
      account: 'alice',
      frozen_until: Date.now() + 7 * 86_400_000,
      restored_email: 'alice.old@example.test',
      totp_reset: true,
    });

    const page = render();
    await flushPromises();

    expect(mocks.replace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
    expect(window.history.state?.current).toBe('/auth/recover-email');
    expect(mocks.inspect).toHaveBeenCalledWith('sample-token');
    expect(mocks.confirm).not.toHaveBeenCalled();

    const summary = page.get('[data-testid="recover-summary"]').text();
    expect(summary).toContain('alice');
    expect(summary).toContain('alice.old@example.test');
    expect(summary).toContain('hacker@example.test');
    expect(page.find('[data-testid="pwd-strength"]').exists()).toBe(false);

    const passwords = page.findAll('input[type="password"]');
    await passwords[0]!.setValue('StrongPass123!');
    expect(page.find('[data-testid="pwd-strength"]').exists()).toBe(true);

    await passwords[1]!.setValue('StrongPass123!');
    await page.get('form').trigger('submit');
    await flushPromises();

    expect(mocks.confirm).toHaveBeenCalledWith({
      new_password: 'StrongPass123!',
      token: 'sample-token',
    });
    expect(page.get('[data-testid="recover-done"]').text()).toContain(
      'alice.old@example.test',
    );
    page.unmount();
  });

  it('displays unlinked label for unbind recovery links', async () => {
    mocks.inspect.mockResolvedValue({
      account: 'alice',
      action: 'unbind',
      current_email: '',
      restore_email: 'alice.old@example.test',
      status: 'active',
    });
    const page = render();
    await flushPromises();
    expect(page.get('[data-testid="recover-summary"]').text()).toContain(
      'email-auth.recoverUnbound',
    );
    page.unmount();
  });

  it('reconciles missing or differing local cache with remote DB theme and language', async () => {
    mocks.getLoginPrefs.mockReturnValue(undefined);
    mocks.inspect.mockResolvedValue({
      account: 'super',
      action: 'change',
      current_email: 'super2@example.test',
      language: 'zh-CN',
      restore_email: 'super1@example.test',
      status: 'active',
      ui_preferences: {
        vben_pc: {
          app: { auth_page_layout: 'panel-center' },
          theme: {
            builtin_type: 'violet',
            color_primary: 'hsl(245 82% 67%)',
            mode: 'light',
          },
        },
      },
    });
    const page = render();
    await flushPromises();

    expect(mocks.applyUI).toHaveBeenCalledWith({
      app: { auth_page_layout: 'panel-center' },
      theme: {
        builtin_type: 'violet',
        color_primary: 'hsl(245 82% 67%)',
        mode: 'light',
      },
    });
    expect(mocks.updateLoginPrefs).toHaveBeenCalledWith({
      app: { authPageLayout: 'panel-center' },
      theme: {
        builtinType: 'violet',
        colorPrimary: 'hsl(245 82% 67%)',
        mode: 'light',
      },
    });
    expect(mocks.loadLocale).toHaveBeenCalledWith('zh-CN');
    expect(mocks.updatePrefs).toHaveBeenCalledWith({
      app: { locale: 'zh-CN' },
    });
    expect(mocks.updateLoginPrefs).toHaveBeenCalledWith({
      app: { locale: 'zh-CN' },
    });
    page.unmount();
  });

  it('displays unified unavailable message for used, invalidated, or expired links', async () => {
    mocks.inspect.mockResolvedValue({ status: 'invalidated' });
    const page = render();
    await flushPromises();
    expect(page.get('[data-testid="recover-unavailable"]').text()).toContain(
      'email-auth.recoverUnavailable',
    );
    expect(mocks.confirm).not.toHaveBeenCalled();
    page.unmount();
  });

  it('uses verification.retry on transient inspect failure and ignores late responses after unmount', async () => {
    mocks.inspect.mockRejectedValueOnce({
      response: { status: 503, data: { msg: '服务暂不可用' } },
    });
    const pending = Promise.withResolvers<{
      language: string;
      status: 'active';
      ui_preferences: { vben_pc: { theme: { mode: 'light' } } };
    }>();
    mocks.inspect.mockReturnValueOnce(pending.promise);

    const page = render();
    await flushPromises();
    const retryBtn = page.get('[data-testid="recover-retry"]');
    expect(retryBtn.text()).toBe('verification.retry');

    await retryBtn.trigger('click');
    page.unmount();
    pending.resolve({
      language: 'zh-CN',
      status: 'active',
      ui_preferences: { vben_pc: { theme: { mode: 'light' } } },
    });
    await flushPromises();

    expect(mocks.applyUI).not.toHaveBeenCalled();
    expect(mocks.loadLocale).not.toHaveBeenCalled();
    expect(mocks.updatePrefs).not.toHaveBeenCalled();
  });
});
