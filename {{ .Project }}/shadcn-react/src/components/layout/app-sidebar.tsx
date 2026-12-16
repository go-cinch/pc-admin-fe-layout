'use client';

import { useCatalogLabels } from '@/features/permissions/catalog-context';
import type { PermissionNavigation } from '@/features/auth/api';
import { Icons } from '@/components/icons';
import { GoCinchLogo } from '@/components/go-cinch-logo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarRail,
  useSidebar
} from '@/components/ui/sidebar';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { usePreferences } from '@/features/preferences/context';
import { cn } from '@/lib/utils';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { navigationGroupIcons, pageIcons } from './navigation-icons';
import { useSidebarHover } from './layout-frame';

const systemItems = [
  { key: 'users', path: '/system/user', menu: '/system/user', icon: pageIcons['/system/user'] },
  {
    key: 'roles',
    path: '/system/role',
    menu: '/system/role',
    icon: pageIcons['/system/role']
  },
  {
    key: 'groups',
    path: '/system/user-group',
    menu: '/system/user-group',
    icon: pageIcons['/system/user-group']
  },
  {
    key: 'actions',
    path: '/system/action',
    menu: '/system/action',
    icon: pageIcons['/system/action']
  },
  {
    key: 'dictionaries',
    path: '/system/dictionary',
    menu: '/system/dictionary',
    icon: pageIcons['/system/dictionary']
  },
  {
    key: 'developer',
    path: '/system/developer',
    menu: '/system/developer',
    icon: pageIcons['/system/developer']
  },
  {
    key: 'messages',
    path: '/system/msg',
    menu: '/system/msg',
    icon: pageIcons['/system/msg']
  }
] as const;

const groupTitleKeys = {
  'admin:dashboard': 'dashboard',
  'admin:system': 'system',
  'admin:audit': 'audit'
} as const;

export default function AppSidebar() {
  const { label } = useCatalogLabels();
  const pathname = usePathname();
  const auth = useAuth();
  const { t, pick } = useLocale();
  const { state, toggleSidebar, isMobile } = useSidebar();
  const { settings, change } = usePreferences();
  const setHovered = useSidebarHover();
  const collapsed = state === 'collapsed';
  const pinned = settings.sidebar?.expand_on_hover !== false;
  const OverviewIcon = pageIcons['/dashboard/overview'];
  const menus = auth.user?.permission?.menus ?? [];
  const navigation = auth.user?.permission.navigation ?? [];
  const pathInSidebar = leafPages(navigation).some((item) => item.menu_path === pathname);
  const [lastSidebarPath, setLastSidebarPath] = React.useState(pathname);
  const expansionPath = pathInSidebar ? pathname : lastSidebarPath;

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Retain the active sidebar branch when navigating through the account menu.
    if (pathInSidebar) setLastSidebarPath(pathname);
  }, [pathname, pathInSidebar]);

  const allowed = (menu: string) => menus.includes('*') || menus.includes(menu);
  const visibleSystem = systemItems.filter((item) => allowed(item.menu));
  function menuLabel(kind: string, key: string) {
    const translated = label(kind, key);
    if (translated !== key) return translated;
    const group = groupTitleKeys[key as keyof typeof groupTitleKeys];
    if (group) return t(group);
    if (key === 'admin:system:user') return pick('User', '用户');
    if (key === 'admin:dashboard:overview') return t('overview');
    if (key === 'admin:dashboard:workspace') return t('workspace');
    const item = systemItems.find(
      (entry) => key === entry.path.replace(/^\//, 'admin:').replaceAll('/', ':')
    );
    return item ? t(item.key) : translated;
  }
  return (
    <Sidebar
      collapsible='icon'
      onMouseEnter={() => {
        if (!isMobile && !pinned) setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
    >
      <SidebarHeader className='h-[50px] justify-center overflow-hidden p-2 group-data-[state=expanded]:min-w-[calc(var(--sidebar-width)-1px)]'>
        <div className='flex items-center gap-2 px-2 font-semibold group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0'>
          <GoCinchLogo className='size-7 shrink-0' />
          <span className='truncate whitespace-nowrap group-data-[collapsible=icon]:hidden'>
            Go Cinch Admin
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className='group-data-[state=expanded]:min-w-[calc(var(--sidebar-width)-1px)]'>
          <SidebarMenu>
            {!navigation.length && allowed('/dashboard/overview') && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<Link href='/dashboard/overview' aria-label={t('overview')} />}
                  className='h-[42px] px-3'
                  tooltip={t('overview')}
                  isActive={pathname === '/dashboard/overview'}
                >
                  <OverviewIcon />
                  <span>{t('overview')}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            {navigation.length
              ? navigation.map((node) => (
                  <NavigationNode
                    key={node.resource_key}
                    node={node}
                    pathname={pathname}
                    expansionPath={expansionPath}
                    label={menuLabel}
                  />
                ))
              : visibleSystem.map((item) => (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      render={<Link href={item.path} aria-label={t(item.key)} />}
                      className='h-[42px] px-3'
                      tooltip={t(item.key)}
                      isActive={pathname === item.path}
                    >
                      <item.icon />
                      <span>{t(item.key)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      {!isMobile && (
        <SidebarFooter className='flex-row items-center justify-between px-3 py-2 group-data-[state=expanded]:min-w-[calc(var(--sidebar-width)-1px)] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2'>
          {settings.sidebar?.collapsed_button !== false && (
            <Button
              variant='ghost'
              size='icon-xs'
              className='bg-muted'
              data-layout-action='toggle-sidebar-collapse'
              aria-label={pick('Toggle sidebar', '切换侧边栏')}
              aria-pressed={collapsed}
              title={pick('Toggle sidebar', '切换侧边栏')}
              onClick={toggleSidebar}
            >
              {collapsed ? <Icons.chevronsRight /> : <Icons.chevronsLeft />}
            </Button>
          )}
          {!collapsed && settings.sidebar?.fixed_button !== false && (
            <Button
              variant='ghost'
              size='icon-xs'
              className='ms-auto bg-muted'
              aria-label={
                pinned ? pick('Unpin sidebar', '取消固定侧边栏') : pick('Pin sidebar', '固定侧边栏')
              }
              aria-pressed={pinned}
              onClick={() => {
                setHovered(pinned);
                change({ sidebar: { expand_on_hover: !pinned, collapsed: pinned } });
              }}
            >
              {pinned ? <Icons.pin /> : <Icons.unpin />}
            </Button>
          )}
        </SidebarFooter>
      )}
      <SidebarRail />
    </Sidebar>
  );
}

function NavigationNode({
  node,
  pathname,
  expansionPath,
  label,
  depth = 0
}: {
  node: PermissionNavigation;
  pathname: string;
  expansionPath: string;
  label: (kind: string, key: string) => string;
  depth?: number;
}) {
  const title = label('resources', node.resource_key);
  const Icon = pageIcons[node.menu_path ?? ''] ?? Icons.page;
  if (node.menu_path) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href={node.menu_path} aria-label={title} />}
          className={cn('h-[42px] px-3', depth > 0 && 'ps-9')}
          tooltip={title}
          isActive={pathname === node.menu_path}
        >
          <Icon />
          <span>{title}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }
  return (
    <NavigationGroup
      node={node}
      pathname={pathname}
      expansionPath={expansionPath}
      label={label}
      title={title}
      depth={depth}
    />
  );
}

function leafPages(children: PermissionNavigation[]): PermissionNavigation[] {
  return children.flatMap((child) => (child.menu_path ? [child] : leafPages(child.children ?? [])));
}

function NavigationGroup({
  node,
  pathname,
  expansionPath,
  label,
  title,
  depth
}: {
  node: PermissionNavigation;
  pathname: string;
  expansionPath: string;
  title: string;
  label: (kind: string, key: string) => string;
  depth: number;
}) {
  const { state, isMobile } = useSidebar();
  const pages = leafPages(node.children ?? []);
  const isActive = pages.some((item) => item.menu_path === pathname);
  const [manual, setManual] = React.useState<{ path: string; expanded: boolean }>();
  const expanded = manual?.path === expansionPath
    ? manual.expanded
    : pages.some((item) => item.menu_path === expansionPath);
  const id = React.useId();
  const GroupIcon = navigationGroupIcons[node.resource_key] ?? Icons.kanban;

  if (!isMobile && state === 'collapsed') {
    return (
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton aria-label={title} tooltip={title} isActive={isActive} />}
          >
            <GroupIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side='right'
            align='start'
            aria-label={title}
            className='w-max min-w-40'
          >
            {pages.map((item) => {
              const Icon = pageIcons[item.menu_path ?? ''] ?? Icons.page;
              const name = label('resources', item.resource_key);
              return (
                <DropdownMenuItem
                  key={item.resource_key}
                  render={<Link href={item.menu_path ?? '/'} aria-label={name} />}
                >
                  <Icon />
                  {name}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        aria-label={title}
        aria-expanded={expanded}
        aria-controls={id}
        className={cn('h-[42px] px-3', depth > 0 && 'ps-9')}
        onClick={() => setManual({ path: expansionPath, expanded: !expanded })}
      >
        <GroupIcon />
        <span className='min-w-0 flex-1 truncate whitespace-nowrap'>{title}</span>
        <Icons.chevronRight
          className={cn('ms-auto transition-transform', expanded ? '-rotate-90' : 'rotate-90')}
        />
      </SidebarMenuButton>
      <div id={id} hidden={!expanded}>
        <SidebarMenuSub className='mx-0 translate-x-0 border-s-0 px-0 py-0'>
          {node.children?.map((child) => (
            <NavigationNode
              key={child.resource_key}
              node={child}
              pathname={pathname}
              expansionPath={expansionPath}
              label={label}
              depth={depth + 1}
            />
          ))}
        </SidebarMenuSub>
      </div>
    </SidebarMenuItem>
  );
}
