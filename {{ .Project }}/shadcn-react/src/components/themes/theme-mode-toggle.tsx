'use client';

import { usePreferences } from '@/features/preferences/context';
import { Icons } from '@/components/icons';
import { useTheme } from 'next-themes';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Kbd } from '@/components/ui/kbd';
import { startThemeTransition } from '@/lib/theme-transition';
import { useLocale } from '@/features/i18n/locale-context';

export function ThemeModeToggle({ compact = false }: { compact?: boolean }) {
  const { change } = usePreferences();
  const { resolvedTheme } = useTheme();
  const { pick } = useLocale();

  const handleThemeToggle = React.useCallback(
    (e?: React.MouseEvent) => {
      const newMode = resolvedTheme === 'dark' ? 'light' : 'dark';
      // Circular reveal from the click point (falls back to center for the
      // keyboard shortcut, which passes no event).
      startThemeTransition(() => change({ theme: { mode: newMode } }), e);
    },
    [resolvedTheme, change]
  );

  // Cmd/Ctrl+Shift+D toggles the theme; kbar separately handles the 'D D' sequence
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'd' || !e.shiftKey || !(e.metaKey || e.ctrlKey)) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      handleThemeToggle();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleThemeToggle]);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={compact ? 'ghost' : 'secondary'}
            size='icon'
            className='group/toggle size-8'
            onClick={handleThemeToggle}
          />
        }
      >
        {compact ? (
          resolvedTheme === 'dark' ? (
            <Icons.moon aria-hidden='true' />
          ) : (
            <Icons.sun aria-hidden='true' />
          )
        ) : (
          <Icons.brightness />
        )}
        <span className='sr-only'>{pick('Toggle light/dark mode', '切换明暗模式')}</span>
      </TooltipTrigger>
      <TooltipContent>
        {pick('Toggle light/dark mode', '切换明暗模式')} <Kbd>⌘⇧D</Kbd> <Kbd>D D</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}
