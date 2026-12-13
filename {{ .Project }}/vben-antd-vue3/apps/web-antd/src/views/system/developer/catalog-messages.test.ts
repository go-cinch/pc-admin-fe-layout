import { enableAutoUnmount, mount } from '@vue/test-utils';
import { computed, reactive } from 'vue';

import { Pagination } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fixture } from './__fixtures__/catalog';
import { catalogEditorKey } from './catalog-editor-context';
import CatalogMessages from './catalog-messages.vue';
import { initialUI } from './catalog-model';

vi.mock('#/locales', () => ({ $t: (key: string) => key }));

enableAutoUnmount(afterEach);

describe('CatalogMessages pagination', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('supports changing page size and scrolls to top when changing pages', async () => {
    const layoutScroll = document.createElement('div');
    layoutScroll.dataset.layoutRegion = 'scroll';
    const layoutScrollTo = vi.fn();
    layoutScroll.scrollTo = layoutScrollTo;
    document.body.append(layoutScroll);

    const catalog = reactive(fixture());
    const entries: Record<string, string> = {};
    for (let index = 0; index < 45; index++) {
      entries[`item_${String(index).padStart(2, '0')}`] = `Label ${index}`;
    }
    catalog.messages['zh-CN'] = { frontend: { ...entries }, backend: {} };
    catalog.messages['en-US'] = { frontend: { ...entries }, backend: {} };
    const ui = reactive(initialUI());

    const wrapper = mount(CatalogMessages, {
      attachTo: layoutScroll,
      props: { disabled: false },
      global: {
        provide: {
          [catalogEditorKey as symbol]: {
            catalog: computed(() => catalog),
            ui: computed(() => ui),
          },
        },
      },
    });

    const pagination = wrapper.getComponent(Pagination);
    expect(pagination.props('showSizeChanger')).toBe(true);
    expect(pagination.props('pageSize')).toBe(20);
    expect(wrapper.findAll('tbody tr')).toHaveLength(20);

    pagination.vm.$emit('change', 2, 20);
    await wrapper.vm.$nextTick();
    expect(ui.messagePage).toBe(2);
    expect(layoutScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

    pagination.vm.$emit('change', 2, 50);
    await wrapper.vm.$nextTick();
    expect(ui.messagePage).toBe(1);
    expect(wrapper.findAll('tbody tr')).toHaveLength(45);
  });
});
