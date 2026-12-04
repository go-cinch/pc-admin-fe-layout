'use client';

import { usePreferences } from '@/features/preferences/context';
import { useThemeConfig } from '@/components/themes/active-theme';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';

import { Icons } from '../icons';
import { Kbd } from '@/components/ui/kbd';
import { THEMES } from './theme.config';
import { useLocale } from '@/features/i18n/locale-context';

export function ThemeSelector({ compact = false }: { compact?: boolean }) {
  const { change } = usePreferences();
  const { activeTheme } = useThemeConfig();
  const { pick } = useLocale();

  return (
    <div className='flex items-center gap-2'>
      <Label htmlFor='theme-selector' className='sr-only'>
        {pick('Color scheme', '配色方案')}
      </Label>
      <Select
        items={THEMES.map((theme) => ({ value: theme.value, label: theme.name }))}
        value={activeTheme}
        onValueChange={(value) => {
          if (value !== null) change({ theme: { builtin_type: value } });
        }}
      >
        <SelectTrigger
          id='theme-selector'
          className={
            compact
              ? 'size-8 justify-center border-transparent p-0 hover:bg-muted [&>svg:last-child]:hidden'
              : 'justify-start *:data-[slot=select-value]:w-24'
          }
        >
          {compact ? (
            <Icons.palette className='size-4 text-primary' aria-hidden='true' />
          ) : (
            <>
              <span className='text-muted-foreground hidden sm:block'>
                <Icons.palette />
              </span>
              <span className='text-muted-foreground block sm:hidden'>{pick('Theme', '主题')}</span>
              <SelectValue placeholder={pick('Select a theme', '选择主题')} />
              <Kbd>T T</Kbd>
            </>
          )}
        </SelectTrigger>
        <SelectContent align='end' alignItemWithTrigger={!compact}>
          {THEMES.length > 0 && (
            <>
              <SelectGroup>
                <SelectLabel>{pick('Themes', '主题')}</SelectLabel>
                {THEMES.map((theme) => (
                  <SelectItem key={theme.name} value={theme.value}>
                    {theme.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
