import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { computed, reactive } from 'vue';

import { afterEach, expect, it, vi } from 'vitest';

import { fixture } from './__fixtures__/catalog';
import { catalogEditorKey } from './catalog-editor-context';
import { initialUI } from './catalog-model';
import CatalogResources from './catalog-resources.vue';

vi.mock('@vben/icons', () => ({
  IconifyIcon: { props: ['icon'], template: '<span :data-icon="icon" />' },
}));
vi.mock('@vben/locales', () => ({
  normalizePlaceholder: (value: string) => value,
}));
vi.mock('@vben/preferences', () => ({
  preferences: { app: { locale: 'zh-CN' } },
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({ userInfo: { userId: '1' } }),
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));

enableAutoUnmount(afterEach);

it('reflects enabled scopes immediately and hides the scope bar when only one remains', async () => {
  const catalog = reactive(fixture());
  catalog.scopes = [
    { key: 'admin', enabled: true },
    { key: 'h5', enabled: true },
    { key: 'mini', enabled: false },
  ];
  const ui = reactive(initialUI());
  ui.scope = 'h5';
  const wrapper = mount(CatalogResources, {
    global: {
      provide: {
        [catalogEditorKey]: {
          ui: computed(() => ui),
          catalog: computed(() => catalog),
        },
      },
      stubs: {
        ResourceFeatureMappings: true,
        ResourceNodeEditor: true,
      },
    },
    props: {
      disabled: false,
      navigate: async (action) => {
        action();
        return true;
      },
    },
  });
  await flushPromises();

  const scopeText = () => wrapper.find('.catalog-scope').text();
  expect(wrapper.find('.catalog-scope').exists()).toBe(true);
  expect(scopeText()).toContain('admin');
  expect(scopeText()).toContain('h5');
  expect(scopeText()).not.toContain('mini');

  catalog.scopes[1]!.enabled = false;
  await flushPromises();

  expect(ui.scope).toBe('admin');
  expect(wrapper.find('.catalog-scope').exists()).toBe(false);
});

it('toggles directory visibility recursively and styles hidden nodes without link icons', async () => {
  const catalog = reactive(fixture());
  const ui = reactive(initialUI());
  ui.scope = 'admin';
  ui.resource = 'admin:system';
  ui.expanded = ['admin:system'];
  const wrapper = mount(CatalogResources, {
    global: {
      provide: {
        [catalogEditorKey]: {
          ui: computed(() => ui),
          catalog: computed(() => catalog),
        },
      },
      stubs: {
        ResourceFeatureMappings: true,
        ResourceNodeEditor: true,
      },
    },
    props: {
      disabled: false,
      navigate: async (action) => {
        action();
        return true;
      },
    },
  });
  await flushPromises();

  const toggle = () => wrapper.get('[data-testid="toggle-resource-visibility"]');
  expect(toggle().text()).toContain('hideNode');

  await toggle().trigger('click');
  await flushPromises();

  expect(
    catalog.resource_catalog.resources['admin:system']?.frontend_visible,
  ).toBe(false);
  expect(
    catalog.resource_catalog.resources['admin:system:user']?.frontend_visible,
  ).toBe(false);
  expect(toggle().text()).toContain('showNode');
  const hiddenDir = wrapper.get('[data-tree-key="admin:system"]');
  const hiddenLeaf = wrapper.get('[data-tree-key="admin:system:user"]');
  expect(hiddenDir.classes()).toContain('catalog-tree-hidden');
  expect(hiddenLeaf.classes()).toContain('catalog-tree-hidden');
  expect(hiddenDir.find('[data-icon="lucide:link-2"]').exists()).toBe(false);

  await toggle().trigger('click');
  await flushPromises();

  expect(
    catalog.resource_catalog.resources['admin:system']?.frontend_visible,
  ).toBeUndefined();
  expect(
    catalog.resource_catalog.resources['admin:system:user']?.frontend_visible,
  ).toBeUndefined();
  expect(hiddenDir.classes()).not.toContain('catalog-tree-hidden');
});

it('keeps the tree in an independent scroll container and smoothly aligns scroll on resource change', async () => {
  const catalog = reactive(fixture());
  const ui = reactive(initialUI());
  ui.scope = 'admin';
  ui.resource = 'admin:system';
  ui.expanded = ['admin:system'];

  const scrollHost = document.createElement('div');
  scrollHost.dataset.layoutRegion = 'scroll';
  scrollHost.scrollTop = 360;
  scrollHost.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
  const scrollTo = vi.fn();
  scrollHost.scrollTo = scrollTo;
  document.body.append(scrollHost);

  try {
    const wrapper = mount(CatalogResources, {
      attachTo: scrollHost,
      global: {
        provide: {
          [catalogEditorKey]: {
            ui: computed(() => ui),
            catalog: computed(() => catalog),
          },
        },
        stubs: {
          ResourceFeatureMappings: true,
          ResourceNodeEditor: true,
        },
      },
      props: {
        disabled: false,
        navigate: async (action) => {
          action();
          return true;
        },
      },
    });
    await flushPromises();

    const treeScroll = wrapper.find('.catalog-tree .catalog-tree-scroll');
    expect(treeScroll.exists()).toBe(true);
    expect(treeScroll.find('[data-tree-key="admin:system"]').exists()).toBe(
      true,
    );

    const workspace = wrapper.get('.catalog-workspace').element as HTMLElement;
    workspace.getBoundingClientRect = () => ({ top: -120 }) as DOMRect;
    const detail = wrapper.get('[data-testid="developer-resource"]')
      .element as HTMLElement;
    Object.defineProperty(detail, 'offsetHeight', {
      configurable: true,
      value: 960,
    });

    ui.resource = 'admin:system:user';
    await flushPromises();

    expect(scrollTo).toHaveBeenCalledWith({
      top: 128,
      behavior: 'smooth',
    });
    expect(detail.style.minHeight).toBe('960px');

    scrollHost.dispatchEvent(new Event('scrollend'));
    await flushPromises();

    expect(detail.style.minHeight).toBe('');
  } finally {
    scrollHost.remove();
  }
});
