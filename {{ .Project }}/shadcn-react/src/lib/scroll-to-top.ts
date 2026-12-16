function scrollElementToTop(element: HTMLElement | null | undefined) {
  if (!element) return;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  if (typeof element.scrollTo === 'function') {
    element.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth'
    });
  } else {
    element.scrollTop = 0;
  }
}

function findPageScrollContainer(anchor?: HTMLElement | null) {
  const dialogOrSheet = anchor?.closest<HTMLElement>(
    '[data-slot="sheet-content"], [data-slot="dialog-content"]'
  );
  if (dialogOrSheet) {
    const scrollable =
      dialogOrSheet.querySelector<HTMLElement>('[data-scroll-container="true"]') ?? dialogOrSheet;
    return scrollable;
  }

  const fullscreenElement =
    typeof document === 'undefined' ? null : (document.fullscreenElement as HTMLElement | null);
  if (fullscreenElement && (!anchor || fullscreenElement.contains(anchor))) {
    return fullscreenElement;
  }

  const layoutScroll =
    anchor?.closest<HTMLElement>('[data-layout-region="scroll"]') ??
    (typeof document === 'undefined'
      ? null
      : document.querySelector<HTMLElement>('[data-layout-region="scroll"]'));
  if (layoutScroll) return layoutScroll;

  const mainScroll =
    anchor?.closest<HTMLElement>('main') ??
    (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('main'));
  if (mainScroll && mainScroll.scrollHeight > mainScroll.clientHeight) {
    return mainScroll;
  }

  return typeof document === 'undefined' ? null : (document.scrollingElement as HTMLElement | null);
}

export function scrollPaginationToTop(
  anchor?: HTMLElement | null,
  innerScrollContainer?: HTMLElement | null
) {
  if (innerScrollContainer) {
    scrollElementToTop(innerScrollContainer);
  }
  const pageContainer = findPageScrollContainer(anchor);
  if (pageContainer && pageContainer !== innerScrollContainer) {
    scrollElementToTop(pageContainer);
  }
}
