const SCROLL_HIDE_DELAY_MS = 900;

export function initAutoHideScrollbars(): () => void {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return () => {};
  }

  const timers = new WeakMap<Element, number>();

  const reveal = (target: EventTarget | null) => {
    const el =
      target === document || target === window
        ? document.documentElement
        : target instanceof Element
          ? target
          : null;
    if (!el) return;

    el.setAttribute("data-scrolling", "true");
    const prev = timers.get(el);
    if (prev !== undefined) window.clearTimeout(prev);
    timers.set(
      el,
      window.setTimeout(() => {
        el.removeAttribute("data-scrolling");
        timers.delete(el);
      }, SCROLL_HIDE_DELAY_MS),
    );
  };

  const onScroll = (event: Event) => reveal(event.target);

  document.addEventListener("scroll", onScroll, {
    capture: true,
    passive: true,
  });

  return () => {
    document.removeEventListener("scroll", onScroll, true);
  };
}
