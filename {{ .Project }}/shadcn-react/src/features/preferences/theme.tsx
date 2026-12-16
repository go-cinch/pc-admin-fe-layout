'use client';
import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { useThemeConfig } from '@/components/themes/active-theme';
import { DEFAULT_THEME, THEMES } from '@/components/themes/theme.config';
import { usePreferences } from './context';

export function ApplyTheme() {
  const { settings } = usePreferences();
  const { setTheme } = useTheme();
  const { setActiveTheme } = useThemeConfig();
  const mode = settings.theme?.mode,
    palette = settings.theme?.builtin_type;
  useEffect(() => {
    if (mode === 'auto' || mode === 'dark' || mode === 'light')
      setTheme(mode === 'auto' ? 'system' : mode);
  }, [mode, setTheme]);
  useEffect(() => {
    if (typeof palette === 'string' && THEMES.some((theme) => theme.value === palette)) {
      setActiveTheme(palette);
    } else if (palette === undefined && settings.theme) {
      setActiveTheme(DEFAULT_THEME);
    }
  }, [palette, settings.theme, setActiveTheme]);
  useEffect(() => {
    const radius = settings.theme?.radius;
    if (typeof radius === 'string' && ['0', '0.25', '0.5', '0.75', '1'].includes(radius)) {
      document.documentElement.style.setProperty('--radius', radius + 'rem');
    } else {
      document.documentElement.style.removeProperty('--radius');
    }
  }, [settings.theme?.radius]);
  return null;
}
