'use client';

import { ThemeProvider as NextThemesProvider, ThemeProviderProps } from 'next-themes';
import { useEffect } from 'react';
import {
  BRAND_FAVICON_CACHE_KEY,
  BRAND_LOGO_SRC,
  createTintedLogo,
  readCachedTintedLogo,
  writeCachedTintedLogo
} from '@/lib/tinted-logo';

function ThemeFavicon() {
  useEffect(() => {
    const root = document.documentElement;
    // Reuse the link restored before paint by layout.tsx, or create one separate from Next.js metadata.
    const existing = document.getElementById('go-cinch-theme-favicon');
    const isExistingLink = existing instanceof HTMLLinkElement;
    const icon = isExistingLink ? existing : document.createElement('link');
    if (!isExistingLink) {
      icon.id = 'go-cinch-theme-favicon';
      icon.rel = 'icon';
      icon.type = 'image/png';
      icon.sizes.add('any');
      icon.href = BRAND_LOGO_SRC;
    }
    // Keep the dynamic icon last in <head> so it overrides Next.js's static metadata icon.
    const ensureLastInHead = () => {
      if (icon !== document.head.lastElementChild) {
        document.head.append(icon);
      }
    };
    ensureLastInHead();
    let color = '';
    let revision = 0;
    let disposed = false;
    // A favicon is a separate document, so tint a PNG with the resolved color.
    const update = async () => {
      const primary = getComputedStyle(root).getPropertyValue('--primary').trim();
      if (!primary || primary === color) return;
      color = primary;
      const current = ++revision;
      const cached = readCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, primary);
      if (cached) {
        icon.href = cached;
        ensureLastInHead();
        return;
      }
      const href = await createTintedLogo(BRAND_LOGO_SRC, primary).catch(() => BRAND_LOGO_SRC);
      if (disposed || current !== revision) return;
      writeCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, primary, href);
      icon.href = href;
      ensureLastInHead();
    };
    void update();
    // Theme presets and light/dark modes are applied as attributes on <html>.
    const observer = new MutationObserver(() => void update());
    observer.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    return () => {
      disposed = true;
      observer.disconnect();
      icon.remove();
    };
  }, []);

  return null;
}

export default function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider {...props}>
      <ThemeFavicon />
      {children}
    </NextThemesProvider>
  );
}
