'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { KBarProvider } from 'kbar';
import { Icons } from '@/components/icons';
import { pageIcons } from '@/components/layout/navigation-icons';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { guardedNavigate } from '@/features/admin/navigation-guard';
import type { PermissionNavigation } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-context';
import { canVisit } from '@/features/auth/navigation';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { useLocale } from '@/features/i18n/locale-context';
import { usePreferences } from '@/features/preferences/context';
import { cn } from '@/lib/utils';
import useThemeSwitching from './use-theme-switching';

export default function KBar({ children }: { children: ReactNode }) {
  return (
    <KBarProvider options={{ toggleShortcut: '$mod+shift+k' }}>
      <NavigationSearch />
      {children}
    </KBarProvider>
  );
}

function menuPages(nodes: PermissionNavigation[]): PermissionNavigation[] {
  return nodes.flatMap((node) => (node.menu_path ? [node] : menuPages(node.children ?? [])));
}

function matches(title: string, query: string) {
  const lower = title.toLocaleLowerCase();
  let cursor = 0;
  for (const character of query) {
    const index = lower.indexOf(character, cursor);
    if (index < 0) return false;
    cursor = index + 1;
  }
  return true;
}

function Highlight({ title, query }: { title: string; query: string }) {
  const start = query ? title.toLocaleLowerCase().indexOf(query) : -1;
  if (start < 0) return title;
  const end = start + query.length;
  return (
    <>
      {title.slice(0, start)}
      <mark className='bg-transparent font-semibold text-primary'>{title.slice(start, end)}</mark>
      {title.slice(end)}
    </>
  );
}

function NavigationSearch() {
  useThemeSwitching();
  const { user } = useAuth();
  const { pick } = useLocale();
  const { label } = useCatalogLabels();
  const { settings } = usePreferences();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const key = 'shadcn-nav-history:' + user?.id;
  const shortcuts =
    settings.shortcut_keys?.enable !== false && settings.shortcut_keys?.global_search !== false;

  const readHistory = useCallback(() => {
    try {
      const paths: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(paths)
        ? paths.filter((path): path is string => typeof path === 'string')
        : [];
    } catch {
      return [];
    }
  }, [key]);

  const show = useCallback(() => {
    setHistory(readHistory());
    setActive(0);
    setQuery('');
    setOpen(true);
  }, [readHistory]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (
        shortcuts &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener('keydown', keyboard);
    window.addEventListener('shadcn-navigation-search', show);
    return () => {
      window.removeEventListener('keydown', keyboard);
      window.removeEventListener('shadcn-navigation-search', show);
    };
  }, [shortcuts, show]);

  useEffect(() => {
    if (open) list.current?.children.item(active)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const paths = new Map<string, string>();
  const grants = user?.permission;
  if (grants) {
    if (grants.navigation?.length) {
      for (const node of menuPages(grants.navigation)) {
        if (node.menu_path && canVisit(grants, node.menu_path))
          paths.set(node.menu_path, label('resources', node.resource_key));
      }
    } else {
      for (const entry of grants.entries) {
        if (
          canVisit(grants, entry.menu_path) &&
          entry.menu_path !== '/profile' &&
          entry.menu_path !== '/msg/inbox'
        )
          paths.set(entry.menu_path, label('resources', entry.menu_key.replace(':menu:', ':')));
      }
    }
  }
  const terms = query.trim().toLocaleLowerCase();
  const options = terms
    ? [...paths.keys()].filter((path) => matches(paths.get(path) ?? '', terms))
    : history.filter((path) => paths.has(path));

  function saveHistory(next: string[]) {
    localStorage.setItem(key, JSON.stringify(next));
    setHistory(next);
  }

  function visit(path: string) {
    if (!paths.has(path)) return;
    guardedNavigate(path, () => {
      saveHistory([path, ...readHistory().filter((item) => item !== path)].slice(0, 10));
      setOpen(false);
      router.push(path);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className='top-[min(12vh,6rem)] translate-y-0 gap-0 p-0 sm:max-w-[600px]'
        initialFocus={input}
      >
        <DialogTitle className='sr-only'>{pick('Search Navigation', '搜索导航菜单')}</DialogTitle>
        <div className='flex items-center gap-2 border-b py-2 ps-4 pe-12'>
          <Icons.search className='size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
          <Input
            ref={input}
            placeholder={pick('Search Navigation', '搜索导航菜单')}
            className='border-0 bg-transparent px-0 focus-visible:ring-0 dark:bg-transparent'
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (!options.length || event.nativeEvent.isComposing) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setActive((index) => (index + step + options.length) % options.length);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                visit(options[Math.min(active, options.length - 1)]);
              }
            }}
          />
        </div>
        <div className='max-h-[min(55vh,450px)] overflow-auto px-3 py-2'>
          {options.length ? (
            <>
              <p className='px-3 py-2 text-xs text-muted-foreground'>
                {terms ? pick('Search results', '搜索结果') : pick('Search history', '搜索历史')}
              </p>
              <ul ref={list} aria-label={pick('Search results', '搜索结果')}>
                {options.map((path, index) => {
                  const title = paths.get(path) ?? path;
                  const Icon = pageIcons[path] ?? Icons.page;
                  return (
                    <li
                      key={path}
                      className={cn(
                        'flex items-center gap-2 rounded-md px-3 py-1',
                        active === index && 'bg-muted'
                      )}
                    >
                      <button
                        type='button'
                        aria-label={title}
                        className='flex min-w-0 flex-1 items-center gap-2 rounded-sm py-1 text-start text-sm focus-visible:outline-2 focus-visible:outline-ring'
                        onMouseEnter={() => setActive(index)}
                        onClick={() => visit(path)}
                      >
                        {terms ? (
                          <>
                            <Icon className='size-4 shrink-0' aria-hidden='true' />
                            <span className='min-w-0 wrap-anywhere'>
                              <Highlight title={title} query={terms} />
                            </span>
                          </>
                        ) : (
                          <span className='truncate rounded-sm border px-2 py-0.5'>{title}</span>
                        )}
                      </button>
                      {!terms && (
                        <button
                          type='button'
                          className='grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-ring'
                          aria-label={pick(
                            'Remove ' + title + ' from history',
                            '从历史记录中移除“' + title + '”'
                          )}
                          onClick={() => {
                            saveHistory(readHistory().filter((item) => item !== path));
                            setActive((current) =>
                              Math.min(current, Math.max(0, options.length - 2))
                            );
                            input.current?.focus();
                          }}
                        >
                          <Icons.close className='size-3.5' aria-hidden='true' />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div role='status' className='py-8 text-center text-xs text-muted-foreground'>
              {terms && <Icons.search className='mx-auto mb-3 size-8' aria-hidden='true' />}
              {terms
                ? pick('No Search Results Found', '未找到搜索结果')
                : pick('No Search History', '没有搜索历史')}
            </div>
          )}
        </div>
        <div className='flex items-center gap-4 border-t px-4 py-3 text-xs text-muted-foreground'>
          <span>
            <kbd>↵</kbd> {pick('Select', '选择')}
          </span>
          <span>
            <kbd>↑ ↓</kbd> {pick('Navigate', '切换')}
          </span>
          <span>
            <kbd>Esc</kbd> {pick('Close', '关闭')}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
