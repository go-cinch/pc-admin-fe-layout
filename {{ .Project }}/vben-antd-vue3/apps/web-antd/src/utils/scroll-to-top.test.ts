import { afterEach, describe, expect, it, vi } from 'vitest';

import { scrollPaginationToTop } from './scroll-to-top';

describe('scrollPaginationToTop', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('scrolls both inner container and layout scroll container to top', () => {
    const layoutScroll = document.createElement('div');
    layoutScroll.dataset.layoutRegion = 'scroll';
    const anchor = document.createElement('div');
    const inner = document.createElement('div');
    anchor.append(inner);
    layoutScroll.append(anchor);
    document.body.append(layoutScroll);

    const layoutScrollTo = vi.fn();
    const innerScrollTo = vi.fn();
    layoutScroll.scrollTo = layoutScrollTo;
    inner.scrollTo = innerScrollTo;

    scrollPaginationToTop(anchor, inner);

    expect(innerScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(layoutScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('prefers drawer body over outer layout scroll container', () => {
    const layoutScroll = document.createElement('div');
    layoutScroll.dataset.layoutRegion = 'scroll';
    const drawerBody = document.createElement('div');
    drawerBody.className = 'ant-drawer-body';
    const list = document.createElement('div');
    drawerBody.append(list);
    document.body.append(layoutScroll, drawerBody);

    const layoutScrollTo = vi.fn();
    const drawerScrollTo = vi.fn();
    const listScrollTo = vi.fn();
    layoutScroll.scrollTo = layoutScrollTo;
    drawerBody.scrollTo = drawerScrollTo;
    list.scrollTo = listScrollTo;

    scrollPaginationToTop(list, list);

    expect(listScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(drawerScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(layoutScrollTo).not.toHaveBeenCalled();
  });

  it('falls back to scrollTop when scrollTo is unavailable', () => {
    const layoutScroll = document.createElement('div');
    layoutScroll.dataset.layoutRegion = 'scroll';
    layoutScroll.scrollTop = 420;
    Object.defineProperty(layoutScroll, 'scrollTo', {
      value: undefined,
      configurable: true,
    });
    const anchor = document.createElement('div');
    layoutScroll.append(anchor);
    document.body.append(layoutScroll);

    scrollPaginationToTop(anchor);

    expect(layoutScroll.scrollTop).toBe(0);
  });
});
