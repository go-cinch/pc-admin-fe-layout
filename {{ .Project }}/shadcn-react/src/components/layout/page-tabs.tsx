'use client';

import { guardedNavigate } from '@/features/admin/navigation-guard';
import { usePreferences } from '@/features/preferences/context';
import { canVisit, destination } from '@/features/auth/navigation';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { Icons } from '@/components/icons';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import * as React from 'react';
import { pageIcons } from './navigation-icons';

interface OpenTab {
  path: string;
  pinned: boolean;
}

const titleKeys = {
  '/dashboard/overview': 'overview',
  '/dashboard/workspace': 'workspace',
  '/system/user': 'users',
  '/system/role': 'roles',
  '/system/user-group': 'groups',
  '/system/action': 'actions',
  '/system/dictionary': 'dictionaries',
  '/system/developer': 'developer',
  '/profile': 'profile',
  '/system/mail-template': 'mailTemplate',
  '/msg/inbox': 'inbox',
  '/system/msg': 'messages',
  '/audit/login': 'auditLogin',
  '/audit/operation': 'auditOperation'
} as const;

const transient = new Map<string, OpenTab[]>();
const storagePrefix = 'go-cinch-open-tabs:';

export function clearSavedTabs(owner: number) {
  const key = storagePrefix + owner;
  transient.delete(key);
  localStorage.removeItem(key);
}

function routeKey(path: string) {
  return path.split('?')[0] as keyof typeof titleKeys;
}

function readTabs(key: string, persist: boolean): OpenTab[] {
  const current = transient.get(key);
  if (current) return current;
  if (!persist) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]') as OpenTab[];
    return Array.isArray(saved)
      ? saved.filter((tab) => typeof tab?.path === 'string' && titleKeys[routeKey(tab.path)])
      : [];
  } catch {
    return [];
  }
}

function saveTabs(key: string, persist: boolean, tabs: OpenTab[]) {
  transient.set(key, tabs);
  if (persist) localStorage.setItem(key, JSON.stringify(tabs));
  else localStorage.removeItem(key);
}

export function PageTabs() {
  const route = usePathname();
  const template = useSearchParams().get('template');
  const pathname =
    route === '/system/mail-template' && template && /^\d+$/.test(template)
      ? route + '?template=' + template
      : route;
  const { settings } = usePreferences();
  const options = settings.tabbar;
  const persist = options?.persist !== false;
  const { user } = useAuth();
  const { label } = useCatalogLabels();
  const key = storagePrefix + user?.id;
  const home = user ? destination(user.permission) : '/profile';
  const grants = user?.permission;
  const router = useRouter();
  const { t, pick } = useLocale();
  const [tabs, setTabs] = React.useState<OpenTab[]>([]);
  const [maximized, setMaximized] = React.useState(false);
  const dragging = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!grants) return;
    const saved = readTabs(key, persist).filter((tab) => canVisit(grants, routeKey(tab.path)));
    const normalized = [{ path: home, pinned: true }, ...saved.filter((tab) => tab.path !== home)];
    const next =
      titleKeys[routeKey(pathname)] &&
      canVisit(grants, routeKey(pathname)) &&
      !normalized.some((tab) => tab.path === pathname)
        ? [...normalized, { path: pathname, pinned: false }]
        : normalized;
    // oxlint-disable-next-line react/set-state-in-effect -- synchronize persisted tabs with client-side navigation
    setTabs(next);
    saveTabs(key, persist, next);
  }, [pathname, key, home, grants, persist]);

  function update(next: OpenTab[]) {
    setTabs(next);
    saveTabs(key, persist, next);
  }

  function navigate(path: string) {
    guardedNavigate(path, () => router.push(path));
  }

  function closeTabs(paths: string[], confirmed = false) {
    const closing = tabs.filter((tab) => !tab.pinned && paths.includes(tab.path));
    if (!closing.length) return;
    const closingActive = closing.some((tab) => tab.path === pathname);
    if (closingActive && !confirmed) {
      const event = new CustomEvent('go-cinch-before-tab-close', {
        detail: { path: pathname },
        cancelable: true
      });
      if (!window.dispatchEvent(event)) return;
    }
    const next = tabs.filter((tab) => !closing.includes(tab));
    update(next);
    if (closingActive) {
      const activeIndex = tabs.findIndex((tab) => tab.path === pathname);
      router.push(
        tabs.slice(0, activeIndex).findLast((tab) => next.includes(tab))?.path ??
          next[0]?.path ??
          home
      );
    }
  }

  React.useEffect(() => {
    const close = (event: Event) => {
      closeTabs([(event as CustomEvent<{ path: string }>).detail.path], true);
    };
    window.addEventListener('go-cinch-close-tab', close);
    return () => window.removeEventListener('go-cinch-close-tab', close);
  });

  function pin(tab: OpenTab) {
    update(tabs.map((item) => (item.path === tab.path ? { ...item, pinned: !item.pinned } : item)));
  }

  function toggleMaximize(tab?: OpenTab) {
    if (!maximized && tab && tab.path !== pathname) {
      guardedNavigate(tab.path, () => {
        router.push(tab.path);
        setMaximized(true);
      });
      return;
    }
    setMaximized((current) => !current);
  }

  const refreshLabel = pick('Refresh page', '刷新页面');
  const maximizeLabel = maximized
    ? pick('Restore page size', '还原页面')
    : pick('Maximize page', '最大化页面');
  const closeLabel = pick('Close tab', '关闭标签');
  const pinLabel = (tab: OpenTab) =>
    tab.pinned ? pick('Unpin tab', '取消固定标签') : pick('Pin tab', '固定标签');

  function menu(tab: OpenTab, contextMenu = false) {
    const Item = contextMenu ? ContextMenuItem : DropdownMenuItem;
    const Separator = contextMenu ? ContextMenuSeparator : DropdownMenuSeparator;
    const index = tabs.indexOf(tab);
    const paths = (items: OpenTab[]) =>
      items.filter((item) => !item.pinned).map((item) => item.path);
    const left = paths(tabs.slice(0, index));
    const right = paths(tabs.slice(index + 1));
    const others = [...left, ...right];
    const all = paths(tabs);
    return (
      <>
        <Item disabled={tab.pinned} onClick={() => closeTabs([tab.path])}>
          <Icons.close /> {closeLabel}
        </Item>
        <Item disabled={tab.path === home} onClick={() => pin(tab)}>
          {tab.pinned ? <Icons.unpin /> : <Icons.pin />} {pinLabel(tab)}
        </Item>
        <Item onClick={() => toggleMaximize(tab)}>
          {maximized ? <Icons.minimize /> : <Icons.maximize />} {maximizeLabel}
        </Item>
        <Item disabled={tab.path !== pathname} onClick={() => window.location.reload()}>
          <Icons.refresh /> {refreshLabel}
        </Item>
        <Item onClick={() => window.open(tab.path, '_blank', 'noopener,noreferrer')}>
          <Icons.externalLink /> {pick('Open in new window', '在新窗口打开')}
        </Item>
        <Separator />
        <Item disabled={!left.length} onClick={() => closeTabs(left)}>
          <Icons.arrowToLeft /> {pick('Close left tabs', '关闭左侧标签页')}
        </Item>
        <Item disabled={!right.length} onClick={() => closeTabs(right)}>
          <Icons.arrowToRight /> {pick('Close right tabs', '关闭右侧标签页')}
        </Item>
        <Separator />
        <Item disabled={!others.length} onClick={() => closeTabs(others)}>
          <Icons.layoutColumns /> {pick('Close other tabs', '关闭其他标签页')}
        </Item>
        <Item disabled={!all.length} onClick={() => closeTabs(all)}>
          <Icons.arrowsExchange /> {pick('Close all tabs', '关闭全部标签页')}
        </Item>
      </>
    );
  }

  const activeTab = tabs.find((tab) => tab.path === pathname);
  if (options?.enable === false && !maximized) return null;
  return (
    <nav
      aria-label={pick('Opened pages', '已打开页面')}
      data-page-tabs=''
      data-maximized={maximized || undefined}
      className='sticky top-[var(--app-header-height)] z-20 flex h-[38px] shrink-0 items-stretch border-b bg-background'
    >
      <div
        className='no-scrollbar flex min-w-0 flex-1 items-end overflow-x-auto px-2 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
        onWheel={(event) => {
          if (options?.wheelable !== false && !event.deltaX)
            event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {tabs.map((tab) => {
          const active = pathname === tab.path;
          const routePath = routeKey(tab.path);
          const entry = grants?.entries.find((item) => item.menu_path === routePath);
          const resourceKey = entry?.menu_key.replace(':menu:', ':');
          const catalogName = resourceKey ? label('resources', resourceKey) : undefined;
          const title =
            catalogName && catalogName !== resourceKey ? catalogName : t(titleKeys[routePath]);
          const Icon = pageIcons[routePath];
          return (
            <ContextMenu key={tab.path}>
              <ContextMenuTrigger
                data-tab-item=''
                className={cn(
                  'group/tab flex h-full shrink-0 items-center rounded-t-md border-e border-border pe-2 text-sm',
                  active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
                )}
                draggable={options?.draggable !== false && !tab.pinned}
                onDragStart={(event) => {
                  dragging.current = tab.path;
                  event.dataTransfer.setData('text/plain', tab.path);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => {
                  dragging.current = null;
                }}
                onDragOver={(event) => {
                  if (dragging.current && !tab.pinned) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = tabs.findIndex(
                    (item) => item.path === dragging.current && !item.pinned
                  );
                  if (from < 0 || tab.pinned || tabs[from] === tab) return;
                  const next = [...tabs];
                  next.splice(from, 1);
                  next.splice(tabs.indexOf(tab), 0, tabs[from]);
                  update(next);
                }}
                onAuxClick={(event) => {
                  if (event.button === 1 && options?.middle_click_to_close === true)
                    closeTabs([tab.path]);
                }}
              >
                <button
                  type='button'
                  aria-current={active ? 'page' : undefined}
                  className='flex h-full items-center gap-1.5 rounded-t-md px-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring'
                  onClick={() => navigate(tab.path)}
                >
                  {options?.show_icon !== false && Icon && (
                    <Icon aria-hidden='true' className='size-4' />
                  )}
                  {title}
                  {tab.path.includes('?template=') ? ' #' + templateNumber(tab.path) : ''}
                </button>
                {tab.path !== home && (
                  <Button
                    type='button'
                    size='icon-xs'
                    variant='ghost'
                    className='size-3.5 w-0 overflow-hidden rounded-sm p-0 opacity-0 transition-[width,opacity,margin] group-hover/tab:me-0.5 group-hover/tab:w-3.5 group-hover/tab:opacity-100 focus-visible:me-0.5 focus-visible:w-3.5 focus-visible:opacity-100'
                    aria-label={pinLabel(tab)}
                    title={pinLabel(tab)}
                    onClick={() => pin(tab)}
                  >
                    {tab.pinned ? <Icons.unpin className='size-3.5' /> : <Icons.pin className='size-3.5' />}
                  </Button>
                )}
                {!tab.pinned && (
                  <Button
                    type='button'
                    size='icon-xs'
                    variant='ghost'
                    className='size-4 rounded-sm p-0'
                    aria-label={closeLabel}
                    title={closeLabel}
                    onClick={() => closeTabs([tab.path])}
                  >
                    <Icons.close />
                  </Button>
                )}
              </ContextMenuTrigger>
              <ContextMenuContent>{menu(tab, true)}</ContextMenuContent>
            </ContextMenu>
          );
        })}
      </div>
      <div className='flex shrink-0 items-stretch [&_button]:h-full [&_button]:rounded-none [&_button]:border-s-border'>
        {options?.show_more !== false && activeTab && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={pick('Tab actions', '标签页操作')}
                />
              }
            >
              <Icons.grid />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-max min-w-42'>
              {menu(activeTab)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {options?.show_refresh !== false && (
          <Button
            data-testid='refresh-active-page'
            size='icon'
            variant='ghost'
            aria-label={refreshLabel}
            title={refreshLabel}
            onClick={() => window.location.reload()}
          >
            <Icons.refresh />
          </Button>
        )}
        {(options?.show_maximize !== false || maximized) && (
          <Button
            size='icon'
            variant='ghost'
            aria-label={maximizeLabel}
            title={maximizeLabel}
            aria-pressed={maximized}
            onClick={() => toggleMaximize()}
          >
            {maximized ? <Icons.minimize /> : <Icons.maximize />}
          </Button>
        )}
      </div>
    </nav>
  );
}

function templateNumber(path: string) {
  return path.split('=')[1];
}
