import { enableAutoUnmount, mount } from '@vue/test-utils';

import { Pagination } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SkeletonTable from './skeleton-table.vue';

enableAutoUnmount(afterEach);

describe('SkeletonTable pagination defaults', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('keeps default pagination size, enables size changer, and scrolls to top on page change', () => {
    const layoutScroll = document.createElement('div');
    layoutScroll.dataset.layoutRegion = 'scroll';
    const layoutScrollTo = vi.fn();
    layoutScroll.scrollTo = layoutScrollTo;
    document.body.append(layoutScroll);

    const wrapper = mount(SkeletonTable, {
      attachTo: layoutScroll,
      props: {
        columns: [{ title: 'Name', dataIndex: 'name', key: 'name' }],
        dataSource: [{ id: 1, name: 'Alpha' }],
        pagination: { current: 1, pageSize: 20, total: 100 },
      },
      attrs: {
        rowKey: 'id',
        size: 'middle',
      },
    });

    const pagination = wrapper.getComponent(Pagination);
    expect(pagination.props('size')).toBe('default');
    expect(pagination.props('showSizeChanger')).toBe(true);

    pagination.vm.$emit('change', 2, 20);
    expect(layoutScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });
});
