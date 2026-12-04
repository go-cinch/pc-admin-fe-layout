'use client';
import { Icons } from '@/components/icons';
import { Button } from './ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { usePreferences } from '@/features/preferences/context';

export default function SearchInput() {
  const { pick } = useLocale();
  const { settings } = usePreferences();
  const keys = settings.shortcut_keys;
  return (
    <Button
      data-testid='global-search-trigger'
      variant='ghost'
      className='h-8 justify-start gap-2 rounded-md px-2 text-xs font-normal text-muted-foreground md:bg-muted'
      aria-label={pick('Search Navigation', '搜索导航菜单')}
      onClick={() => window.dispatchEvent(new Event('shadcn-navigation-search'))}
    >
      <Icons.search className='size-4' />
      <span className='hidden md:inline'>{pick('Search', '搜索')}</span>
      {keys?.enable !== false && keys?.global_search !== false && (
        <kbd className='pointer-events-none hidden rounded-sm bg-background px-1.5 py-0.5 text-xs md:inline'>
          ⌘K
        </kbd>
      )}
    </Button>
  );
}
