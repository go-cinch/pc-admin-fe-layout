import type { Catalog } from './catalog-model';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { computed, nextTick, reactive } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { fixture } from './__fixtures__/catalog';
import CatalogDiff from './catalog-diff.vue';
import { catalogEditorKey } from './catalog-editor-context';
import CatalogJsonCompare from './catalog-json-compare.vue';
import { clone, differences, initialUI } from './catalog-model';

vi.mock('@vben/icons', () => ({
  IconifyIcon: { props: ['icon'], template: '<span :data-icon="icon" />' },
}));
vi.mock('@vben/utils', () => ({
  copyText: vi.fn().mockResolvedValue(undefined),
  formatDateTime: (value: number) => `formatted-${value}`,
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));

enableAutoUnmount(afterEach);

async function waitForComparison() {
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await flushPromises();
    await nextTick();
  }
}

function largeCatalog(entries: number): Catalog {
  const catalog = fixture();
  const extra: Record<string, string> = {};
  for (let index = 0; index < entries; index++)
    extra[`item_${String(index).padStart(3, '0')}`] = `Label ${index}`;
  catalog.messages['en-US'] = {
    frontend: extra,
    backend: {},
  };
  return catalog;
}

describe('catalog JSON comparison skeleton and virtualization', () => {
  it('shows a loading skeleton while in-memory JSON comparison is pending, then renders diff rows', async () => {
    const online = fixture();
    const local = clone(online);
    local.messages['en-US'] = {
      ...local.messages['en-US'],
      frontend: { label: 'Local' },
    };
    const changes = differences(online, local);

    const wrapper = mount(CatalogJsonCompare, {
      props: {
        local,
        online,
        changes,
        filterActive: false,
        loading: false,
        active: true,
      },
    });

    // Even after backend data is loaded, in-memory comparison keeps the skeleton visible until ready.
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );
    expect(
      wrapper.get('[data-testid="catalog-json-comparison"]').attributes(
        'aria-busy',
      ),
    ).toBe('true');

    await waitForComparison();

    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      false,
    );
    expect(
      wrapper.get('[data-testid="catalog-json-comparison"]').attributes(
        'aria-busy',
      ),
    ).toBeUndefined();
    expect(wrapper.findAll('.catalog-ide-row').length).toBeGreaterThan(0);
    expect(wrapper.text()).toContain('Local');
  });

  it('keeps skeleton active during backend loading and through in-memory recomputation after refresh', async () => {
    const online = fixture();
    const local = clone(online);

    const wrapper = mount(CatalogJsonCompare, {
      props: {
        local,
        online: null,
        changes: [],
        filterActive: false,
        loading: true,
        active: true,
      },
    });

    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );

    const refreshedOnline = clone(online);
    refreshedOnline.messages['en-US'] = {
      ...refreshedOnline.messages['en-US'],
      frontend: { label: 'Refreshed' },
    };
    await wrapper.setProps({
      online: refreshedOnline,
      changes: differences(refreshedOnline, local),
      loading: false,
      revision: 1,
    });

    // Immediately after backend finishes, skeleton remains visible while memory builds the diff.
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );

    await waitForComparison();

    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      false,
    );
    expect(wrapper.text()).toContain('Refreshed');
  });

  it('defers recomputation while inactive and shows skeleton when reactivated', async () => {
    const online = fixture();
    const local = clone(online);

    const wrapper = mount(CatalogJsonCompare, {
      props: {
        local,
        online,
        changes: [],
        filterActive: false,
        loading: false,
        active: false,
      },
    });

    await waitForComparison();
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );

    await wrapper.setProps({ active: true });
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );

    await waitForComparison();
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      false,
    );
    expect(wrapper.findAll('.catalog-ide-row').length).toBeGreaterThan(0);
  });

  it('virtualizes long JSON comparisons instead of mounting every row at once', async () => {
    const online = largeCatalog(260);
    const local = clone(online);

    const wrapper = mount(CatalogJsonCompare, {
      props: {
        local,
        online,
        changes: [],
        filterActive: false,
        loading: false,
        active: true,
      },
    });

    await waitForComparison();

    const renderedRows = wrapper.findAll('.catalog-ide-row[data-row-index]');
    expect(renderedRows.length).toBeGreaterThan(0);
    expect(renderedRows.length).toBeLessThan(200);
    expect(wrapper.find('.catalog-ide-spacer').exists()).toBe(true);
  });

  it('renders structured and JSON diff skeletons in CatalogDiff while online data is loading', async () => {
    const base = fixture();
    const ui = reactive(initialUI());
    const wrapper = mount(CatalogDiff, {
      global: {
        provide: {
          [catalogEditorKey]: {
            ui: computed(() => ui),
            catalog: computed(() => base),
          },
        },
      },
      props: {
        active: true,
        base,
        document: base,
        online: null,
        changes: [],
        conflicts: [],
        problems: [],
        fetchedAt: 0,
        disabled: false,
        loading: true,
      },
    });

    expect(wrapper.find('[data-testid="catalog-diff-skeleton"]').exists()).toBe(
      true,
    );

    ui.jsonDiff = true;
    await nextTick();
    expect(wrapper.find('[data-testid="catalog-json-skeleton"]').exists()).toBe(
      true,
    );
  });
});
