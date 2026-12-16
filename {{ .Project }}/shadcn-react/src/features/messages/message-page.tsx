'use client';
import SentSummary from './sent-summary';
import { messagePermissions } from './permissions';
import SentWorkspace from './sent-workspace';
import MessageSearch from './message-search';
import MessageRecipients from './message-recipients';

import InboxFeed from './inbox-feed';
import { AdminDrawer, useAdminText } from '@/features/system/components/admin-ui';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import PageContainer from '@/components/layout/page-container';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { StyledSelect } from '@/features/system/components/record-selects';
import ResultToolbar, { type Density } from '@/features/system/components/result-toolbar';
import ResultPagination from '@/features/system/components/result-pagination';
import { cn } from '@/lib/utils';
import { useMessages } from './use-messages';
import { useMsgLocale } from './locale';
import { formatDateTime } from './date-time';
import ComposeMessage from './compose-message';
function LegacyMessagePage({
  sent = false,
  embedded = false,
  onClose
}: {
  sent?: boolean;
  embedded?: boolean;
  onClose?: () => void;
}) {
  const auth = useAuth(),
    tr = useMsgLocale(),
    { pick, timezone } = useLocale(),
    router = useRouter();
  const closeHistory = () => (onClose ? onClose() : router.replace('/dashboard/overview'));
  const zone =
    timezone === 'local' ? new Intl.DateTimeFormat().resolvedOptions().timeZone : timezone;
  const permissions = messagePermissions(auth.user);
  const readable = sent ? permissions.read : permissions.inbox,
    deletable = permissions.control(sent, 'delete');
  const [sentView, setSentView] = useState('split'),
    [summaryRevision, setSummaryRevision] = useState(0);
  const [visible, setVisible] = useState(['type', 'scope', 'published_at']);
  const [selectionVisible, setSelectionVisible] = useState(true);
  const fields = [
    ...new Set([
      'id',
      'title',
      ...visible,
      ...(sent ? ['expired_at'] : ['read_at']),
      ...(sent && sentView === 'split' ? ['summary'] : [])
    ])
  ].join(',');
  const m = useMessages(sent, readable, fields);
  const text = useAdminText();
  const [checkedKeys, setCheckedKeys] = useState<number[]>([]);
  const checkedVisible = checkedKeys.filter((id) => m.rows.some((row) => row.id === id));
  const allChecked = m.rows.length > 0 && checkedVisible.length === m.rows.length;
  const partial = checkedVisible.length > 0 && !allChecked;
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reset row selection when the result-page context changes
    setCheckedKeys([]);
  }, [sent, m.page, m.size, m.type, m.status]);
  const [density, setDensity] = useState<Density>('default');
  const [bordered, setBordered] = useState(true),
    [striped, setStriped] = useState(true),
    [sticky, setSticky] = useState(true),
    [fullscreen, setFullscreen] = useState(false);
  const body = (
    <div
      className={cn(
        'space-y-5',
        fullscreen && 'fixed inset-0 z-40 overflow-auto bg-background p-6'
      )}
    >
      {sent && <SentSummary allowed={readable} revision={summaryRevision} />}
      {readable && (
        <form
          noValidate
          className='flex flex-wrap items-center gap-4 rounded-lg border bg-card p-4'
          onSubmit={(e) => {
            e.preventDefault();
            void m.load();
          }}
        >
          {sent && <MessageSearch value={m.query} onSearch={m.setQuery} />}
          {!sent && (
            <div className='w-60 space-y-2'>
              <Label>{tr('read')}</Label>
              <StyledSelect
                ariaLabel={tr('read')}
                value={m.status}
                onChange={m.setStatus}
                options={['', 'unread', 'read'].map((value) => ({
                  value,
                  label: tr(value || 'allStatus')
                }))}
              />
            </div>
          )}
          <div className='flex w-full items-center gap-2 sm:w-auto'>
            <Label htmlFor='message-type' className='shrink-0'>
              {tr('type')}
            </Label>
            <StyledSelect
              id='message-type'
              ariaLabel={tr('type')}
              value={m.type}
              onChange={m.setType}
              className='min-w-0 flex-1 sm:w-56 sm:flex-none'
              options={['', 'system', 'notice'].map((value) => ({
                value,
                label: tr(value || 'allTypes')
              }))}
            />
          </div>
          {sent && (
            <div className='flex w-full items-center gap-2 sm:w-auto' data-testid='message-scope'>
              <Label htmlFor='message-scope' className='shrink-0'>
                {text('msg.scope')}
              </Label>
              <StyledSelect
                id='message-scope'
                ariaLabel={text('msg.scope')}
                value={m.scope}
                onChange={m.setScope}
                className='min-w-0 flex-1 sm:w-48 sm:flex-none'
                options={['', 'all', 'targeted'].map((value) => ({
                  value,
                  label: text(`msg.${value || 'allScopes'}`)
                }))}
              />
            </div>
          )}
          <div className='ms-auto flex items-center gap-2'>
            {permissions.control(sent, 'reset-query') && (
              <Button
                type='button'
                variant='outline'
                onClick={() => {
                  m.setType('');
                  m.setStatus('');
                  m.setQuery('');
                  m.setScope('');
                }}
              >
                {pick('Reset', '重置')}
              </Button>
            )}
            {permissions.control(sent, 'query') && (
              <Button type='submit' aria-busy={m.loading}>
                {pick('Search', '查询')}
              </Button>
            )}
          </div>
        </form>
      )}
      <div className='rounded-lg border bg-card p-4'>
        {sent && (
          <div className='mb-4 flex justify-end' data-testid='message-result-caption'>
            <div
              className='inline-flex gap-1 rounded-lg bg-muted p-1'
              role='group'
              aria-label={pick('Result view', '结果视图')}
            >
              {(['split', 'table'] as const).map((view) => (
                <Button
                  key={view}
                  size='sm'
                  variant={sentView === view ? 'outline' : 'ghost'}
                  aria-pressed={sentView === view}
                  data-testid={`message-view-${view}`}
                  onClick={() => setSentView(view)}
                >
                  {view === 'split' ? <Icons.panelLeft /> : <Icons.table />}
                  {text(view === 'split' ? 'msg.splitView' : 'msg.tableView')}
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
          <div className='flex flex-wrap items-center gap-2'>
            {sent && permissions.send && (
              <Button onClick={m.newMessage}>
                <Icons.add />
                {tr('send')}
              </Button>
            )}
            {!sent && permissions.control(false, 'read-all') && (
              <Button disabled={m.busy || m.loading} onClick={() => void m.readAll()}>
                {tr('readAll')}
              </Button>
            )}
            {readable && selectionVisible && checkedVisible.length > 0 && (
              <>
                {permissions.control(sent, 'delete-selected') && (
                  <Button
                    data-testid='message-bulk-delete'
                    variant='destructive'
                    disabled={m.busy || m.loading}
                    onClick={() => m.requestBulk(checkedVisible, 'deleteSelected')}
                  >
                    {tr('deleteSelected')}
                  </Button>
                )}
                {!sent && permissions.control(false, 'mark-selected-read') && (
                  <Button
                    data-testid='message-bulk-read'
                    variant='outline'
                    disabled={m.busy || m.loading}
                    onClick={() => m.requestBulk(checkedVisible, 'readSelected')}
                  >
                    {tr('markRead')}
                  </Button>
                )}
              </>
            )}
          </div>
          <div className='ms-auto flex flex-wrap items-center gap-2'>
            <ResultToolbar
              loading={m.loading}
              canRefresh={permissions.control(sent, 'refresh')}
              refresh={() => {
                setSummaryRevision((value) => value + 1);
                void m.load();
              }}
              density={density}
              setDensity={setDensity}
              fullscreen={embedded || fullscreen}
              toggleFullscreen={() => (embedded ? closeHistory() : setFullscreen((v) => !v))}
              bordered={bordered}
              setBordered={setBordered}
              striped={striped}
              setStriped={setStriped}
              sticky={sticky}
              setSticky={setSticky}
            >
              <label className='flex items-center gap-2'>
                <Checkbox
                  checked={selectionVisible}
                  onCheckedChange={(checked) => {
                    setSelectionVisible(checked);
                    if (!checked) setCheckedKeys([]);
                  }}
                />
                {pick('Selection', '选择列')}
              </label>
              {['type', 'scope', 'published_at'].map((key) => (
                <label className='flex items-center gap-2' key={key}>
                  <Checkbox
                    checked={visible.includes(key)}
                    onCheckedChange={(v) =>
                      setVisible((all) => (v ? [...all, key] : all.filter((k) => k !== key)))
                    }
                  />
                  {tr(key === 'published_at' ? 'published' : key)}
                </label>
              ))}
            </ResultToolbar>
          </div>
        </div>

        {!readable ? (
          <p role='status' className='rounded-lg border bg-muted/40 p-3 text-sm'>
            {tr('noPermission')}
          </p>
        ) : m.error ? (
          <div role='status' className='mb-4 flex min-h-16 items-center justify-center'>
            <Button
              variant='outline'
              onClick={() => {
                setSummaryRevision((value) => value + 1);
                void m.load();
              }}
            >
              {tr('retry')}
            </Button>
          </div>
        ) : sentView === 'split' ? (
          <SentWorkspace
            rows={m.rows}
            listLoadedAt={m.now}
            loading={m.loading}
            busy={m.busy}
            checked={checkedVisible}
            onCheck={setCheckedKeys}
            onView={
              permissions.control(sent, 'view-detail') ? (row) => void m.openDetail(row) : undefined
            }
            onDelete={deletable ? m.remove : undefined}
            visible={visible}
            density={density}
            total={m.total}
            bordered={bordered}
            striped={striped}
            sticky={sticky}
            selectionVisible={selectionVisible}
          />
        ) : (
          <Table
            aria-busy={m.loading}
            containerClassName={
              sticky ? 'max-h-[calc(clamp(360px,52vh,620px)+2.5rem)] overflow-auto' : undefined
            }
            className={cn(bordered && '[&_td]:border [&_th]:border')}
          >
            <TableHeader className={cn(sticky && 'sticky top-0 z-10 bg-muted')}>
              <TableRow>
                {selectionVisible && (
                  <TableHead>
                    <Checkbox
                      aria-label={tr('selectAll')}
                      checked={allChecked}
                      indeterminate={partial}
                      disabled={m.loading || !m.rows.length}
                      onCheckedChange={(value) =>
                        setCheckedKeys(value ? m.rows.map((row) => row.id) : [])
                      }
                    />
                  </TableHead>
                )}
                {['title', ...visible, ...(!sent ? ['read_at'] : []), 'actions'].map((key) => (
                  <TableHead key={key}>
                    {tr(key === 'published_at' ? 'published' : key === 'read_at' ? 'read' : key)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.rows.map((row, index) => (
                <TableRow key={row.id} className={cn(striped && index % 2 === 1 && 'bg-muted/50')}>
                  {selectionVisible && (
                    <TableCell>
                      <Checkbox
                        aria-label={`${tr('select')} ${row.title}`}
                        checked={checkedVisible.includes(row.id)}
                        disabled={m.loading}
                        onCheckedChange={(value) =>
                          setCheckedKeys((all) =>
                            value ? [...all, row.id] : all.filter((id) => id !== row.id)
                          )
                        }
                      />
                    </TableCell>
                  )}
                  <TableCell
                    className={cn(
                      'max-w-80 break-words',
                      density === 'compact' ? 'py-1' : density === 'loose' ? 'py-6' : 'py-3'
                    )}
                  >
                    <Button
                      variant='link'
                      className='h-auto whitespace-normal text-start'
                      onClick={() => void m.openDetail(row)}
                    >
                      {row.title}
                    </Button>
                    {row.expired_at && row.expired_at <= m.now && (
                      <Badge variant='secondary'>{tr('expired')}</Badge>
                    )}
                  </TableCell>
                  {visible.map((key) => (
                    <TableCell
                      key={key}
                      className={cn(key === 'published_at' && 'whitespace-nowrap tabular-nums')}
                    >
                      {key === 'published_at' ? (
                        formatDateTime(row.published_at, zone)
                      ) : (
                        <Badge
                          variant='outline'
                          className={cn(
                            key === 'scope'
                              ? 'text-purple-600 dark:text-purple-400'
                              : 'text-blue-600 dark:text-blue-400'
                          )}
                        >
                          {tr(key === 'type' ? row.type : row.scope)}
                        </Badge>
                      )}
                    </TableCell>
                  ))}
                  {!sent && (
                    <TableCell>
                      <Badge variant={row.read_at ? 'secondary' : 'default'}>
                        {tr(row.read_at ? 'read' : 'unread')}
                      </Badge>
                    </TableCell>
                  )}
                  <TableCell>
                    <div className='flex items-center gap-2 whitespace-nowrap'>
                      <Button
                        size='sm'
                        variant='link'
                        disabled={!permissions.control(sent, 'view-detail')}
                        onClick={() => void m.openDetail(row)}
                      >
                        {tr('view')}
                      </Button>
                      {!sent && !row.read_at && permissions.control(false, 'mark-read') && (
                        <Button
                          size='sm'
                          variant='link'
                          disabled={m.busy}
                          onClick={() => void m.mark(row)}
                        >
                          {tr('markRead')}
                        </Button>
                      )}
                      {deletable && (
                        <Button
                          size='sm'
                          variant='link'
                          className='text-destructive'
                          onClick={() => m.remove(row)}
                        >
                          {tr(sent ? 'deleteGlobal' : 'delete')}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!m.rows.length &&
                (m.loading ? (
                  Array.from({ length: 6 }, (_, rowIndex) => (
                    <TableRow key={`skeleton-${rowIndex}`} aria-hidden='true'>
                      {selectionVisible && (
                        <TableCell>
                          <Skeleton className='size-4 rounded-[4px]' />
                        </TableCell>
                      )}
                      <TableCell>
                        <Skeleton className='h-4 w-48 max-w-full' />
                      </TableCell>
                      {visible.map((key) => (
                        <TableCell key={key}>
                          <Skeleton className={key === 'published_at' ? 'h-4 w-32' : 'h-5 w-16'} />
                        </TableCell>
                      ))}
                      {!sent && (
                        <TableCell>
                          <Skeleton className='h-5 w-14' />
                        </TableCell>
                      )}
                      <TableCell>
                        <div className='flex items-center gap-2'>
                          <Skeleton className='h-4 w-10' />
                          <Skeleton className='h-4 w-10' />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={visible.length + 2 + Number(!sent) + Number(selectionVisible)}
                      className='py-10 text-center'
                    >
                      {tr('empty')}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
        {readable && (
          <div className='mt-4'>
            <ResultPagination
              page={m.page}
              size={m.size}
              total={m.total}
              disabled={m.loading}
              onPage={m.setPage}
              onSize={(value) => {
                m.setSize(value);
                m.setPage(1);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
  return (
    <>
      {embedded ? (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) closeHistory();
          }}
        >
          <DialogContent
            showCloseButton
            className='h-dvh w-screen max-w-none overflow-auto rounded-none sm:max-w-none'
          >
            <DialogHeader>
              <DialogTitle>{tr('history')}</DialogTitle>
            </DialogHeader>
            {body}
          </DialogContent>
        </Dialog>
      ) : (
        <PageContainer pageTitle={tr(sent ? 'manage' : 'inbox')}>{body}</PageContainer>
      )}
      <AdminDrawer
        open={m.detail}
        title={tr('detail')}
        recordContext={{ entity: tr('manage'), mode: 'detail', width: 600, id: m.selected?.id }}
        onClose={m.closeDetail}
        footer={
          <Button variant='outline' onClick={m.closeDetail}>
            {pick('Back to list', '返回列表')}
          </Button>
        }
      >
        {m.detailLoading ? (
          <div aria-busy='true' className='space-y-4'>
            <div className='space-y-2'>
              <Skeleton className='h-7 w-2/3' />
              <Skeleton className='h-3.5 w-20' />
            </div>
            <Skeleton className='h-4 w-40' />
            <div className='space-y-2'>
              <Skeleton className='h-4 w-full' />
              <Skeleton className='h-4 w-full' />
              <Skeleton className='h-4 w-4/5' />
            </div>
            <Skeleton className='h-4 w-48' />
          </div>
        ) : (
          m.selected && (
            <div className='space-y-3'>
              <h2 className='break-words text-xl font-semibold'>{m.selected.title}</h2>
              <span className='block text-xs text-muted-foreground'>#{m.selected.id}</span>
              <p className='text-sm text-muted-foreground tabular-nums'>
                {formatDateTime(m.selected.published_at, zone)}
              </p>
              <p className='max-h-96 overflow-auto whitespace-pre-wrap break-words'>
                {m.selected.content}
              </p>
              <p className='text-sm text-muted-foreground'>
                {tr('expiry')}:{' '}
                {m.selected.expired_at
                  ? formatDateTime(m.selected.expired_at, zone)
                  : tr('noExpiry')}
              </p>
              {sent && m.selected.scope === 'targeted' && (
                <section className='mt-5 rounded-lg border p-4'>
                  <h3>
                    {text('msg.recipients')} ·{' '}
                    {text('msg.recipientCount', {
                      count: m.selected.recipients?.length ?? m.selected.recipient_ids?.length ?? 0
                    })}
                  </h3>
                  <div className='mt-3'>
                    <MessageRecipients recipients={m.selected.recipients} />
                  </div>
                </section>
              )}
            </div>
          )
        )}
      </AdminDrawer>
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
            {tr(
              m.confirmation === 'readSelected'
                ? 'readSelectedConfirm'
                : m.confirmation === 'deleteSelected'
                  ? sent
                    ? 'deleteSelectedGlobalConfirm'
                    : 'deleteSelectedConfirm'
                  : sent
                    ? 'deleteGlobalConfirm'
                    : 'deleteConfirm'
            )}
          </p>
          {m.error && <p role='alert'>{m.error}</p>}
          <DialogFooter>
            <Button variant='outline' disabled={m.busy} onClick={() => m.setConfirmation('')}>
              {tr('cancel')}
            </Button>
            <Button
              disabled={m.busy}
              aria-busy={m.busy}
              onClick={async () => {
                if (await m.confirm()) setCheckedKeys([]);
              }}
            >
              {tr('confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {m.compose && permissions.send && (
        <ComposeMessage
          close={() => m.setCompose(false)}
          saved={(record) => {
            m.setCompose(false);
            if (m.page !== 1) m.setPage(1);
            else void m.load();
            if (permissions.control(true, 'view-detail')) void m.openDetail(record);
          }}
        />
      )}
    </>
  );
}

export default function MessagePage(props: {
  sent?: boolean;
  target?: { id: number; title: string };
  embedded?: boolean;
  onClose?: () => void;
}) {
  const text = useAdminText();
  const router = useRouter();
  const close = () => (props.onClose ? props.onClose() : router.replace('/dashboard/overview'));
  if (props.sent) return <LegacyMessagePage {...props} />;
  return (
    <AdminDrawer
      bare
      open
      title={text('msg.history')}
      onClose={close}
      recordContext={{ entity: text('msg.feedCenter'), mode: 'detail', width: 600 }}
    >
      <InboxFeed initialTarget={props.target} onClose={close} />
    </AdminDrawer>
  );
}
