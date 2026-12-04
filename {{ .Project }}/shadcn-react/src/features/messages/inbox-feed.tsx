'use client';
import { messagePermissions } from './permissions';
import { cn } from '@/lib/utils';
import MessageTypeIcon from './message-type-icon';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useRef, useState } from 'react';
import { useInboxFeed } from './use-inbox-feed';
import { useMsgLocale } from './locale';
import {
  AButton,
  ACheck,
  AdminConfirm,
  useAdminIdentity,
  useAdminText,
  useAdminTimezone,
  mutedClass
} from '@/features/system/components/admin-ui';
import { adminDate } from '@/features/admin/model';
export default function InboxFeed({
  onClose,
  initialTarget
}: {
  onClose?: () => void;
  initialTarget?: { id: number; title: string };
}) {
  const [target, setTarget] = useState(initialTarget);
  const autoOpen = useRef(initialTarget?.id);
  const viewport = useRef<HTMLDivElement>(null);
  const tr = useMsgLocale();
  const user = useAdminIdentity(),
    text = useAdminText(),
    zone = useAdminTimezone(),
    permissions = messagePermissions(user),
    can = (control: string) => permissions.control(false, control),
    f = useInboxFeed(permissions.inbox ? user?.id : undefined, viewport, can, target?.id),
    [suggestOpen, setSuggestOpen] = useState(false),
    [confirmation, setConfirmation] = useState<
      { read: boolean; ids: number[]; bulk?: boolean } | undefined
    >();
  useEffect(() => {
    if (f.loading || f.busy || !autoOpen.current) return;
    const row = f.rows.find((item) => item.id === autoOpen.current);
    if (row) {
      autoOpen.current = undefined;
      void f.toggle(row);
    }
  }, [f.loading, f.busy, f.rows, f.toggle]);
  const all = f.rows.length > 0 && f.rows.every((row) => f.selected.includes(row.id));
  function submit(value = f.draft) {
    setSuggestOpen(false);
    f.search(value);
  }
  const options = [
    ...f.history
      .filter((value) => value.toLocaleLowerCase().includes(f.draft.toLocaleLowerCase()))
      .map((value) => ({ value, history: true })),
    ...f.suggestions
      .filter((value) => !f.history.includes(value))
      .map((value) => ({ value, history: false }))
  ];
  return (
    <section
      className='flex h-full min-h-0 flex-col'
      data-testid='message-history'
      aria-label={text('msg.history')}
    >
      <header className='shrink-0 border-b px-[18px] pt-5 min-[601px]:px-7 min-[601px]:pt-6'>
        <div className='mb-3 flex items-center gap-2.5 text-xs text-muted-foreground'>
          <span>{text('msg.feedCenter')}</span>
          <span aria-hidden='true'>/</span>
          <span>{text('msg.history')}</span>
          {onClose && (
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              aria-label={text('msg.close')}
              className='-me-2.5 -my-2 ms-auto'
              onClick={onClose}
            >
              <Icons.close />
            </Button>
          )}
        </div>
        <div className='flex flex-wrap items-center gap-3'>
          <h2 className='text-[22px] font-semibold'>{text('msg.inbox')}</h2>
          {f.unread !== undefined && (
            <Badge variant='secondary' data-testid='inbox-unread'>
              {text('msg.count', { count: f.unread })}
            </Badge>
          )}
          {can('read-all') && (
            <Button
              size='sm'
              variant='link'
              className='ms-auto pr-0'
              disabled={f.busy || f.loading}
              onClick={() => void f.readAll()}
            >
              {text('msg.readAll')}
            </Button>
          )}
        </div>
        {target && (
          <div
            className='mt-4'
            role='group'
            aria-label={text('msg.activeFilters')}
            data-testid='inbox-active-filters'
          >
            <Badge variant='secondary' className='h-auto max-w-full gap-1 whitespace-normal'>
              <span className='min-w-0 wrap-anywhere'>
                {text('msg.messageFilter', { title: target.title })}
              </span>
              <Button
                type='button'
                size='icon-xs'
                variant='ghost'
                disabled={f.busy}
                aria-label={text('msg.clearMessageFilter')}
                onClick={() => {
                  autoOpen.current = undefined;
                  setTarget(undefined);
                }}
              >
                <Icons.close />
              </Button>
            </Badge>
          </div>
        )}
        {can('query') && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className={cn('relative', target ? 'mt-3' : 'mt-5')}
          >
            <input
              role='combobox'
              aria-autocomplete='list'
              aria-expanded={suggestOpen && options.length > 0}
              aria-label={text('msg.searchMessages')}
              placeholder={text('msg.searchMessages')}
              className='h-[38px] w-full rounded-lg border bg-transparent px-3 text-sm'
              value={f.draft}
              disabled={f.busy}
              onChange={(event) => {
                f.setDraft(event.target.value);
                setSuggestOpen(true);
              }}
              onClick={() => setSuggestOpen(true)}
              onFocus={() => {
                setSuggestOpen(true);
                f.cancelSearch();
              }}
              onBlur={() => {
                setSuggestOpen(false);
                f.scheduleSearch();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setSuggestOpen(false);
                }
              }}
            />
            {suggestOpen && (options.length > 0 || f.suggesting) && (
              <div
                className='absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-card p-2 shadow-lg'
                role='listbox'
              >
                {f.suggesting && (
                  <div aria-busy='true' className='h-10 animate-pulse rounded bg-muted' />
                )}
                {options.map((option) => (
                  <button
                    type='button'
                    role='option'
                    data-testid={option.history ? 'search-history-option' : undefined}
                    aria-selected={false}
                    key={option.value}
                    className='block w-full break-words rounded p-2 text-start text-sm hover:bg-muted/50'
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      f.setDraft(option.value);
                      submit(option.value);
                    }}
                  >
                    <Highlight value={option.value} query={f.draft} />
                    {option.history && (
                      <span className='ms-2 text-xs opacity-60'>{text('msg.searchHistory')}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </form>
        )}
        <div className='mt-2 flex flex-wrap items-center gap-1'>
          <div
            role='group'
            aria-label={text('msg.feedFilters')}
            className='flex flex-1 flex-wrap items-center gap-3 min-[601px]:gap-5'
          >
            {['all', 'unread', 'read', 'notice', 'system'].map((value) => (
              <button
                type='button'
                key={value}
                disabled={f.busy}
                aria-pressed={f.filter === value}
                className='border-b-2 border-transparent py-3.5 text-[13px] text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 aria-pressed:border-primary aria-pressed:text-primary'
                onClick={() => f.setFilter(value)}
              >
                {text(`msg.${value === 'all' ? 'feedAll' : value}`)}
              </button>
            ))}
          </div>
          {can('refresh') && (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={text('msg.refresh')}
              title={text('msg.refresh')}
              disabled={f.busy || f.loading}
              onClick={() => void f.refresh()}
            >
              <Icons.refresh />
            </Button>
          )}
          <Button
            size='sm'
            variant='ghost'
            disabled={f.busy || f.loading}
            aria-pressed={f.selecting}
            onClick={() => {
              f.setSelecting(!f.selecting);
              f.setSelected([]);
            }}
          >
            {text(f.selecting ? 'msg.cancel' : 'msg.select')}
          </Button>
        </div>
        {f.selecting && (
          <div className='flex flex-wrap items-center gap-2.5 border-t py-3'>
            <label className={cn(mutedClass, 'me-auto inline-flex items-center gap-2')}>
              <Checkbox
                aria-label={text('msg.feedSelectLoaded')}
                checked={all}
                indeterminate={!all && f.selected.length > 0}
                disabled={f.busy || f.loading || !f.rows.length}
                onCheckedChange={(checked) =>
                  f.setSelected(checked ? f.rows.map((row) => row.id) : [])
                }
              />
              {text('msg.feedSelectLoaded')}
            </label>
            {f.selected.length > 0 && (
              <>
                {can('mark-selected-read') && (
                  <AButton
                    testId='message-bulk-read'
                    disabled={f.busy || f.loading}
                    onClick={() => setConfirmation({ read: true, ids: f.selected, bulk: true })}
                  >
                    {text('msg.markRead')}
                  </AButton>
                )}
                {can('delete-selected') && (
                  <AButton
                    testId='message-bulk-delete'
                    danger
                    disabled={f.busy || f.loading}
                    onClick={() => setConfirmation({ read: false, ids: f.selected, bulk: true })}
                  >
                    {text('msg.deleteSelected')}
                  </AButton>
                )}
              </>
            )}
          </div>
        )}
      </header>
      <div
        ref={viewport}
        data-testid='inbox-scroll'
        className='min-h-0 flex-1 overflow-auto px-[18px] min-[601px]:px-7'
        style={{ overflowAnchor: 'none', overscrollBehavior: 'contain', scrollbarGutter: 'stable' }}
        aria-busy={f.loading || f.loadingMore}
        onScroll={() => {
          const node = viewport.current;
          if (node && !f.moreError && node.scrollHeight - node.scrollTop - node.clientHeight < 100)
            void f.more();
        }}
      >
        {f.updates && (
          <Button
            className='mt-4 w-full'
            variant='outline'
            disabled={f.busy || f.loading}
            onClick={() => void f.refresh()}
          >
            {text('msg.feedUpdates')}
          </Button>
        )}
        {f.error && (
          <FeedRetry label={text('msg.retry')} onRetry={() => void f.refresh()} />
        )}
        {f.loading && !f.rows.length ? (
          <div className='grid gap-7 py-7' aria-hidden='true'>
            {[1, 2, 3, 4].map((id) => (
              <div key={id} className='flex items-start gap-3.5'>
                <Skeleton className='mt-1 h-[38px] w-9 shrink-0' />
                <div className='min-w-0 flex-1 space-y-2'>
                  <Skeleton className='h-3 w-28' />
                  <Skeleton className='h-4 w-40 max-w-full' />
                  <Skeleton className='h-4 w-full' />
                  <Skeleton className='h-4 w-3/5' />
                </div>
              </div>
            ))}
          </div>
        ) : !f.rows.length && !f.error ? (
          <Empty className='my-16 p-0'>
            <EmptyHeader>
              <EmptyMedia>
                <Icons.inbox aria-hidden='true' className='size-10 text-muted-foreground' />
              </EmptyMedia>
              <EmptyDescription>
                {target
                  ? tr('focusUnavailable')
                  : text(
                      f.query
                        ? 'msg.feedNoMatch'
                        : f.filter === 'unread'
                          ? 'msg.feedNoUnread'
                          : 'msg.empty'
                    )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          f.rows.map((row, index) => (
            <div key={row.id}>
              {(!index ||
                adminDate(f.rows[index - 1].published_at, zone).slice(0, 10) !==
                  adminDate(row.published_at, zone).slice(0, 10)) && (
                <p className={cn(mutedClass, 'flex items-center gap-3 pt-5 pb-0.5 text-xs after:h-px after:flex-1 after:bg-border')}>
                  {adminDate(row.published_at, zone).slice(0, 10)}
                </p>
              )}
              <article
                data-testid='inbox-message'
                data-message-id={row.id}
                tabIndex={-1}
                aria-label={row.title}
                className={cn(
                  'flex items-start gap-3.5 border-b py-5 [&>:first-child]:mt-[3px]',
                  target?.id === row.id && 'bg-muted/35'
                )}
              >
                {f.selecting ? (
                  <ACheck
                    label={`${text('msg.select')} ${row.title}`}
                    checked={f.selected.includes(row.id)}
                    disabled={f.busy || f.loading}
                    onChange={(checked) =>
                      f.setSelected((old) =>
                        checked ? [...new Set([...old, row.id])] : old.filter((id) => id !== row.id)
                      )
                    }
                  />
                ) : (
                  <MessageTypeIcon type={row.type} label={text(`msg.${row.type}`)} />
                )}
                <div className='min-w-0 flex-1'>
                  <div className={cn(mutedClass, 'flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs')}>
                    <span>{text(`msg.${row.type}`)}</span>
                    <time className='tabular-nums'>{adminDate(row.published_at, zone)}</time>
                    <span className={cn('ms-auto inline-flex items-center gap-[5px] whitespace-nowrap', !row.read_at && 'text-primary')}>
                      {!row.read_at && <span aria-hidden='true' className='size-[5px] rounded-full bg-current' />}
                      <span>{text(row.read_at ? 'msg.read' : 'msg.unread')}</span>
                    </span>
                  </div>
                  <h3 className='my-[7px] text-[15px] font-semibold wrap-anywhere'>{row.title}</h3>
                  <p
                    id={`inbox-content-${row.id}`}
                    className={cn(
                      'text-[13px] leading-[1.8] break-words whitespace-pre-wrap',
                      !f.expanded.includes(row.id) && 'line-clamp-2 text-muted-foreground'
                    )}
                  >
                    {f.expanded.includes(row.id) ? row.content : row.summary}
                  </p>
                  {f.detailError === row.id && (
                    <FeedRetry label={text('msg.retry')} onRetry={() => void f.toggle(row)} />
                  )}
                  <div className='mt-2 flex flex-wrap items-center gap-3 [&>button]:h-auto [&>button]:px-0 [&>button]:py-[3px] [&>button]:text-xs'>
                    {can('view-detail') && (
                      <Button
                        type='button'
                        size='sm'
                        variant='link'
                        aria-expanded={f.expanded.includes(row.id)}
                        aria-controls={`inbox-content-${row.id}`}
                        aria-busy={f.detailLoading === row.id}
                        disabled={f.busy || f.loading || f.detailLoading !== undefined}
                        onClick={() => void f.toggle(row)}
                      >
                        {f.detailLoading === row.id && (
                          <Icons.spinner aria-hidden='true' className='motion-safe:animate-spin' />
                        )}
                        {text(f.expanded.includes(row.id) ? 'msg.feedCollapse' : 'msg.feedExpand')}
                      </Button>
                    )}
                    {!row.read_at && can('mark-read') && (
                      <Button
                        size='sm'
                        variant='link'
                        disabled={f.busy || f.loading}
                        onClick={() => void f.mark(row.id)}
                      >
                        {text('msg.markRead')}
                      </Button>
                    )}
                    {can('delete') && (
                      <Button
                        size='sm'
                        variant='ghost'
                        className='ms-auto text-muted-foreground'
                        disabled={f.busy || f.loading}
                        onClick={() => setConfirmation({ read: false, ids: [row.id] })}
                      >
                        {text('msg.delete')}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            </div>
          ))
        )}
        {f.rows.length > 0 && (
          <div className={cn(mutedClass, 'py-[22px] text-center text-xs')} aria-live='polite'>
            {f.loadingMore ? (
              <span className='inline-flex items-center gap-2'>
                <Icons.spinner className='size-4 motion-safe:animate-spin' aria-hidden='true' />
                {text('msg.feedLoadingMore')}
              </span>
            ) : f.moreError ? (
              <Button size='sm' variant='link' onClick={() => void f.more()}>
                {text('msg.retry')}
              </Button>
            ) : f.hasMore ? (
              <Button size='sm' variant='ghost' disabled={f.busy || f.loading} onClick={() => void f.more()}>
                {text('msg.feedLoadMore')}
              </Button>
            ) : (
              text('msg.feedEnd')
            )}
          </div>
        )}
      </div>
      <footer
        className={cn(
          mutedClass,
          'flex shrink-0 flex-wrap justify-between gap-2 border-t px-[18px] py-3.5 text-xs min-[601px]:px-7'
        )}
      >
        <span>{text('msg.feedShown', { count: f.rows.length, total: f.total })}</span>
        <span>{text('msg.feedOrder')}</span>
      </footer>
      <AdminConfirm
        open={!!confirmation}
        title={text(
          confirmation?.read
            ? 'msg.readSelectedConfirm'
            : (confirmation?.ids.length ?? 0) > 1
              ? 'msg.deleteSelectedConfirm'
              : 'msg.deleteConfirm'
        )}
        busy={f.busy}
        onClose={() => setConfirmation(undefined)}
        onConfirm={() => {
          if (confirmation)
            void f
              .bulk(confirmation.read, confirmation.ids, confirmation.bulk)
              .then(() => setConfirmation(undefined));
        }}
      />
    </section>
  );
}

function FeedRetry({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div role='status' className='mb-4 flex min-h-16 items-center justify-center'>
      <Button variant='outline' size='sm' onClick={onRetry}>
        {label}
      </Button>
    </div>
  );
}

function Highlight({ value, query }: { value: string; query: string }) {
  const needle = query.trim(),
    index = value.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
  return index < 0 || !needle ? (
    value
  ) : (
    <>
      {value.slice(0, index)}
      <mark className='bg-transparent font-semibold text-primary'>
        {value.slice(index, index + needle.length)}
      </mark>
      {value.slice(index + needle.length)}
    </>
  );
}
