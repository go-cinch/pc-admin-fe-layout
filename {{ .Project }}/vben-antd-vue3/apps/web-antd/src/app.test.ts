import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import AppView from './app.vue';

const mocks = vi.hoisted(() => ({
  access: {
    accessToken: null as null | string,
    isAccessChecked: false,
    loginExpired: false,
  },
  logout: vi.fn(),
  replace: vi.fn(),
  route: { value: { meta: { ignoreAccess: false }, path: '/dashboard' } },
  sessionRetryTarget: { value: '' },
  user: { userInfo: null },
}));

vi.mock('vue-router', () => ({
  RouterView: { template: '<div data-testid="router-view" />' },
  useRouter: () => ({
    currentRoute: mocks.route,
    replace: mocks.replace,
  }),
}));

vi.mock('@vben/common-ui', () => ({
  AuthenticationLoginExpiredModal: { template: '<div />' },
  createTintedLogo: vi.fn(async () => ''),
  readCachedTintedLogo: vi.fn(() => ''),
  VbenTintedLogo: { template: '<span data-testid="brand-logo" />' },
  writeCachedTintedLogo: vi.fn(),
}));

vi.mock('@vben/hooks', () => ({
  useAntdDesignTokens: () => ({ tokens: { colorPrimary: '' } }),
}));

vi.mock('@vben/preferences', async () => {
  const vue = await vi.importActual<typeof import('vue')>('vue');
  return {
    preferences: {
      app: { compact: false, name: 'Example Admin' },
      logo: { source: '/logo.png', sourceDark: '', tintSource: '/logo.png' },
    },
    usePreferences: () => ({ isDark: vue.ref(true) }),
  };
});

vi.mock('@vben/stores', () => ({
  useAccessStore: () => mocks.access,
  useUserStore: () => mocks.user,
}));

vi.mock('@vben/utils/cache', () => ({
  userCache: { onChange: () => () => {} },
}));

vi.mock('#/locales', async () => {
  const vue = await vi.importActual<typeof import('vue')>('vue');
  return {
    $t: (key: string) => key,
    antdLocale: vue.ref({}),
  };
});

vi.mock('#/router/guard', async () => {
  const vue = await vi.importActual<typeof import('vue')>('vue');
  const target = vue.ref('');
  mocks.sessionRetryTarget = target;
  return {
    sessionRetryTarget: target,
  };
});

vi.mock('#/security/verification-dialog.vue', () => ({
  default: { template: '<div />' },
}));

vi.mock('#/store', () => ({
  useAuthStore: () => ({ logout: mocks.logout }),
}));

vi.mock('#/views/_core/authentication/login.vue', () => ({
  default: { template: '<div />' },
}));

const render = () =>
  mount(AppView, {
    global: {
      stubs: {
        App: { template: '<div><slot /></div>' },
        Button: {
          props: ['disabled', 'loading'],
          template:
            '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
        ConfigProvider: { template: '<div><slot /></div>' },
      },
    },
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.route.value = { meta: { ignoreAccess: false }, path: '/dashboard' };
  mocks.sessionRetryTarget.value = '/system/user';
  mocks.replace.mockResolvedValue(undefined);
  mocks.logout.mockResolvedValue(undefined);
});

describe('session recovery fallback in App', () => {
  it('renders warning card with retry and logout actions when backend session restore fails', async () => {
    expect(ref).toBeDefined();
    const page = render();
    const card = page.get('[data-testid="session-recovery"]');
    expect(card.attributes('role')).toBe('alert');
    expect(card.text()).toContain('app.errors.sessionRestore');
    expect(card.text()).toContain('verification.retry');
    expect(card.text()).toContain('app.resetPassword.logout');

    await page.get('[data-testid="session-retry"]').trigger('click');
    await flushPromises();
    expect(mocks.replace).toHaveBeenCalledWith('/system/user');

    await page.get('[data-testid="session-logout"]').trigger('click');
    await flushPromises();
    expect(mocks.logout).toHaveBeenCalledWith(false);
    expect(mocks.sessionRetryTarget.value).toBe('');
    page.unmount();
  });
});
