import { createApp, defineComponent, h, nextTick, onMounted, onUnmounted } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { preferences, updatePreferences } from '@vben/preferences';

import { expect, it, vi } from 'vitest';

import AuthPageLayout from './authentication.vue';

vi.mock('@vben/locales', async (original) => ({
  ...(await original<typeof import('@vben/locales')>()),
  $t: (key: string) => key,
}));

it('keeps the mounted auth route view alive across left, center and right layout switches', async () => {
  const original = preferences.app.authPageLayout;
  updatePreferences({ app: { authPageLayout: 'panel-right' } });
  let mounts = 0;
  let unmounts = 0;
  const ChildView = defineComponent({
    name: 'Login',
    setup() {
      onMounted(() => {
        mounts += 1;
      });
      onUnmounted(() => {
        unmounts += 1;
      });
      return () => h('div', { 'data-testid': 'auth-child' }, 'MFA Step');
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/auth/login', component: ChildView }],
  });
  await router.push('/auth/login');
  await router.isReady();

  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () => h(AuthPageLayout, { copyright: false, toolbar: false }),
  });
  app.use(router);
  app.mount(host);
  try {
    await nextTick();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
    expect(host.querySelector('[data-side="right"]')).not.toBeNull();

    updatePreferences({ app: { authPageLayout: 'panel-left' } });
    await nextTick();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
    expect(host.querySelector('[data-side="left"]')).not.toBeNull();

    updatePreferences({ app: { authPageLayout: 'panel-center' } });
    await nextTick();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
    expect(host.querySelector('[data-side="bottom"]')).not.toBeNull();

    updatePreferences({ app: { authPageLayout: 'panel-right' } });
    await nextTick();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
    expect(host.querySelector('[data-side="right"]')).not.toBeNull();
  } finally {
    app.unmount();
    host.remove();
    updatePreferences({ app: { authPageLayout: original } });
  }
});
