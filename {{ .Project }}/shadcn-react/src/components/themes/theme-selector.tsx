'use client';

import { useState } from 'react';
import { usePreferences } from '@/features/preferences/context';
import { useThemeConfig } from '@/components/themes/active-theme';
import { Button } from '@/components/ui/button';
import { Icons } from '../icons';
import { QUICK_THEMES, THEMES } from './theme.config';
import { useLocale } from '@/features/i18n/locale-context';
import { cn } from '@/lib/utils';

export function ThemeSelector({ compact = false }: { compact?: boolean }) {
  const { change } = usePreferences();
  const { activeTheme, setActiveTheme } = useThemeConfig();
  const { pick } = useLocale();
  const [stripOpen, setStripOpen] = useState(false);

  const selectTheme = (value: string) => {
    setActiveTheme(value);
    change({ theme: { builtin_type: value } });
  };

  if (compact) {
    return (
      <div
        className='group relative flex items-center overflow-hidden'
        onMouseLeave={() => setStripOpen(false)}
      >
        <div
          className={cn(
            'flex items-center overflow-hidden transition-all duration-300 ease-out',
            stripOpen
              ? 'w-[196px] opacity-100'
              : 'w-0 opacity-0 md:group-hover:w-[196px] md:group-hover:opacity-100'
          )}
        >
          {QUICK_THEMES.map((theme) => {
            const active = activeTheme === theme.value;
            const label = pick(theme.name, theme.zh);
            return (
              <button
                key={theme.value}
                type='button'
                aria-label={label}
                aria-pressed={active}
                title={label}
                onClick={() => selectTheme(theme.value)}
                className='flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-accent'
              >
                <span
                  style={{ backgroundColor: theme.swatch }}
                  className='relative flex size-4.5 items-center justify-center rounded-full ring-1 ring-black/10 transition-transform hover:scale-110 dark:ring-white/20'
                >
                  {active && (
                    <Icons.check
                      aria-hidden='true'
                      className='size-3 text-white'
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <Button
          type='button'
          size='icon'
          variant='ghost'
          aria-label={pick('Color scheme', '配色方案')}
          aria-expanded={stripOpen}
          title={pick('Color scheme', '配色方案')}
          onClick={() => setStripOpen((prev) => !prev)}
        >
          <Icons.palette className='size-4 text-primary' aria-hidden='true' />
        </Button>
      </div>
    );
  }

  return (
    <div
      role='group'
      aria-label={pick('Color scheme', '配色方案')}
      className='grid grid-cols-3 gap-2'
    >
      {THEMES.map((theme) => {
        const active = activeTheme === theme.value;
        const label = pick(theme.name, theme.zh);
        return (
          <button
            key={theme.value}
            type='button'
            aria-pressed={active}
            onClick={() => selectTheme(theme.value)}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2.5 text-xs transition-colors',
              active
                ? 'border-primary bg-primary/10 font-medium text-primary'
                : 'border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
          >
            <span
              style={{ backgroundColor: theme.swatch }}
              className='flex size-5 items-center justify-center rounded-md shadow-xs ring-1 ring-black/10 dark:ring-white/20'
            >
              {active && (
                <Icons.check aria-hidden='true' className='size-3.5 text-white' />
              )}
            </span>
            <span className='max-w-full truncate'>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
