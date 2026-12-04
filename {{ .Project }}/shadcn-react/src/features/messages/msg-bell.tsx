'use client';
import { IconMailCheck } from '@tabler/icons-react';
import { useAuth } from '@/features/auth/auth-context';
import { messagePermissions } from './permissions';
import MessageTypeIcon from './message-type-icon';
import { useState } from 'react';
import MessagePage from './message-page';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { useLocale } from '@/features/i18n/locale-context';
import { formatDateTime } from './date-time';
import { cn } from '@/lib/utils';
import { Icons } from '@/components/icons';
import { msgPreviewFields } from './api/service';
import { useMessages, useUnreadCount } from './use-messages';
import { useMsgLocale } from './locale';

const rowClass = 'grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-t p-3';

export default function MsgBell() {
  const tr = useMsgLocale(),
    count = useUnreadCount(),
    [open, setOpen] = useState(false),
    [historyOpen, setHistoryOpen] = useState(false),
    [target, setTarget] = useState<{ id: number; title: string }>();
  const { timezone } = useLocale();
  const zone =
    timezone === 'local' ? new Intl.DateTimeFormat().resolvedOptions().timeZone : timezone;
  const permissions = messagePermissions(useAuth().user);
  const can = (control: string) => permissions.control(false, control);
  const m = useMessages(false, open && permissions.inbox, msgPreviewFields, 5);
  const busy = m.busy || m.loading;
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              className='relative'
              variant='ghost'
              size='icon'
              aria-label={tr('inbox')}
              aria-description={(count ?? 0) > 0 ? tr('count', { count: count ?? 0 }) : undefined}
              title={tr('inbox')}
            />
          }
        >
          <Icons.notification className='size-4' aria-hidden='true' />
          {(count ?? 0) > 0 && (
            <span
              className='absolute end-0.5 top-0.5 size-2 rounded-full bg-primary'
              data-testid='message-unread-dot'
            />
          )}
        </PopoverTrigger>
        <PopoverContent
          align='end'
          sideOffset={8}
          className='w-max min-w-[min(18rem,calc(100vw-1.5rem))] max-w-[min(25rem,calc(100vw-1.5rem))] overflow-hidden p-0'
        >
          <section data-testid='notification-preview' aria-label={tr('notifications')}>
            <header className='flex items-center justify-between gap-4 px-4 py-3'>
              <h2 className='text-sm font-medium'>{tr('notifications')}</h2>
              {can('read-all') && (
                <Button
                  variant='ghost'
                  size='icon-sm'
                  disabled={busy || !m.rows.length || Boolean(m.error)}
                  aria-label={tr('readAll')}
                  title={tr('readAll')}
                  onClick={() => void m.readAll()}
                >
                  <IconMailCheck className='size-4' aria-hidden='true' />
                </Button>
              )}
            </header>
            {m.error && (
              <div role='alert' className='flex min-h-24 items-center justify-center p-6'>
                <Button size='sm' variant='link' onClick={() => void m.load()}>
                  {tr('retry')}
                </Button>
              </div>
            )}
            {m.loading ? (
              <ul aria-busy='true' aria-label={tr('loading')} className='max-h-90 overflow-y-auto'>
                {Array.from({ length: m.rows.length || 4 }, (_, index) => (
                  <li key={index} className={rowClass} aria-hidden='true'>
                    <Skeleton className='size-10 self-start' />
                    <div className='flex min-w-0 flex-col gap-1'>
                      <Skeleton className='h-5 w-24 max-w-full' />
                      <Skeleton className='h-5 w-32 max-w-full' />
                      <Skeleton className='h-5 w-28 max-w-full' />
                    </div>
                    <Skeleton className='size-6' />
                  </li>
                ))}
              </ul>
            ) : m.rows.length > 0 ? (
              <ul className='max-h-90 overflow-y-auto'>
                {m.rows.map((row) => (
                  <li
                    key={row.id}
                    aria-busy={m.busy}
                    className={cn(rowClass, 'relative hover:bg-accent')}
                  >
                    <div data-testid='notification-avatar' className='self-start'>
                      <MessageTypeIcon type={row.type} label={tr(row.type)} />
                    </div>
                    <button
                      type='button'
                      aria-label={row.title}
                      disabled={busy || !can('view-detail')}
                      className='flex min-w-0 flex-col gap-1 text-start enabled:after:absolute enabled:after:inset-0'
                      onClick={() => {
                        setOpen(false);
                        setTarget({ id: row.id, title: row.title });
                        setHistoryOpen(true);
                      }}
                    >
                      <span
                        data-testid='notification-title'
                        className='block w-full truncate text-sm font-semibold leading-5'
                      >
                        {row.title}
                      </span>
                      <span
                        data-testid='notification-content'
                        className='block w-full truncate text-xs leading-5 text-muted-foreground'
                      >
                        {row.summary ?? row.content}
                      </span>
                      <time className='block w-full truncate text-xs leading-5 text-muted-foreground'>
                        {formatDateTime(row.published_at, zone)}
                      </time>
                    </button>
                    {can(row.read_at ? 'delete' : 'mark-read') && (
                      <Button
                        size='icon-sm'
                        variant='ghost'
                        className={cn('relative z-10 size-6', row.read_at && 'text-destructive')}
                        disabled={busy}
                        aria-label={tr(row.read_at ? 'delete' : 'markRead')}
                        title={tr(row.read_at ? 'delete' : 'markRead')}
                        onClick={() => (row.read_at ? m.remove(row) : void m.mark(row))}
                      >
                        {row.read_at ? <Icons.circleX /> : <Icons.circleCheck />}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : !m.error ? (
              <p className='flex min-h-24 items-center justify-center p-6 text-sm text-muted-foreground'>
                {tr('empty')}
              </p>
            ) : null}
            <footer className='flex items-center justify-between gap-4 border-t px-4 py-3'>
              {can('delete-selected') && (
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={busy || !m.rows.length || Boolean(m.error)}
                  onClick={m.clearPreview}
                >
                  {tr('clear')}
                </Button>
              )}
              <Button
                size='sm'
                className='ms-auto'
                disabled={busy || !permissions.inbox}
                onClick={() => {
                  setOpen(false);
                  setTarget(undefined);
                  setHistoryOpen(true);
                }}
              >
                {tr('viewAll')}
              </Button>
            </footer>
          </section>
        </PopoverContent>
      </Popover>
      <Dialog
        open={!!m.confirmation}
        onOpenChange={(v) => {
          if (!v && !m.busy) m.setConfirmation('');
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{tr('confirm')}</DialogTitle>
          </DialogHeader>
          <p>
            {tr(m.confirmation === 'clear' ? 'clearPreviewConfirm' : 'deleteConfirm', {
              count: m.clearCount
            })}
          </p>
          <DialogFooter>
            <Button variant='outline' disabled={m.busy} onClick={() => m.setConfirmation('')}>
              {tr('cancel')}
            </Button>
            <Button disabled={m.busy} aria-busy={m.busy} onClick={() => void m.confirm()}>
              {tr('confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {historyOpen && <MessagePage embedded target={target} onClose={() => setHistoryOpen(false)} />}
    </>
  );
}
