'use client';
import { IconLayoutSidebarRightExpand } from '@tabler/icons-react';
import { cn } from '@/lib/utils';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminNow } from '@/features/admin/clock';
import { useEffect, useState } from 'react';
import { msgApi, type Msg } from '@/features/messages/api/service';
import MessageRecipients from './message-recipients';
import {
  ACheck,
  useAdminText,
  useAdminTimezone,
  mutedClass
} from '@/features/system/components/admin-ui';
import { adminDate } from '@/features/admin/model';
export default function SentWorkspace({
  rows,
  listLoadedAt,
  loading,
  busy,
  checked,
  onCheck,
  onView,
  onDelete,
  visible,
  density,
  total,
  bordered,
  striped,
  sticky,
  selectionVisible
}: {
  rows: Msg[];
  listLoadedAt: number;
  loading: boolean;
  busy: boolean;
  checked: number[];
  onCheck: (ids: number[]) => void;
  onView?: (row: Msg) => void;
  onDelete?: (row: Msg) => void;
  visible: string[];
  density: string;
  total: number;
  bordered: boolean;
  striped: boolean;
  sticky: boolean;
  selectionVisible: boolean;
}) {
  const text = useAdminText(),
    zone = useAdminTimezone(),
    [id, setId] = useState<number>(),
    [detail, setDetail] = useState<Msg>(),
    [detailLoadedAt, setDetailLoadedAt] = useState(0),
    [detailLoading, setDetailLoading] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const now = useAdminNow(
    [...rows.map((row) => row.expired_at), detail?.expired_at],
    Math.max(listLoadedAt, detailLoadedAt)
  );
  const allSelected = rows.length > 0 && rows.every((row) => checked.includes(row.id));
  const rowPadding = density === 'compact' ? 'py-2.5' : density === 'loose' ? 'py-6' : 'py-[18px]';
  const listLoading = loading && !rows.length;
  const canView = Boolean(onView);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    if (!rows.some((row) => row.id === id)) setId(rows[0]?.id);
  }, [rows, id]);
  useEffect(() => {
    let active = true;
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setDetail(undefined);
    setError(false);
    setDetailLoading(Boolean(id && canView));
    if (!id || !canView) return;
    msgApi
      .get(id, true)
      .then((row) => {
        if (active) {
          setDetailLoadedAt(Date.now());
          setDetail(row);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, retry, canView]);
  if (!loading && !rows.length) return <PreviewEmpty label={text('msg.empty')} />;
  return (
    <div
      className={cn(
        'grid min-h-[570px] overflow-hidden rounded-lg min-[761px]:grid-cols-[minmax(250px,0.8fr)_minmax(0,1fr)] min-[1101px]:grid-cols-[minmax(280px,0.83fr)_minmax(0,1.25fr)]',
        bordered && 'border'
      )}
      data-testid='message-sent-workspace'
    >
      <section
        className='max-h-[350px] min-w-0 overflow-auto border-b min-[761px]:max-h-[750px] min-[761px]:border-r min-[761px]:border-b-0'
        data-testid='message-sent-list'
        aria-label={text('msg.publishedRecords')}
      >
        <div
          className={cn(
            'z-1 flex items-center gap-3 border-b bg-card p-4',
            sticky && 'sticky top-0'
          )}
        >
          {selectionVisible ? (
            <label className='inline-flex items-center gap-2 text-sm font-medium'>
              <Checkbox
                aria-label={text('msg.selectAll')}
                checked={allSelected}
                indeterminate={!allSelected && checked.length > 0}
                disabled={loading || busy || !rows.length}
                onCheckedChange={(value) => onCheck(value ? rows.map((row) => row.id) : [])}
              />
              {text('msg.publishedRecords')}
            </label>
          ) : (
            <strong className='text-sm'>{text('msg.publishedRecords')}</strong>
          )}
          <span className='ms-auto text-xs text-muted-foreground'>
            {text('system.table.total', { count: total })}
          </span>
        </div>
        {listLoading && (
          <div aria-hidden='true'>
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className={cn('flex gap-2.5 border-b px-4', rowPadding)}>
                {selectionVisible && <Skeleton className='mt-1 size-4 shrink-0' />}
                <div className='min-w-0 flex-1 space-y-2'>
                  <Skeleton className='h-5 w-24' />
                  <Skeleton className='h-4 w-36 max-w-full' />
                  <Skeleton className='h-4 w-full' />
                  <Skeleton className='h-3 w-28' />
                </div>
              </div>
            ))}
          </div>
        )}
        {rows.map((row) => (
          <article
            key={row.id}
            className={cn(
              'relative flex items-start gap-2.5 border-b px-4 hover:bg-muted/50',
              rowPadding,
              striped && 'even:bg-muted/35',
              row.id === id && canView && 'bg-muted/50 before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:bg-primary'
            )}
            data-testid={`message-sent-item-${row.id}`}
          >
            {selectionVisible && (
              <ACheck
                label={`${text('msg.select')} ${row.title}`}
                checked={checked.includes(row.id)}
                disabled={loading || busy}
                onChange={(value) =>
                  onCheck(
                    value
                      ? [...new Set([...checked, row.id])]
                      : checked.filter((id) => id !== row.id)
                  )
                }
              />
            )}
            <button
              type='button'
              className='min-w-0 flex-1 text-start aria-pressed:text-primary'
              aria-pressed={row.id === id && canView}
              disabled={loading || busy || !canView}
              onClick={() => {
                if (row.id === id) setRetry((value) => value + 1);
                else setId(row.id);
              }}
            >
              <div className='flex flex-wrap gap-2 text-xs opacity-70'>
                {visible.includes('type') && (
                  <span className='rounded border px-2 py-1'>{text(`msg.${row.type}`)}</span>
                )}
                {visible.includes('scope') && (
                  <span className='rounded border px-2 py-1'>{text(`msg.${row.scope}`)}</span>
                )}
                {row.expired_at && row.expired_at <= now && <span>{text('msg.expired')}</span>}
              </div>
              <strong className='mt-2 block text-sm wrap-anywhere'>{row.title}</strong>
              <p className={cn(mutedClass, 'mt-2 line-clamp-2 wrap-anywhere')}>{row.summary}</p>
              {visible.includes('published_at') && (
                <time className='mt-3 block text-xs opacity-60'>
                  {adminDate(row.published_at, zone)}
                </time>
              )}
            </button>
          </article>
        ))}
      </section>
      <section
        className='max-h-[750px] min-w-0 overflow-auto p-6'
        data-testid='message-sent-preview'
        aria-label={text('msg.preview')}
        aria-busy={detailLoading || listLoading}
      >
        <header className='mb-5 flex items-center gap-2 text-sm text-muted-foreground'>
          <Icons.mailOpen className='size-4' />
          <h2 className='font-semibold'>{text('msg.preview')}</h2>
          {id && canView && <span>#{id}</span>}
          {detail && onView && (
            <Button
              className='ms-auto'
              size='icon-sm'
              variant='ghost'
              aria-label={text('msg.detail')}
              title={text('msg.detail')}
              onClick={() => onView(detail)}
            >
              <IconLayoutSidebarRightExpand aria-hidden='true' />
            </Button>
          )}
        </header>
        {detailLoading || listLoading ? (
          <div aria-hidden='true'>
            <Skeleton className='h-5 w-16' />
            <Skeleton className='my-4 h-7 w-44 max-w-full' />
            <Skeleton className='h-4 w-52 max-w-full' />
            <div className='my-6 space-y-2'>
              <Skeleton className='h-4 w-full' />
              <Skeleton className='h-4 w-2/3' />
            </div>
            <div className='space-y-3 rounded-lg border p-4'>
              <Skeleton className='h-5 w-24' />
              <Skeleton className='h-4 w-48 max-w-full' />
            </div>
            <div className='mt-5 border-t pt-4'>
              <Skeleton className='h-4 w-28' />
            </div>
          </div>
        ) : error ? (
          <div role='status' className='mb-4 flex min-h-16 items-center justify-center'>
            <Button variant='outline' onClick={() => setRetry((value) => value + 1)}>
              {text('msg.retry')}
            </Button>
          </div>
        ) : detail ? (
          <>
            <div className='flex flex-wrap gap-2 text-xs'>
              <span className='rounded border px-2 py-1'>{text(`msg.${detail.type}`)}</span>
              {detail.expired_at && detail.expired_at <= now && <span>{text('msg.expired')}</span>}
            </div>
            <h3 className='my-4 break-words text-xl font-semibold'>{detail.title}</h3>
            <p className={mutedClass}>
              {text('msg.published')}: {adminDate(detail.published_at, zone)} · {text('msg.sender')}
              : {detail.sender_id ?? '—'}
            </p>
            <div className='my-6 whitespace-pre-wrap break-words text-sm leading-7'>
              {detail.content}
            </div>
            <section className='rounded-lg border p-4'>
              <h4 className='mb-3 font-semibold'>
                {text('msg.scope')}: {text(`msg.${detail.scope}`)}
              </h4>
              {detail.scope === 'all' ? (
                <p className={mutedClass}>{text('msg.broadcastHint')}</p>
              ) : (
                <>
                  <p className={mutedClass}>
                    {text('msg.recipients')} ·{' '}
                    {text('msg.recipientCount', {
                      count: detail.recipients?.length ?? detail.recipient_ids?.length ?? 0
                    })}
                  </p>
                  <div className='mt-3'>
                    <MessageRecipients recipients={detail.recipients} />
                  </div>
                </>
              )}
            </section>
            <footer className='mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4'>
              <span className={mutedClass}>
                {text('msg.expiry')}:{' '}
                {detail.expired_at ? adminDate(detail.expired_at, zone) : text('msg.noExpiry')}
              </span>
              {onDelete && (
                <Button
                  variant='link'
                  className='text-destructive'
                  disabled={loading || busy}
                  onClick={() => onDelete(detail)}
                >
                  {text('msg.deleteGlobal')}
                </Button>
              )}
            </footer>
          </>
        ) : (
          <PreviewEmpty label={text('msg.selectPreview')} />
        )}
      </section>
    </div>
  );
}

function PreviewEmpty({ label }: { label: string }) {
  return (
    <Empty className='min-h-48'>
      <EmptyHeader>
        <EmptyMedia>
          <Icons.inbox className='size-10 text-muted-foreground' aria-hidden='true' />
        </EmptyMedia>
        <EmptyDescription>{label}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
