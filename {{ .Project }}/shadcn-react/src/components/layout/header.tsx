'use client';
import { useDefaultPageSize } from '@/features/admin/page-size';

import { Avatar, AvatarBadge, AvatarFallback } from '@/components/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog';
import MsgBell from '@/features/messages/msg-bell';
import { Breadcrumbs } from '@/components/breadcrumbs';
import SearchInput from '@/components/search-input';
import { ThemeModeToggle } from '@/components/themes/theme-mode-toggle';
import { ThemeSelector } from '@/components/themes/theme-selector';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';

import { useSidebar } from '@/components/ui/sidebar';
import { useAuth } from '@/features/auth/auth-context';
import { messagePermissions } from '@/features/messages/permissions';
import { useLocale } from '@/features/i18n/locale-context';
import { LanguageMenu, LanguageMenuItems } from '@/features/i18n/language-menu';
import { TimezonePicker } from '@/features/preferences/timezone';
import { useTheme } from 'next-themes';
import { usePreferences } from '@/features/preferences/context';
import { toast } from 'sonner';
import { useCopyright } from '@/features/preferences/copyright-context';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import * as React from 'react';
import { clearSavedTabs } from './page-tabs';

async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

const defaultOrder = [
  'globalSearch',
  'preferences',
  'themeToggle',
  'languageToggle',
  'timezone',
  'fullscreen',
  'refresh',
  'notification',
  'lockScreenBtn',
  'logoutBtn'
];

function openLock() {
  window.dispatchEvent(new Event('shadcn-open-lock'));
}

export default function Header() {
  const auth = useAuth();
  const { pick } = useLocale();
  const [fullscreen, setFullscreen] = React.useState(false);
  const [preferencesOpen, setPreferencesOpen] = React.useState(false);
  const [logoutOpen, setLogoutOpen] = React.useState(false);
  const [selectedSection, setSelectedSection] = React.useState('appearance');
  const { isMobile, toggleSidebar } = useSidebar();

  const { settings, change, reset } = usePreferences();
  const { theme: resolvedColorMode } = useTheme();
  const effectiveThemeMode =
    settings.theme?.mode ??
    (resolvedColorMode === 'dark' ? 'dark' : resolvedColorMode === 'light' ? 'light' : 'auto');
  const effectiveLayout = settings.app?.layout ?? 'sidebar-nav';
  const defaultSize = useDefaultPageSize();
  const { preferences: copyright, update: updateCopyright } = useCopyright();

  React.useEffect(() => {
    const handleFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFullscreen);
    return () => document.removeEventListener('fullscreenchange', handleFullscreen);
  }, []);

  const fullContent = settings.app?.layout === 'full-content';
  const preferencesPosition = settings.app?.preferences_button_position ?? 'auto';
  const preferencesFixed =
    preferencesPosition === 'fixed' ||
    (preferencesPosition === 'auto' &&
      (fullContent || settings.header?.enable === false || settings.header?.hidden === true));
  const widget = settings.widget;
  const inboxAllowed = messagePermissions(auth.user).inbox;
  const widgetOrder = Array.isArray(widget?.order) ? widget.order : defaultOrder;
  const logoutPosition = widget?.logout_button_position ?? 'user-dropdown';
  const accountInitials = auth.user?.username.trim().slice(0, 2).toUpperCase();
  const lockShortcut =
    settings.shortcut_keys?.enable !== false &&
    settings.shortcut_keys?.global_lock_screen !== false &&
    (widget?.lock_screen_button_position ?? 'header') !== 'none';
  const logoutShortcut =
    settings.shortcut_keys?.enable !== false &&
    settings.shortcut_keys?.global_logout !== false &&
    logoutPosition !== 'none';
  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.altKey || event.repeat) return;
      if (lockShortcut && event.code === 'KeyL') {
        event.preventDefault();
        openLock();
      }
      if (logoutShortcut && event.code === 'KeyQ') {
        event.preventDefault();
        setLogoutOpen(true);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lockShortcut, logoutShortcut]);
  const preferencesButton = (
    <Button
      variant='ghost'
      size='icon'
      title={pick('Advanced settings', '高级配置')}
      aria-label={pick('Advanced settings', '高级配置')}
      aria-haspopup='dialog'
      aria-expanded={preferencesOpen}
      onClick={() => setPreferencesOpen(true)}
    >
      <Icons.settings />
    </Button>
  );
  const headerWidgets: Record<string, React.ReactNode> = {
    globalSearch: (widget?.global_search_button_position ?? 'header') === 'header' && (
      <SearchInput />
    ),
    preferences:
      !preferencesFixed &&
      (preferencesPosition === 'auto' || preferencesPosition === 'header') &&
      preferencesButton,
    themeToggle: (widget?.theme_toggle_button_position ?? 'header') === 'header' && (
      <ThemeModeToggle compact />
    ),
    languageToggle: (widget?.language_toggle_button_position ?? 'header') === 'header' && (
      <LanguageMenu />
    ),
    timezone: (widget?.timezone_button_position ?? 'header') === 'header' && (
      <TimezonePicker compact />
    ),
    fullscreen: (widget?.fullscreen_button_position ?? 'header') === 'header' && (
      <Button
        variant='ghost'
        size='icon'
        title={pick('Fullscreen', '全屏')}
        aria-label={pick('Fullscreen', '全屏')}
        onClick={() => void toggleFullscreen().catch(() => {})}
      >
        {fullscreen ? <Icons.minimize /> : <Icons.maximize />}
      </Button>
    ),
    refresh: widget?.refresh_button_position === 'header' && (
      <Button
        variant='ghost'
        size='icon'
        title={pick('Refresh page', '刷新页面')}
        aria-label={pick('Refresh page', '刷新页面')}
        onClick={() => window.location.reload()}
      >
        <Icons.refresh />
      </Button>
    ),
    notification: inboxAllowed &&
      (widget?.notification_button_position ?? 'header') === 'header' && <MsgBell />,
    lockScreenBtn: (widget?.lock_screen_button_position ?? 'header') === 'header' && (
      <Button
        variant='ghost'
        size='icon'
        title={pick('Lock screen', '锁定屏幕')}
        aria-label={pick('Lock screen', '锁定屏幕')}
        onClick={openLock}
      >
        <Icons.lock />
      </Button>
    ),
    logoutBtn: logoutPosition === 'header' && (
      <Button
        variant='ghost'
        size='icon'
        title={pick('Sign out', '退出登录')}
        aria-label={pick('Sign out', '退出登录')}
        onClick={() => setLogoutOpen(true)}
      >
        <Icons.logout />
      </Button>
    )
  };
  const preferencesPanel = (
    <Sheet
      open={preferencesOpen}
      onOpenChange={(open) => {
        setPreferencesOpen(open);
        if (!open) setSelectedSection('appearance');
      }}
    >
      <SheetContent className='w-full gap-0 sm:max-w-sm'>
        <SheetHeader className='flex-row items-center justify-between border-b pe-12'>
          <SheetTitle>{pick('Preferences', '偏好设置')}</SheetTitle>
          <div className='flex items-center gap-1'>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={pick('Reset preferences', '重置偏好设置')}
              title={pick('Reset preferences', '重置偏好设置')}
              onClick={() => void reset().catch((err) => toast.error(err.message))}
            >
              <Icons.refresh />
            </Button>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={pick('Pin preference navigation', '固定偏好导航')}
              aria-pressed={settings.app?.enable_sticky_preferences_navigation_bar !== false}
              onClick={() =>
                change({
                  app: {
                    enable_sticky_preferences_navigation_bar:
                      settings.app?.enable_sticky_preferences_navigation_bar === false
                  }
                })
              }
            >
              {settings.app?.enable_sticky_preferences_navigation_bar === false ? (
                <Icons.pin />
              ) : (
                <Icons.unpin />
              )}
            </Button>
          </div>
        </SheetHeader>
        <div className='min-h-0 flex-1 overflow-y-auto px-3 pb-4'>
          <div
            className={cn(
              'z-10 bg-popover py-2',
              settings.app?.enable_sticky_preferences_navigation_bar !== false && 'sticky top-0'
            )}
          >
            <nav
              aria-label={pick('Preference sections', '偏好设置分区')}
              className='no-scrollbar flex items-center gap-1 overflow-x-auto rounded-md border bg-muted p-1'
            >
              {[
                ['appearance', pick('Appearance', '外观')],
                ['layout', pick('Layout', '布局')],
                ['shortcuts', pick('Shortcuts', '快捷键')],
                ['general', pick('General', '通用')],
                ['custom', 'shadcn/ui']
              ].map(([section, label]) => (
                <Button
                  key={section}
                  variant='ghost'
                  size='sm'
                  className='shrink-0 px-2.5 text-xs whitespace-nowrap data-[selected=true]:bg-background'
                  aria-current={selectedSection === section ? 'location' : undefined}
                  data-selected={selectedSection === section}
                  onClick={() => {
                    setSelectedSection(section);
                    document
                      .getElementById('preferences-' + section)
                      ?.scrollIntoView({ block: 'start' });
                  }}
                >
                  {label}
                </Button>
              ))}
            </nav>
          </div>
          <section id='preferences-appearance' className='grid scroll-mt-12 gap-3 px-1 py-3'>
            <h3 className='text-base font-semibold'>{pick('Theme', '主题')}</h3>
            <div role='group' aria-label={pick('Theme', '主题')} className='grid grid-cols-3 gap-2'>
              {(['light', 'dark', 'auto'] as const).map((mode) => (
                <Button
                  key={mode}
                  size='sm'
                  variant='outline'
                  className={cn(
                    'h-16 flex-col gap-1 px-1',
                    effectiveThemeMode === mode &&
                      'border-primary! bg-primary/10! font-medium text-primary'
                  )}
                  aria-pressed={effectiveThemeMode === mode}
                  onClick={() => change({ theme: { mode } })}
                >
                  {mode === 'dark' ? (
                    <Icons.moon />
                  ) : mode === 'light' ? (
                    <Icons.sun />
                  ) : (
                    <Icons.brightness />
                  )}
                  {mode === 'auto'
                    ? pick('Follow system', '跟随系统')
                    : mode === 'dark'
                      ? pick('Dark', '深色')
                      : pick('Light', '浅色')}
                </Button>
              ))}
            </div>
            <h3 className='mt-3 text-base font-semibold'>{pick('Color scheme', '配色方案')}</h3>
            <ThemeSelector />
            <Label>{pick('Corner radius', '圆角')}</Label>
            <div role='group' aria-label={pick('Corner radius', '圆角')} className='flex gap-1'>
              {['0', '0.25', '0.5', '0.75', '1'].map((radius) => (
                <Button
                  key={radius}
                  size='sm'
                  variant={settings.theme?.radius === radius ? 'default' : 'outline'}
                  data-state={settings.theme?.radius === radius ? 'on' : 'off'}
                  onClick={() => change({ theme: { radius } })}
                >
                  {radius}
                </Button>
              ))}
            </div>
          </section>
          <section id='preferences-layout' className='grid scroll-mt-12 gap-3 border-t px-1 py-4'>
            <h3 className='text-base font-semibold'>{pick('Layout', '布局设置')}</h3>
            <div
              role='group'
              aria-label={pick('Layout', '布局')}
              className='grid grid-cols-2 gap-2'
            >
              {(['sidebar-nav', 'full-content'] as const).map((layout) => (
                <Button
                  type='button'
                  key={layout}
                  variant='outline'
                  className={cn(
                    'h-16 flex-col gap-1',
                    effectiveLayout === layout &&
                      'border-primary! bg-primary/10! font-medium text-primary'
                  )}
                  aria-pressed={effectiveLayout === layout}
                  onClick={() => change({ app: { layout } })}
                >
                  {layout === 'full-content' ? <Icons.maximize /> : <Icons.panelLeft />}
                  {layout === 'full-content'
                    ? pick('Full Content', '内容全屏')
                    : pick('Vertical', '垂直布局')}
                </Button>
              ))}
            </div>
            <div className='flex justify-between'>
              <Label htmlFor='persist-tabs'>{pick('Persist Tabs', '持久化标签页')}</Label>
              <Switch
                id='persist-tabs'
                checked={settings.tabbar?.persist !== false}
                onCheckedChange={(value) => change({ tabbar: { persist: value } })}
              />
            </div>
            <div className='flex justify-between'>
              <Label htmlFor='footer-visible'>{pick('Show footer', '显示页脚')}</Label>
              <Switch
                id='footer-visible'
                checked={settings.footer?.enable !== false}
                onCheckedChange={(value) => change({ footer: { enable: value } })}
              />
            </div>
            <h3 className='mt-5 font-medium'>{pick('Copyright', '版权设置')}</h3>
            <div className='mt-3 flex items-center justify-between'>
              <Label htmlFor='copyright-enabled'>{pick('Show copyright', '显示版权')}</Label>
              <Switch
                id='copyright-enabled'
                checked={copyright.enabled}
                onCheckedChange={(enabled) => updateCopyright({ enabled })}
              />
            </div>
            {(
              [
                ['date', pick('Date or year', '日期或年份')],
                ['company', pick('Company name', '公司名称')],
                ['companyLink', pick('Company link', '公司链接')],
                ['icp', pick('ICP text', 'ICP备案文本')],
                ['icpLink', pick('ICP link', 'ICP备案链接')]
              ] as const
            ).map(([key, label]) => (
              <div className='mt-3 space-y-1.5' key={key}>
                <Label htmlFor={`copyright-${key}`}>{label}</Label>
                <Input
                  id={`copyright-${key}`}
                  key={copyright[key]}
                  defaultValue={copyright[key]}
                  onBlur={(event) => {
                    if (event.target.value !== copyright[key])
                      updateCopyright({ [key]: event.target.value });
                  }}
                />
              </div>
            ))}
          </section>
          <section
            id='preferences-shortcuts'
            className='grid scroll-mt-12 gap-3 border-t px-1 py-4'
          >
            <h3 className='text-base font-semibold'>{pick('Shortcut Keys', '快捷键')}</h3>
            <PreferenceSwitch
              id='shortcut-enabled'
              label={pick('Enable shortcuts', '启用快捷键')}
              checked={settings.shortcut_keys?.enable !== false}
              onChange={(value) => change({ shortcut_keys: { enable: value } })}
            />
            <PreferenceSwitch
              id='shortcut-search'
              label={pick('Global search', '全局搜索')}
              checked={settings.shortcut_keys?.global_search !== false}
              onChange={(value) => change({ shortcut_keys: { global_search: value } })}
            />
            <PreferenceSwitch
              id='shortcut-lock'
              label={pick('Lock screen', '锁定屏幕')}
              checked={settings.shortcut_keys?.global_lock_screen !== false}
              onChange={(value) => change({ shortcut_keys: { global_lock_screen: value } })}
            />
            <PreferenceSwitch
              id='shortcut-logout'
              label={pick('Logout', '退出登录')}
              checked={settings.shortcut_keys?.global_logout !== false}
              onChange={(value) => change({ shortcut_keys: { global_logout: value } })}
            />
          </section>
          <section id='preferences-general' className='grid scroll-mt-12 gap-3 border-t px-1 py-4'>
            <h3 className='text-base font-semibold'>{pick('General', '通用')}</h3>
            <TimezonePicker settingsEntry />
          </section>
          <section id='preferences-custom' className='grid scroll-mt-12 gap-3 border-t px-1 py-4'>
            <h3 className='text-base font-semibold'>shadcn/ui</h3>
            <div className='flex justify-between'>
              <Label htmlFor='form-fullscreen'>
                {pick('Enable form fullscreen mode', '启用表单全屏模式')}
              </Label>
              <Switch
                id='form-fullscreen'
                checked={settings.custom?.enable_form_fullscreen !== false}
                onCheckedChange={(value) => change({ custom: { enable_form_fullscreen: value } })}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='default-table-size'>
                {pick('Default page size', '默认每页条数')}
              </Label>
              <Input
                id='default-table-size'
                type='number'
                min={10}
                max={200}
                step={10}
                key={defaultSize}
                defaultValue={defaultSize}
                onBlur={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 10 && value <= 200 && value % 10 === 0) {
                    if (value !== defaultSize) change({ custom: { default_table_size: value } });
                  } else event.target.value = String(defaultSize);
                }}
              />
            </div>
          </section>
        </div>
        <SheetFooter className='flex-row items-center border-t p-2'>
          {settings.app?.enable_copy_preferences !== false && (
            <Button
              size='sm'
              className='flex-1'
              onClick={() => {
                void navigator.clipboard
                  .writeText(JSON.stringify(settings, null, 2))
                  .then(() => toast.success(pick('Preferences copied', '已复制偏好设置')))
                  .catch(() => toast.error(pick('Could not copy preferences', '无法复制偏好设置')));
              }}
            >
              <Icons.copy /> {pick('Copy preferences', '复制偏好设置')}
            </Button>
          )}
          <Button
            variant='ghost'
            size='sm'
            className='flex-1'
            onClick={() => {
              if (auth.user) {
                clearSavedTabs(auth.user.id);
                for (const prefix of ['shadcn-system-filter-history:', 'shadcn-nav-history:'])
                  localStorage.removeItem(prefix + auth.user.id);
              }
              void auth.signOut(false);
            }}
          >
            {pick('Clear Cache & Logout', '清空缓存 & 退出登录')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
  return (
    <>
      <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pick('Prompt', '提示')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pick('Do you want to logout?', '是否退出登录？')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{pick('Cancel', '取消')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setLogoutOpen(false);
                void auth.signOut();
              }}
            >
              {pick('Confirm', '确认')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {preferencesFixed && (
        <div className='fixed end-0 top-1/2 z-30 -translate-y-1/2 rounded-s-lg border bg-background p-1 shadow-md'>
          {preferencesButton}
        </div>
      )}
      {preferencesPanel}
      <header
        role='banner'
        className='sticky top-0 z-30 flex h-[50px] shrink-0 items-center justify-between gap-2 border-b bg-background px-2'
      >
        <div className='flex min-w-0 items-center gap-2'>
          {settings.sidebar?.enable !== false && (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={pick('Show or hide sidebar', '显示或隐藏侧边栏')}
              aria-pressed={settings.sidebar?.hidden === true}
              onClick={() => {
                if (isMobile) toggleSidebar();
                else change({ sidebar: { hidden: settings.sidebar?.hidden !== true } });
              }}
            >
              {settings.sidebar?.hidden ? <Icons.expandMenu /> : <Icons.collapseMenu />}
            </Button>
          )}
          {settings.breadcrumb?.enable !== false && (
            <div className='hidden lg:block'>
              <Breadcrumbs />
            </div>
          )}
        </div>
        <div className='flex shrink-0 items-center gap-1'>
          {widgetOrder.map((key) => (
            <React.Fragment key={key}>{headerWidgets[key]}</React.Fragment>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon'
                  className='me-2 size-10 rounded-full'
                  data-testid='user-avatar'
                  aria-label={auth.user?.username || pick('Account', '账户')}
                />
              }
            >
              <Avatar className='size-8'>
                <AvatarFallback>{accountInitials}</AvatarFallback>
                <AvatarBadge aria-hidden='true' className='bg-emerald-500' />
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='min-w-60'>
              <DropdownMenuGroup>
                <DropdownMenuLabel className='flex items-center gap-2 p-3'>
                  <Avatar className='size-12'>
                    <AvatarFallback>{accountInitials}</AvatarFallback>
                    <AvatarBadge aria-hidden='true' className='bg-emerald-500' />
                  </Avatar>
                  <span className='grid min-w-0 gap-0.5'>
                    <span className='wrap-anywhere font-semibold text-foreground'>{auth.user?.username}</span>
                    <span className='text-xs'>Go Cinch Admin</span>
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className='min-h-10 gap-4 px-4'
                  render={<Link href='/profile' aria-label={pick('Profile', '个人中心')} />}
                >
                  <Icons.user />
                  {pick('Profile', '个人中心')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {preferencesPosition === 'user-dropdown' && (
                <DropdownMenuItem onClick={() => setPreferencesOpen(true)}>
                  <Icons.settings /> {pick('Preferences', '偏好设置')}
                </DropdownMenuItem>
              )}
              {widget?.global_search_button_position === 'user-dropdown' && (
                <DropdownMenuItem
                  onClick={() => window.dispatchEvent(new Event('shadcn-navigation-search'))}
                >
                  <Icons.search /> {pick('Search', '搜索')}
                </DropdownMenuItem>
              )}
              {widget?.language_toggle_button_position === 'user-dropdown' && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Icons.language /> {pick('Switch language', '切换语言')}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <LanguageMenuItems />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {widget?.fullscreen_button_position === 'user-dropdown' && (
                <DropdownMenuItem onClick={() => void toggleFullscreen().catch(() => {})}>
                  <Icons.maximize /> {pick('Fullscreen', '全屏')}
                </DropdownMenuItem>
              )}
              {widget?.refresh_button_position === 'user-dropdown' && (
                <DropdownMenuItem onClick={() => window.location.reload()}>
                  <Icons.refresh /> {pick('Refresh page', '刷新页面')}
                </DropdownMenuItem>
              )}
              {widget?.lock_screen_button_position === 'user-dropdown' && (
                <DropdownMenuItem onClick={openLock}>
                  <Icons.lock /> {pick('Lock Screen', '锁定屏幕')}
                </DropdownMenuItem>
              )}
              {logoutPosition === 'user-dropdown' && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className='min-h-10 gap-4 px-4' onClick={() => setLogoutOpen(true)}>
                    <Icons.logout />
                    {pick('Logout', '退出登录')}
                    {logoutShortcut && (
                      <DropdownMenuShortcut aria-hidden='true'>Alt Q</DropdownMenuShortcut>
                    )}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </>
  );
}

function PreferenceSwitch({
  id,
  label,
  checked,
  onChange
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className='flex items-center justify-between gap-2'>
      <Label htmlFor={id}>{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
