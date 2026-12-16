'use client';
import { useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import InboxComponent from '@/features/messages/inbox-feed';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/features/i18n/locale-context';
import type { PermissionNavigation } from '@/features/auth/api';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { messagePermissions } from '@/features/messages/permissions';
import MessageTypeIcon from '@/features/messages/message-type-icon';
import {
  AButton,
  AdminDrawer,
  useAdminText,
  useAdminTimezone,
  useAdminIdentity,
  panelClass,
  mutedClass
} from '@/features/system/components/admin-ui';
import { adminDate } from '@/features/admin/model';
import ProfileActivity from './profile-activity';
import { msgApi, msgChanged, type Msg } from '@/features/messages/api/service';

const tabs = [
  { value: 'overview', Icon: Icons.grid },
  { value: 'account', Icon: Icons.contactCard },
  { value: 'security', Icon: Icons.shieldCheck }
] as const;

function visiblePages(nodes: PermissionNavigation[]): PermissionNavigation[] {
  return nodes.flatMap((node) => (node.menu_path ? [node] : visiblePages(node.children ?? [])));
}

export default function ProfileCenter({ children }: { children: ReactNode }) {
  const pageParams = useSearchParams();
  const { pick } = useLocale();
  const { label } = useCatalogLabels();
  const text = useAdminText(),
    user = useAdminIdentity(),
    [tab, setTab] = useState<(typeof tabs)[number]['value']>(
      pageParams.get('tab') === 'security' ||
        pageParams.get('focus') === 'email' ||
        pageParams.get('recover') === 'totp'
        ? 'security'
        : 'overview'
    ),
    [inbox, setInbox] = useState(false),
    [target, setTarget] = useState<Pick<Msg, 'id' | 'title'>>();
  const inboxAllowed = messagePermissions(user).inbox;
  const [unread, setUnread] = useState<number>();
  const inboxTrigger = useRef<HTMLElement>(null);

  const queryTab = pageParams.get('tab');
  const queryFocus = pageParams.get('focus');
  const queryRecover = pageParams.get('recover');
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- A recovery or focus link can change the query without leaving the profile.
    if (queryTab === 'security' || queryFocus === 'email' || queryRecover === 'totp')
      setTab('security');
  }, [queryTab, queryFocus, queryRecover]);

  useEffect(() => {
    if (!inboxAllowed) {
      // oxlint-disable-next-line react/set-state-in-effect -- Do not reopen the drawer after an inbox grant is revoked.
      setInbox(false);
      setUnread(undefined);
    }
  }, [inboxAllowed]);

  function openInbox(row?: Pick<Msg, 'id' | 'title'>) {
    if (!inboxAllowed) return;
    inboxTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTarget(row);
    setInbox(true);
  }

  function closeInbox() {
    setInbox(false);
    requestAnimationFrame(() => inboxTrigger.current?.focus({ preventScroll: true }));
  }

  const nav = useRef<HTMLDivElement>(null);
  const all = user?.permission.permission_scope === '*';
  const features = visiblePages(user?.permission.navigation ?? []).filter(
    (node) => node.menu_path !== '/msg/inbox' && node.menu_path !== '/profile'
  );
  const roleName = user?.role?.name;
  const identity = [
    [text('system.fields.username'), user?.username],
    [text('profile-center.accountId'), user?.id],
    [
      text('profile-center.permissionScope'),
      text(all ? 'profile-center.allPermissions' : 'profile-center.assignedPermissions')
    ]
  ];
  return (
    <div
      className='mx-auto grid w-full max-w-[1560px] items-start gap-[22px] min-[761px]:grid-cols-[220px_minmax(0,1fr)] min-[1101px]:grid-cols-[248px_minmax(0,1fr)]'
      data-testid='profile-center'
    >
      <aside
        className='min-w-0 rounded-lg border border-t-4 border-t-primary bg-card'
        data-testid='profile-identity'
      >
        <div className='px-6 pt-7 text-center'>
          <div className='mx-auto flex size-[76px] items-center justify-center rounded-full bg-primary/10 text-3xl text-primary'>
            {user?.username.slice(0, 1).toLocaleUpperCase()}
          </div>
          <h2 className='mt-[18px] mb-2.5 text-[22px] font-semibold wrap-anywhere'>
            {user?.username ?? '—'}
          </h2>
          {roleName && <Badge variant='outline'>{roleName}</Badge>}
          <div className='my-4 mb-[22px] text-xs text-muted-foreground'>
            <span className='wrap-anywhere'>{user?.code || '—'}</span>
          </div>
          {inboxAllowed && (
            <Button
              className='h-[38px] w-full justify-center gap-2'
              data-testid='profile-open-inbox'
              aria-label={text('profile-center.openInbox')}
              onClick={() => openInbox()}
            >
              <Icons.mail className='size-4' aria-hidden='true' />
              {text('msg.inbox')}
              {!!unread && <Badge variant='secondary'>{unread > 99 ? '99+' : unread}</Badge>}
            </Button>
          )}
        </div>
        <dl className='mx-6 mt-6 hidden border-t pt-4 text-xs min-[761px]:block'>
          {identity.map(([name, value]) => (
            <div key={name} className='flex justify-between gap-3 py-2'>
              <dt className={cn(mutedClass, 'shrink-0')}>{name}</dt>
              <dd className='text-end wrap-anywhere'>{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
        <div
          ref={nav}
          role='tablist'
          aria-label={pick('Profile', '个人中心')}
          tabIndex={-1}
          aria-orientation='vertical'
          className='grid grid-cols-3 gap-1.5 px-2.5 pt-[18px] pb-5 min-[761px]:grid-cols-1 min-[761px]:px-3.5 min-[761px]:pb-6'
          onKeyDown={(event) => {
            const direction = (
              { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
            )[event.key];
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? tabs.length - 1
                  : direction === undefined
                    ? -1
                    : (tabs.findIndex((item) => item.value === tab) + direction + tabs.length) %
                      tabs.length;
            if (next < 0) return;
            event.preventDefault();
            setTab(tabs[next].value);
            const buttons = nav.current?.querySelectorAll<HTMLButtonElement>('[role=tab]');
            buttons?.[next]?.focus();
          }}
        >
          {tabs.map(({ value, Icon }) => (
            <button
              role='tab'
              type='button'
              key={value}
              id={`profile-tab-${value}`}
              aria-controls={`profile-panel-${value}`}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              className='flex items-center justify-center gap-1.5 rounded-lg px-2 py-3 text-start text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-selected:bg-primary/10 aria-selected:text-primary min-[761px]:justify-start min-[761px]:gap-3 min-[761px]:px-3.5 min-[761px]:text-sm'
              onClick={() => setTab(value)}
            >
              <Icon className='size-4 shrink-0' aria-hidden='true' />
              {text(`profile-center.${value}`)}
            </button>
          ))}
        </div>
      </aside>
      <div className='min-w-0'>
        <section
          id='profile-panel-overview'
          role='tabpanel'
          hidden={tab !== 'overview'}
          aria-labelledby='profile-tab-overview'
        >
          <ProfileOverview
            key={user?.id}
            onInbox={openInbox}
            unread={unread}
            onUnread={setUnread}
          />
        </section>
        {tab !== 'overview' && (
          <section
            id={`profile-panel-${tab}`}
            role='tabpanel'
            aria-labelledby={`profile-tab-${tab}`}
          >
            {tab === 'account' ? (
              <section className={cn(panelClass, 'p-7')} data-testid='profile-account'>
                <h2 className='text-lg font-semibold'>{text('profile-center.account')}</h2>
                <dl className='my-6 grid gap-5 sm:grid-cols-2'>
                  {[
                    ['system.fields.username', user?.username],
                    ['system.fields.role', roleName],
                    ['profile-center.accountId', user?.id],
                    ['profile-center.accountCode', user?.code]
                  ].map(([key, value]) => (
                    <div key={String(key)}>
                      <dt className={mutedClass}>{text(String(key))}</dt>
                      <dd className='mt-2 break-words'>
                        {key === 'system.fields.role' && value ? (
                          <Badge variant='outline'>{value}</Badge>
                        ) : (
                          (value ?? '—')
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                {(features.length > 0 || inboxAllowed) && (
                  <div className='border-t pt-6'>
                    <h3 className='mb-4 font-medium'>
                      {text('profile-center.accessibleFeatures')}
                    </h3>
                    <div className='flex flex-wrap gap-2'>
                      {features.map((node) => (
                        <Badge key={node.resource_key} variant='outline'>
                          {label('resources', node.resource_key)}
                        </Badge>
                      ))}
                      {inboxAllowed && <Badge variant='outline'>{text('msg.inbox')}</Badge>}
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <section className={cn(panelClass, 'p-0')}>
                <h2 className='border-b px-[26px] pt-[22px] pb-[18px] text-lg font-semibold'>
                  {text('profile-center.security')}
                </h2>
                {children}
              </section>
            )}
          </section>
        )}
      </div>
      {inboxAllowed && inbox && (
        <AdminDrawer bare open title={text('msg.feedCenter')} onClose={closeInbox}>
          <InboxComponent initialTarget={target} onClose={closeInbox} />
        </AdminDrawer>
      )}
    </div>
  );
}
function ProfileOverview({
  onInbox,
  unread,
  onUnread
}: {
  onInbox: (row?: Pick<Msg, 'id' | 'title'>) => void;
  unread: number | undefined;
  onUnread: (count: number | undefined) => void;
}) {
  const text = useAdminText(),
    zone = useAdminTimezone(),
    user = useAdminIdentity();
  const userId = user?.id;
  const [messages, setMessages] = useState<Msg[]>([]),
    [messagesLoading, setMessagesLoading] = useState(true),
    [messagesError, setMessagesError] = useState(false),
    [retryMessages, setRetryMessages] = useState(0),
    [busy, setBusy] = useState(false);
  const permissions = messagePermissions(user);
  const canReadAll = permissions.control(false, 'read-all');
  const canViewDetail = permissions.control(false, 'view-detail');
  useEffect(() => {
    let active = true,
      run = 0;
    if (!userId || !permissions.inbox) return;
    async function load() {
      if (document.hidden) return;
      const current = ++run;
      setMessagesLoading(true);
      setMessagesError(false);
      try {
        const [list, count] = await Promise.allSettled([
          msgApi.list(false, {
            f: 'id,title,type,published_at,read_at',
            p: 1,
            s: 3
          }),
          msgApi.count(userId)
        ]);
        if (active && run === current) {
          setMessages(list.status === 'fulfilled' ? list.value.items : []);
          setMessagesError(list.status === 'rejected');
          onUnread(
            list.status === 'fulfilled' && count.status === 'fulfilled'
              ? count.value.count
              : undefined
          );
        }
      } catch {
        if (active && run === current) {
          setMessagesError(true);
          onUnread(undefined);
        }
      } finally {
        if (active && run === current) setMessagesLoading(false);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30000);
    window.addEventListener('cinch-msg-changed', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      run++;
      clearInterval(timer);
      window.removeEventListener('cinch-msg-changed', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [userId, permissions.inbox, retryMessages, onUnread]);
  async function readAll() {
    if (busy || !unread || !canReadAll) return;
    setBusy(true);
    try {
      await msgApi.readAll();
      msgChanged();
    } catch {
      setMessagesError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className='space-y-5'>
      {permissions.inbox && (
        <section
          className={cn(panelClass, 'p-0')}
          data-testid='profile-messages'
          aria-busy={messagesLoading}
        >
          <header className='flex min-h-16 items-center justify-between gap-3 px-6'>
            <div className='flex flex-wrap items-center gap-2'>
              <h2 className='text-base font-semibold'>{text('msg.inbox')}</h2>
              {unread !== undefined && (
                <Badge variant='outline' data-testid='profile-unread'>
                  {text('msg.count', { count: unread })}
                </Badge>
              )}
            </div>
            <Button variant='link' disabled={busy} onClick={() => onInbox()}>
              {text('profile-center.viewAll')}
            </Button>
          </header>
          {messagesError ? (
            <div className='flex items-center justify-between gap-3 px-6 pb-4' role='alert'>
              {text('msg.error')}
              <AButton onClick={() => setRetryMessages((value) => value + 1)}>
                {text('msg.retry')}
              </AButton>
            </div>
          ) : messagesLoading && !messages.length ? (
            <div className='mx-6 min-h-[200px] divide-y pb-2' aria-hidden='true'>
              {[0, 1, 2].map((index) => (
                <div className='flex items-start gap-3.5 py-[18px]' key={index}>
                  <Skeleton className='size-9 shrink-0 rounded-lg' />
                  <div className='grid min-w-0 flex-1 gap-2'>
                    <Skeleton className='h-4 w-3/4' />
                    <div className='flex gap-3'>
                      <Skeleton className='h-3 w-16' />
                      <Skeleton className='h-3 w-28' />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : messages.length ? (
            <div className='mx-6 min-h-[200px] divide-y pb-2'>
              {messages.map((row) => (
                <button
                  type='button'
                  className='group flex w-full items-start gap-3.5 py-[18px] text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50'
                  key={row.id}
                  aria-label={row.title}
                  data-read={!!row.read_at}
                  data-testid='profile-message'
                  disabled={busy || !canViewDetail}
                  onClick={() => onInbox(row)}
                >
                  <MessageTypeIcon type={row.type} label={text(`msg.${row.type}`)} />
                  <span className='grid min-w-0 flex-1 gap-1.5 text-sm'>
                    <span className={cn('truncate group-hover:text-primary', !row.read_at && 'font-semibold')}>
                      {row.title}
                    </span>
                    <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums'>
                      <span>{text(`msg.${row.type}`)}</span>
                      <time>{adminDate(row.published_at, zone)}</time>
                    </span>
                  </span>
                  {!row.read_at && (
                    <span
                      className='mt-2 size-1.5 shrink-0 rounded-full bg-primary'
                      aria-label={text('msg.unread')}
                    />
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className={cn(mutedClass, 'grid min-h-[200px] place-content-center gap-2 text-center')}>
              <Icons.inbox aria-hidden='true' className='mx-auto size-8' />
              <p>{text('msg.empty')}</p>
            </div>
          )}
          {!!unread && !messagesError && canReadAll && (
            <footer className='flex justify-end border-t px-6 py-2'>
              <Button
                variant='link'
                disabled={messagesLoading || busy}
                aria-busy={busy}
                onClick={() => void readAll()}
              >
                {text('msg.readAll')}
              </Button>
            </footer>
          )}
        </section>
      )}
      <ProfileActivity />
    </div>
  );
}
