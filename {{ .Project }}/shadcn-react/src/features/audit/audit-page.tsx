'use client';
import { auditListFields } from '@/features/admin/field-selectors';
import { useStatisticsWarning } from '@/features/admin/statistics-warning';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Icons } from '@/components/icons';
import { Fragment, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAudit } from './use-audit';
import { clientLabel } from './presentation';
import AuditTrend from './audit-trend';
import AuditTableTools, { type AuditDensity, type AuditStyle } from './audit-table-tools';
import {
  AButton,
  ASelect,
  useAdminText,
  useAdminTimezone,
  useAuditAccess,
  panelClass,
  mutedClass
} from '@/features/system/components/admin-ui';
import PageContainer from '@/components/layout/page-container';
import { adminDate, type AuditEvent } from '@/features/admin/model';
export default function AuditPage({ kind }: { kind: 'login' | 'operation' }) {
  const text = useAdminText(),
    timezone = useAdminTimezone(),
    access = useAuditAccess(kind);
  const isLogin = kind === 'login';
  const optionalColumns = isLogin
    ? ['username', 'status', 'ip', 'client']
    : ['username', 'status', 'duration_ms', 'ip'];
  const [visibleColumns, setVisibleColumns] = useState(
      isLogin ? optionalColumns : optionalColumns.filter((key) => key !== 'ip')
    ),
    [density, setDensity] = useState<AuditDensity>('default'),
    [tableStyle, setTableStyle] = useState<AuditStyle>({
      bordered: false,
      striped: false,
      sticky: false
    });
  const shownColumns = optionalColumns.filter((key) => visibleColumns.includes(key));
  const columns = isLogin
    ? ['occurred_at', ...shownColumns]
    : ['business', ...shownColumns, 'occurred_at'];
  const a = useAudit(
    kind,
    access.read && access.menu,
    timezone,
    access.identity,
    access.username,
    auditListFields(kind, visibleColumns),
    access.export
  );
  const pageCount = Math.max(1, Math.ceil(a.total / a.size));
  const firstShownPage = Math.max(1, Math.min(a.page - 2, pageCount - 4));
  const pageNumbers = Array.from(
    { length: Math.min(5, pageCount) },
    (_, index) => firstShownPage + index
  );
  const padding = density === 'compact' ? 'p-1.5' : density === 'loose' ? 'p-5' : 'p-3';
  const [view, setView] = useState<'heat' | 'trend'>('heat'),
    [moduleView, setModuleView] = useState(false),
    [expanded, setExpanded] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [suggestOpen, setSuggestOpen] = useState(false),
    [exportError, setExportError] = useState(false),
    [exporting, setExporting] = useState(false);
  const heatRoot = useRef<HTMLDivElement>(null),
    wheelAt = useRef(0),
    wheelDelta = useRef(0),
    lastWheelAt = useRef(0);
  useEffect(() => {
    const node = heatRoot.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>('button[data-heat-index]')
          : null;
      const cell = button ? a.heatCells[Number(button.dataset.heatIndex)] : a.day;
      if (!cell) return;

      if (
        a.days !== 30 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)
      )
        return;
      const now = performance.now();
      if (now < wheelAt.current) {
        event.preventDefault();
        return;
      }
      const next = event.deltaY < 0 ? 'hour' : 'day';
      if (next === a.heatLevel) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 312 : 1);
      if (now - lastWheelAt.current > 180 || Math.sign(delta) !== Math.sign(wheelDelta.current))
        wheelDelta.current = 0;
      lastWheelAt.current = now;
      wheelDelta.current += delta;
      if (Math.abs(wheelDelta.current) < 30) return;
      wheelDelta.current = 0;
      wheelAt.current = now + 600;
      if (next === 'hour') {
        a.selectCell(cell, false);
        a.setHeatLevel('hour');
      } else {
        a.setHeatLevel('day');
        if (a.day) a.selectCell(a.day, false);
      }
    };
    // React wheel listeners are passive; this gesture must suppress page scrolling.
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, [a]);
  const context = a.scope ? a.insight : a.overview;
  const showOverviewWarning = useStatisticsWarning(a.overviewError);
  const showScopeWarning = useStatisticsWarning(a.scopeError);
  const summary = a.overview;
  const maximumHeatCount = Math.max(1, ...a.heatCells.map((cell) => cell.count));
  const ranks =
    kind === 'login'
      ? [
          {
            key: 'accounts',
            field: 'username' as const,
            title: 'failedAccounts',
            rows: context?.accounts?.filter((account) => account.failed > 0),
            icon: Icons.user
          },
          {
            key: 'sources',
            field: 'ip' as const,
            title: 'sourceFocus',
            rows: context?.sources,
            icon: Icons.network
          }
        ]
      : [];
  async function download() {
    if (!access.export || exporting || a.loading) return;
    setExporting(true);
    setExportError(false);
    try {
      const data = await a.download();
      if (data === undefined) return;
      const blob = new Blob([data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob),
        anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `audit-${kind}-${adminDate(Date.now(), timezone).slice(0, 13).replace(' ', '-')}.csv`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(text('audit.copied'));
    } catch {
      toast.error(text('audit.copyError'));
    }
  }
  function resultLabel(event: AuditEvent) {
    return event.outcome === 'mfa_challenge'
      ? text('audit.mfaChallenge')
      : text(event.status < 400 ? 'audit.success' : 'audit.failure');
  }
  function follow(field: 'user_id' | 'path', value: string) {
    setExpanded(false);
    a.related(field, value, false);
  }
  function operationTypeText(operation?: string) {
    if (!operation) return '—';
    const key = `audit.operationTypes.${operation}`;
    const translated = text(key);
    return translated === key ? operation.replaceAll('_', ' ') : translated;
  }
  function operationLabel(event: AuditEvent) {
    if (event.module === 'auth') {
      return event.operation ? operationTypeText(event.operation) : text('audit.modules.auth');
    }
    const action =
      event.method === 'POST' ? 'create' : event.method === 'DELETE' ? 'remove' : 'update';
    return text(`audit.actions.${action}`, { module: text(`audit.modules.${event.module}`) });
  }
  function actor(event: AuditEvent, small = false) {
    return (
      <span className='flex items-center gap-2'>
        <Avatar className={small ? 'size-5' : 'size-6'}>
          <AvatarFallback>{(event.username || '?').charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
        <span className='min-w-0 wrap-anywhere'>{event.username || text('audit.anonymous')}</span>
      </span>
    );
  }
  function detail(event: AuditEvent | undefined, inDrawer = false) {
    return (
      <section
        aria-busy={a.detailLoading}
        aria-label={text('audit.eventDetail')}
        className='space-y-4'
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h3 className='font-semibold'>{text('audit.eventDetail')}</h3>
          <div className='flex gap-1'>
            {event && !inDrawer && (
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={text('audit.expandDetail')}
                title={text('audit.expandDetail')}
                onClick={() => setExpanded(true)}
              >
                <Icons.maximize />
              </Button>
            )}
            {(event || a.detailLoading || a.detailError) && (
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={text('audit.closeDetail')}
                title={text('audit.closeDetail')}
                onClick={() => {
                  if (inDrawer) setExpanded(false);
                  else a.setSelectedID(undefined);
                }}
              >
                <Icons.close />
              </Button>
            )}
          </div>
        </div>
        {a.detailLoading ? (
          <div aria-busy='true' className='space-y-4'>
            <div className='space-y-2'>
              <div className='flex items-center gap-2'>
                <Skeleton className='h-5 w-36' />
                <Skeleton className='h-6 w-16' />
              </div>
              <Skeleton className='h-4 w-32' />
            </div>
            <div className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-3'>
              {Array.from({ length: 6 }, (_, index) => (
                <Fragment key={index}>
                  <Skeleton className='h-4 w-16' />
                  <Skeleton className='h-4 w-3/4' />
                </Fragment>
              ))}
            </div>
            <Skeleton className='h-10 w-full' />
            <Skeleton className='h-10 w-full' />
          </div>
        ) : a.detailError ? (
          <div
            role='alert'
            className='flex items-center gap-3 rounded-lg border border-destructive/40 p-3'
          >
            <span>{text('audit.loadError')}</span>
            <AButton onClick={a.retryDetail}>{text('audit.retry')}</AButton>
          </div>
        ) : event ? (
          <>
            <div>
              <div className='mb-2 flex flex-wrap items-center gap-2'>
                <h4 className='font-semibold'>
                  {isLogin && event.operation !== 'logout'
                    ? text('audit.loginAttempt')
                    : operationLabel(event)}
                </h4>
                <span
                  className={
                    event.outcome === 'mfa_challenge'
                      ? 'rounded bg-amber-500/10 px-2 py-1 text-sm whitespace-nowrap text-amber-600 dark:text-amber-400'
                      : event.status < 400
                        ? 'rounded bg-primary/10 px-2 py-1 text-sm whitespace-nowrap text-primary'
                        : 'rounded bg-destructive/10 px-2 py-1 text-sm whitespace-nowrap text-destructive'
                  }
                >
                  {resultLabel(event)}
                </span>
              </div>
              <time className={cn(mutedClass, 'whitespace-nowrap tabular-nums')}>
                {adminDate(event.occurred_at, timezone)}
              </time>
            </div>
            <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 break-words text-sm [&_dt]:whitespace-nowrap'>
              {!isLogin && event.step_up_fingerprint && (
                <>
                  <dt className={mutedClass}>{text('audit.verificationFingerprint')}</dt>
                  <dd
                    className='min-w-0 wrap-anywhere font-mono'
                    data-testid='audit-step-up-fingerprint'
                  >
                    {event.step_up_fingerprint}
                  </dd>
                  {event.step_up_verified_at && (
                    <>
                      <dt className={mutedClass}>{text('audit.verifiedAt')}</dt>
                      <dd className='whitespace-nowrap tabular-nums'>
                        {adminDate(event.step_up_verified_at, timezone)}
                      </dd>
                    </>
                  )}
                </>
              )}
              <dt className={mutedClass}>{text('audit.actor')}</dt>
              <dd className='min-w-0'>{actor(event, true)}</dd>
              <dt className={mutedClass}>{text('audit.module')}</dt>
              <dd>{event.module === 'auth' ? 'auth' : text(`audit.modules.${event.module}`)}</dd>
              <dt className={mutedClass}>{text('audit.httpStatus')}</dt>
              <dd className='tabular-nums'>{event.status}</dd>
              <dt className={mutedClass}>{text('audit.duration_ms')}</dt>
              <dd className='whitespace-nowrap tabular-nums'>{event.duration_ms} ms</dd>
              <dt className={mutedClass}>{text('audit.ip')}</dt>
              <dd>{event.ip || '—'}</dd>
              <dt className={mutedClass}>{text('audit.client')}</dt>
              <dd>{clientLabel(event.user_agent) || text('audit.otherClient')}</dd>
              {!isLogin && (
                <>
                  <dt className={mutedClass}>{text('audit.operationType')}</dt>
                  <dd>{operationTypeText(event.operation)}</dd>
                  <dt className={mutedClass}>{text('audit.resourceType')}</dt>
                  <dd>
                    {event.resource_type ? text(`audit.modules.${event.resource_type}`) : '—'}
                  </dd>
                  <dt className={mutedClass}>{text('audit.resourceId')}</dt>
                  <dd data-testid='audit-resource-id'>{event.resource_id || '—'}</dd>
                </>
              )}
            </dl>
            <div className='space-y-2'>
              <h4 className='text-sm font-medium'>{text('audit.request')}</h4>
              <div className='flex items-center justify-between gap-2 rounded border px-3 py-1'>
                <code className='min-w-0 wrap-anywhere text-xs'>
                  {event.method} {event.path}
                </code>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={text('audit.copyPath')}
                  title={text('audit.copyPath')}
                  onClick={() => void copy(event.path)}
                >
                  <Icons.copy />
                </Button>
              </div>
            </div>
            {event.status >= 400 && event.outcome !== 'mfa_challenge' && (
              <div className='space-y-2'>
                <h4 className='text-sm font-medium'>{text('audit.errorInfo')}</h4>
                <code className='block wrap-anywhere rounded border p-3 text-xs'>
                  {event.error_code || text('audit.requestFailed')}
                </code>
              </div>
            )}
            <div className='space-y-2'>
              <h4 className='text-sm font-medium'>{text('audit.trace_id')}</h4>
              <div className='flex min-h-9 items-center justify-between gap-2 rounded border px-3 py-1'>
                <code data-testid='audit-trace-id' className='min-w-0 wrap-anywhere text-xs'>
                  {event.trace_id || text('audit.noTrace')}
                </code>
                {event.trace_id && (
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={text('audit.copyTrace')}
                    title={text('audit.copyTrace')}
                    onClick={() => void copy(event.trace_id)}
                  >
                    <Icons.copy />
                  </Button>
                )}
              </div>
            </div>
            {inDrawer && (
              <div className='space-y-2'>
                <h4 className='text-sm font-medium'>{text('audit.user_agent')}</h4>
                <code
                  data-testid='audit-user-agent'
                  className='block wrap-anywhere rounded border p-3 text-xs'
                >
                  {event.user_agent || '—'}
                </code>
              </div>
            )}
            {kind === 'operation' && (
              <section className='space-y-3'>
                <p className={mutedClass}>{text('audit.paramsHint')}</p>
                {(['request_params', 'response_params'] as const).map((key) => (
                  <section
                    key={key}
                    data-testid={
                      key === 'request_params' ? 'audit-request-params' : 'audit-response-params'
                    }
                    aria-label={text(
                      key === 'request_params' ? 'audit.requestParams' : 'audit.responseParams'
                    )}
                  >
                    <h4 className='mb-2 font-medium'>
                      {text(
                        key === 'request_params' ? 'audit.requestParams' : 'audit.responseParams'
                      )}
                    </h4>
                    <div
                      data-testid='json-scroll'
                      role='textbox'
                      aria-readonly='true'
                      aria-multiline='true'
                      aria-label={text(
                        key === 'request_params' ? 'audit.requestParams' : 'audit.responseParams'
                      )}
                      tabIndex={0}
                      className='max-h-64 overflow-auto whitespace-pre-wrap break-words rounded border p-3 text-xs'
                    >
                      <pre className='whitespace-pre-wrap break-words'>
                        {event[key] == null
                          ? text('audit.noParams')
                          : JSON.stringify(event[key], null, 2)}
                      </pre>
                    </div>
                  </section>
                ))}
              </section>
            )}
            <h4 className='font-semibold'>{text('audit.continue')}</h4>
            <div className='flex flex-wrap gap-2'>
              <AButton
                disabled={!event.user_id || !access.query}
                onClick={() => follow('user_id', String(event.user_id))}
              >
                <Icons.user />
                {text('audit.sameActor')}
              </AButton>
              <AButton disabled={!access.query} onClick={() => follow('path', event.path)}>
                <Icons.link />
                {text('audit.samePath')}
              </AButton>
            </div>
          </>
        ) : (
          <div className='grid min-h-48 place-content-center justify-items-center gap-2 text-center'>
            <Icons.inbox aria-hidden='true' className='size-7 text-muted-foreground' />
            <p className={mutedClass}>{text('audit.selectRecord')}</p>
          </div>
        )}
      </section>
    );
  }
  return (
    <PageContainer access={access.menu} className='md:px-4'>
      <h1 className='sr-only'>{text(`audit.${kind}`)}</h1>
      {!access.read ? (
        <div className={panelClass}>{text('audit.noAccess')}</div>
      ) : (
        <div
          className={
            fullscreen
              ? 'fixed inset-0 z-50 space-y-4 overflow-auto bg-background p-5'
              : 'space-y-4'
          }
          data-testid='audit-page'
        >
          <header className='flex flex-wrap items-center justify-end gap-2'>
            <div data-testid='audit-period'>
              <ASelect
                label={text('audit.period')}
                value={String(a.days)}
                onChange={(days) => a.setDays(Number(days))}
                options={[1, 7, 30].map((days) => ({
                  value: String(days),
                  label: text(`audit.period${days}`)
                }))}
              />
            </div>
            {access.export && (
              <AButton
                busy={exporting}
                disabled={exporting || a.loading || a.error || a.total === 0}
                onClick={() => void download()}
              >
                <Icons.download />
                {text('audit.export')}
              </AButton>
            )}
          </header>
          {exportError && <p role='alert'>{text('audit.exportError')}</p>}
          <section data-testid='audit-metrics' className={panelClass}>
            {showOverviewWarning && (
              <div role='alert' className='my-3 flex items-center gap-3'>
                <span>{text('audit.loadError')}</span>
                <AButton onClick={a.refresh}>{text('audit.retry')}</AButton>
              </div>
            )}
            <div
              aria-busy={a.overviewLoading}
              className='grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5'
            >
              {[
                [kind === 'login' ? 'loginEvents' : 'operationCount', summary?.total ?? 0],
                [
                  'successRate',
                  (summary?.success ?? 0) + (summary?.failed ?? 0) > 0
                    ? (Math.trunc((summary?.success_rate ?? 0) * 10) / 10).toFixed(1) + '%'
                    : '—'
                ],
                ...(kind === 'login'
                  ? [
                      ['failed', summary?.failed ?? 0],
                      ['uniqueUsers', summary?.unique_users ?? 0],
                      ['uniqueIPs', summary?.unique_ips ?? 0]
                    ]
                  : [
                      ['average', (summary?.average_ms ?? 0).toFixed(1) + ' ms'],
                      ['p95', (summary?.p95_ms ?? 0).toFixed(1) + ' ms'],
                      ['failed', summary?.failed ?? 0]
                    ])
              ].map(([label, value]) => (
                <div
                  data-testid='audit-metric'
                  key={label}
                  className='px-3 py-1 xl:border-e xl:last:border-e-0'
                >
                  <span className={mutedClass}>{text(`audit.${label}`)}</span>
                  <strong className='mt-2 block text-2xl tabular-nums'>
                    {label === 'failed' && access.query ? (
                      <button
                        type='button'
                        data-testid='audit-failure-filter'
                        aria-label={text('audit.failed')}
                        aria-pressed={a.result === 'failure'}
                        disabled={a.overviewLoading || Boolean(a.overviewError)}
                        onClick={() => {
                          a.setResult(a.result === 'failure' ? '' : 'failure');
                          a.setPage(1);
                          a.setSelectedID(undefined);
                        }}
                      >
                        {a.overviewLoading ? (
                          <Skeleton className='h-8 w-16' />
                        ) : a.overviewError ? (
                          '—'
                        ) : (
                          value
                        )}
                      </button>
                    ) : a.overviewLoading ? (
                      <Skeleton className='h-8 w-16' />
                    ) : a.overviewError ? (
                      '—'
                    ) : (
                      value
                    )}
                  </strong>
                  {label === 'successRate' && (
                    <div
                      className={cn(
                        'mt-2 h-1 max-w-[150px] overflow-hidden rounded bg-destructive/50',
                        (a.overviewLoading || a.overviewError || value === '—') && 'invisible'
                      )}
                    >
                      <div
                        className='h-full bg-primary'
                        style={{ width: `${summary?.success_rate ?? 0}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
          <div className={cn('grid gap-4', isLogin && 'xl:grid-cols-[minmax(0,1fr)_300px]')}>
            <section
              data-testid={isLogin ? 'login-activity' : 'operation-activity'}
              className={cn(panelClass, 'min-w-0')}
            >
              <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
                <h2 className='font-semibold'>
                  {text(isLogin ? 'audit.loginActivity' : 'audit.operationActivity')}
                </h2>
                <div className='flex gap-2'>
                  {kind === 'operation' && (
                    <>
                      <AButton active={!moduleView} onClick={() => setModuleView(false)}>
                        {text('audit.timeDistribution')}
                      </AButton>
                      <AButton active={moduleView} onClick={() => setModuleView(true)}>
                        {text('audit.moduleDistribution')}
                      </AButton>
                    </>
                  )}
                  {kind === 'login' && (
                    <>
                      <AButton active={view === 'heat'} onClick={() => setView('heat')}>
                        {text('audit.heatView')}
                      </AButton>
                      <AButton active={view === 'trend'} onClick={() => setView('trend')}>
                        {text('audit.trendView')}
                      </AButton>
                    </>
                  )}
                  {a.days === 30 &&
                    a.day &&
                    view === 'heat' &&
                    (['day', 'hour'] as const).map((level) => (
                      <AButton
                        key={level}
                        active={a.heatLevel === level}
                        onClick={() => {
                          a.setHeatLevel(level);
                          if (level === 'day' && a.day) a.selectCell(a.day, false);
                        }}
                      >
                        {text(`audit.${level}View`)}
                      </AButton>
                    ))}
                </div>
              </div>
              {(a.overviewLoading || a.overviewError) && !(kind === 'login' && view === 'heat') ? (
                <div
                  aria-label={text('audit.activityLoading')}
                  aria-busy='true'
                  className='flex h-64 flex-col justify-between gap-3 rounded-lg border border-dashed p-4'
                >
                  <div className='flex flex-1 items-end gap-2'>
                    {Array.from({ length: 12 }, (_, index) => (
                      <Skeleton
                        key={index}
                        className='flex-1 rounded-t'
                        style={{ height: `${25 + ((index * 23) % 65)}%` }}
                      />
                    ))}
                  </div>
                  <div className='flex justify-between gap-2'>
                    {Array.from({ length: 6 }, (_, index) => (
                      <Skeleton key={index} className='h-3 w-12' />
                    ))}
                  </div>
                </div>
              ) : kind === 'login' && view === 'heat' ? (
                <div
                  ref={heatRoot}
                  role='group'
                  aria-label={text('audit.heatmap')}
                  aria-busy={a.overviewLoading}
                  className={cn('grid gap-1.5', a.overviewLoading && 'motion-safe:animate-pulse')}
                  style={{
                    gridTemplateColumns: `repeat(${a.days === 7 ? 24 : 6},minmax(0,1fr))`,
                    minHeight: a.days === 1 ? 420 : 300
                  }}
                >
                  {a.heatCells.map((cell, index) => {
                    const abnormal = !a.result && cell.failed > cell.count - cell.failed;
                    const isFailureTone = a.result === 'failure' || abnormal;
                    const color = isFailureTone ? 'var(--destructive)' : 'var(--primary)';
                    const intensity = cell.count
                      ? abnormal
                        ? 28 + (cell.failed / cell.count - 0.5) * 120
                        : 18 + Math.sqrt(cell.count / maximumHeatCount) * 76
                      : 0;
                    const label = text('audit.heatInterval', {
                      start: adminDate(cell.started_at, timezone),
                      end: adminDate(cell.ended_at, timezone),
                      count: cell.count,
                      failed: cell.failed
                    });
                    const dayStarts =
                      index === 0 || a.heatCells[index - 1]?.weekday !== cell.weekday;
                    return (
                      <Fragment key={cell.started_at + ':' + index}>
                        {a.days === 7 && dayStarts && (
                          <span className='col-span-full mt-1 text-xs font-medium tabular-nums text-muted-foreground'>
                            {adminDate(cell.started_at, timezone).slice(0, 10)}
                          </span>
                        )}
                        <button
                          type='button'
                          disabled={
                            a.overviewLoading || a.overviewError || cell.ended_at <= cell.started_at
                          }
                          aria-label={label}
                          title={label}
                          aria-pressed={
                            a.cell?.started_at === cell.started_at &&
                            a.cell?.ended_at === cell.ended_at
                          }
                          className='min-h-6 min-w-0 rounded border text-xs aria-pressed:ring-2 aria-pressed:ring-current disabled:opacity-30'
                          style={{
                            backgroundColor: `color-mix(in srgb, ${color} ${intensity >= 60 ? Math.max(85, intensity) : intensity}%, var(--background))`,
                            color:
                              intensity >= 60
                                ? isFailureTone
                                  ? 'var(--destructive-foreground)'
                                  : 'var(--primary-foreground)'
                                : 'var(--foreground)'
                          }}
                          onClick={() => a.selectCell(cell)}
                          onKeyDown={(event) => {
                            const offsets = {
                              ArrowRight: 1,
                              ArrowLeft: -1,
                              ArrowDown: a.days === 7 ? 24 : 6,
                              ArrowUp: a.days === 7 ? -24 : -6
                            } as Record<string, number>;
                            const offset = offsets[event.key];
                            if (offset !== undefined) {
                              event.preventDefault();
                              const buttons =
                                heatRoot.current?.querySelectorAll<HTMLButtonElement>('button');
                              buttons?.[
                                Math.max(0, Math.min(a.heatCells.length - 1, index + offset))
                              ]?.focus();
                            }
                          }}
                          data-heat-index={index}
                        >
                          {a.days === 7 ? (
                            <span className='block text-[10px] leading-4 tabular-nums'>
                              {String(cell.hour).padStart(2, '0')}
                            </span>
                          ) : (
                            <>
                              <span className='block font-semibold tabular-nums'>
                                {a.days === 1 || a.heatLevel === 'hour'
                                  ? adminDate(cell.started_at, timezone).slice(11, 16)
                                  : adminDate(cell.started_at, timezone).slice(5, 10)}
                              </span>
                              <small className='tabular-nums'>
                                {a.days === 1 || a.heatLevel === 'hour'
                                  ? adminDate(cell.started_at, timezone).slice(5, 10)
                                  : cell.count}
                              </small>
                            </>
                          )}
                        </button>
                      </Fragment>
                    );
                  })}
                </div>
              ) : kind === 'operation' && moduleView ? (
                <div
                  className='grid min-h-64 content-start gap-2'
                  aria-label={text('audit.moduleDistribution')}
                >
                  {(summary?.modules ?? []).map((module) => (
                    <button
                      key={module.name}
                      type='button'
                      disabled={!access.query}
                      aria-pressed={a.module === module.name}
                      className='grid grid-cols-[8rem_1fr_3rem] items-center gap-3 rounded p-1 text-start text-sm hover:bg-muted'
                      onClick={() => {
                        a.setModule(a.module === module.name ? '' : module.name);
                        a.setPage(1);
                      }}
                    >
                      <span>{text('audit.modules.' + module.name)}</span>
                      <span className='h-3 rounded bg-muted'>
                        <span
                          className='block h-full rounded bg-primary/70'
                          style={{
                            width:
                              (100 * module.total) /
                                Math.max(1, ...(summary?.modules ?? []).map((row) => row.total)) +
                              '%'
                          }}
                        />
                      </span>
                      <span className='text-end tabular-nums'>{module.total}</span>
                    </button>
                  ))}
                  {!summary?.modules?.length && <p>{text('audit.empty')}</p>}
                </div>
              ) : (
                <AuditTrend
                  interactive={access.query}
                  summary={summary}
                  result={a.result}
                  onScope={a.selectInterval}
                  timezone={timezone}
                  text={text}
                />
              )}
            </section>
            {isLogin && (
              <section
                data-testid='period-insight'
                className={panelClass}
                aria-label={text('audit.insight')}
              >
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <h2 className='font-semibold'>{text('audit.insight')}</h2>
                  {a.scope && (
                    <span className='rounded border px-2 py-0.5 text-xs'>
                      {text('audit.selectedPeriod')}
                    </span>
                  )}
                </div>
                <h3 data-testid='insight-period' className='my-3 min-h-16 font-medium'>
                  {a.scope ? (
                    <>
                      <span className='block'>{adminDate(a.scope.from, timezone)}</span>
                      <span>—</span>
                      <span className='block'>{adminDate(a.scope.to, timezone)}</span>
                    </>
                  ) : (
                    text(`audit.period${a.days}`)
                  )}
                </h3>
                {a.scope && <AButton onClick={a.clearScope}>{text('audit.allPeriods')}</AButton>}
                {showScopeWarning && <p role='alert'>{text('audit.loadError')}</p>}
                <div
                  className='grid grid-cols-2 gap-3 border-b pb-4'
                  aria-busy={a.scopeLoading || a.overviewLoading}
                >
                  <div>
                    <span className={mutedClass}>{text('audit.loginEvents')}</span>
                    <strong className='mt-2 block text-2xl tabular-nums'>
                      {a.scopeLoading || (a.overviewLoading && !context) ? (
                        <Skeleton className='h-8 w-14' />
                      ) : (
                        (context?.total ?? '—')
                      )}
                    </strong>
                  </div>
                  <div>
                    <span className={mutedClass}>{text('audit.failed')}</span>
                    <strong className='mt-2 block text-2xl tabular-nums'>
                      {a.scopeLoading || (a.overviewLoading && !context) ? (
                        <Skeleton className='h-8 w-14' />
                      ) : (
                        (context?.failed ?? '—')
                      )}
                    </strong>
                  </div>
                </div>
                {ranks.map((rank) => {
                  const rankLoading = a.scopeLoading || (a.overviewLoading && !context);
                  return (
                    <section
                      key={rank.key}
                      className='mt-4 grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3'
                    >
                      <div className='flex size-8 items-center justify-center rounded-full bg-muted'>
                        <rank.icon aria-hidden='true' className='size-4' />
                      </div>
                      <div>
                        <h3 className='mb-2 flex items-center justify-between gap-2 text-sm font-semibold'>
                          {text(`audit.${rank.title}`)}
                          <small className='text-xs font-normal text-muted-foreground'>
                            {text('audit.topEntries', { count: 10 })}
                          </small>
                        </h3>
                        <div aria-busy={rankLoading} className='h-24 space-y-1 overflow-y-auto'>
                          {rankLoading ? (
                            Array.from({ length: 3 }, (_, index) => (
                              <div
                                key={index}
                                aria-hidden='true'
                                className='flex items-center justify-between gap-2 p-1'
                              >
                                <Skeleton className='h-4 w-28' />
                                <Skeleton className='h-4 w-8' />
                              </div>
                            ))
                          ) : (
                            <>
                              {(rank.rows ?? []).slice(0, 10).map((row) => (
                                <button
                                  type='button'
                                  key={row.name}
                                  aria-pressed={a.exact[rank.field] === row.name}
                                  className='flex min-h-6 w-full justify-between gap-2 rounded p-1 text-start text-sm hover:bg-muted'
                                  onClick={() => a.related(rank.field, row.name)}
                                >
                                  <span className='min-w-0 break-words'>
                                    {row.name || text('audit.anonymous')}
                                  </span>
                                  <strong className='shrink-0 tabular-nums'>
                                    {rank.key === 'accounts' ? row.failed : row.total}
                                  </strong>
                                </button>
                              ))}
                              {!rank.rows?.length && (
                                <p className={mutedClass}>
                                  {text(rank.key === 'accounts' ? 'audit.noFailures' : 'audit.empty')}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </section>
                  );
                })}
              </section>
            )}
          </div>
          <section data-testid='audit-search-region' className={panelClass}>
            <div
              data-testid='audit-active-filters'
              className={cn(
                'flex flex-wrap gap-2',
                (a.scope || Object.keys(a.exact).length > 0) && 'mb-3'
              )}
            >
              {a.scope && (
                <AButton disabled={!access.query} onClick={a.clearScope}>
                  {adminDate(a.scope.from, timezone)} – {adminDate(a.scope.to, timezone)} ×
                </AButton>
              )}
              {Object.entries(a.exact).map(([key, value]) => (
                <AButton
                  key={key}
                  onClick={() => {
                    a.setExact((old) => {
                      const next = { ...old };
                      delete next[key];
                      return next;
                    });
                    a.setPage(1);
                  }}
                >
                  {text(`audit.${key}`)}: {value} ×
                </AButton>
              ))}
            </div>
            <form
              data-testid='audit-search-form'
              className='flex flex-wrap items-end gap-3'
              onSubmit={(event) => {
                event.preventDefault();
                setSuggestOpen(false);
                if (access.query) a.search();
              }}
            >
              <div className='relative flex w-full items-center gap-2 sm:w-[410px]'>
                <label
                  htmlFor={'audit-' + kind + '-search'}
                  className={cn(mutedClass, 'shrink-0 whitespace-nowrap')}
                >
                  {text('audit.search')}
                </label>
                <Input
                  id={'audit-' + kind + '-search'}
                  aria-controls={'audit-' + kind + '-suggestions'}
                  role='combobox'
                  aria-autocomplete='list'
                  aria-expanded={suggestOpen && (a.suggestions.length > 0 || a.history.length > 0)}
                  className='min-w-0 flex-1'
                  placeholder={text('audit.searchHint')}
                  value={a.draft}
                  onFocus={() => setSuggestOpen(true)}
                  onClick={() => setSuggestOpen(true)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setSuggestOpen(false);
                  }}
                  disabled={!access.query}
                  onChange={(event) => a.setDraft(event.target.value)}
                  onBlur={() => {
                    a.searchSoon();
                    setTimeout(() => setSuggestOpen(false), 180);
                  }}
                />
                {suggestOpen && (a.suggestions.length > 0 || a.history.length > 0) && (
                  <div
                    id={'audit-' + kind + '-suggestions'}
                    role='listbox'
                    className='absolute top-full z-20 mt-1 max-h-64 w-full min-w-80 overflow-auto rounded-lg border bg-card p-2 shadow-lg'
                  >
                    {a.suggestions.flatMap((event, index) =>
                      ['username', 'ip', 'path', 'trace_id']
                        .filter((key) =>
                          String(event[key] ?? '')
                            .toLocaleLowerCase()
                            .includes(a.draft.trim().toLocaleLowerCase())
                        )
                        .map((key) => (
                          <button
                            type='button'
                            role='option'
                            aria-selected={false}
                            key={`${index}:${key}`}
                            className='block w-full break-words rounded p-2 text-start text-sm hover:bg-muted'
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              const value = String(event[key]);
                              a.setDraft(value);
                              a.search(value);
                              setSuggestOpen(false);
                            }}
                          >
                            <span className={mutedClass}>{text(`audit.${key}`)}: </span>
                            <Highlight value={String(event[key])} query={a.draft} />
                          </button>
                        ))
                    )}
                    {a.history
                      .filter((value) => value.includes(a.draft))
                      .map((value) => (
                        <button
                          type='button'
                          className='block w-full p-2 text-start text-sm'
                          role='option'
                          aria-selected={false}
                          data-testid='search-history-option'
                          key={value}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            a.setDraft(value);
                            a.search(value);
                            setSuggestOpen(false);
                          }}
                        >
                          {value}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              {kind === 'operation' && (
                <label className='flex items-center gap-2'>
                  <span className={cn(mutedClass, 'shrink-0 whitespace-nowrap')}>
                    {text('audit.module')}
                  </span>
                  <ASelect
                    label={text('audit.module')}
                    value={a.module}
                    onChange={(value) => {
                      a.setModule(value);
                      a.setPage(1);
                    }}
                    options={[
                      '',
                      'auth',
                      'user',
                      'role',
                      'action',
                      'user-group',
                      'dictionary',
                      'whitelist',
                      'msg',
                      'session'
                    ].map((value) => ({
                      value,
                      label: value ? text(`audit.modules.${value}`) : text('audit.allModules')
                    }))}
                  />
                </label>
              )}
              <label className='flex items-center gap-2'>
                <span className={cn(mutedClass, 'shrink-0 whitespace-nowrap')}>
                  {text('audit.status')}
                </span>
                <ASelect
                  label={text('audit.status')}
                  value={a.result}
                  onChange={(value) => {
                    a.setResult(value);
                    a.setPage(1);
                  }}
                  options={['', 'success', 'failure'].map((value) => ({
                    value,
                    label: text(`audit.${value || 'all'}`)
                  }))}
                />
              </label>
              <div className='ms-auto flex items-center gap-2'>
                {access.reset && (
                  <Button type='button' variant='outline' onClick={a.reset}>
                    {text('audit.reset')}
                  </Button>
                )}
                {access.query && (
                  <Button type='submit' aria-busy={a.loading}>
                    {text('audit.search')}
                  </Button>
                )}
              </div>
            </form>
          </section>
          <div className='grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]'>
            <section data-testid='audit-records' className={cn(panelClass, 'min-w-0')}>
              <h2 className='mb-3 font-semibold'>
                {text(kind === 'login' ? 'audit.loginRecords' : 'audit.operationRecords')}
              </h2>
              <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
                <ASelect
                  label={text('audit.recordOrder')}
                  value={a.sort}
                  onChange={(value) => {
                    a.setSort(value);
                    a.setPage(1);
                  }}
                  options={(isLogin
                    ? ['newest', 'failure']
                    : ['newest', 'failure', 'duration']
                  ).map((value, index) => ({
                    value,
                    label: text(`audit.${['timeFirst', 'failureFirst', 'byDuration'][index]}`)
                  }))}
                />
                <div className='flex items-center gap-1.5'>
                  <AuditTableTools
                    columns={optionalColumns.map((key) => ({ key, title: text(`audit.${key}`) }))}
                    visible={visibleColumns}
                    onVisible={setVisibleColumns}
                    density={density}
                    onDensity={setDensity}
                    style={tableStyle}
                    onStyle={setTableStyle}
                    fullscreen={fullscreen}
                    onFullscreen={() => setFullscreen((value) => !value)}
                    canRefresh={access.refresh}
                    refresh={a.refresh}
                    loading={a.loading || a.overviewLoading}
                  />
                </div>
              </div>
              {a.error && (
                <div role='alert' className='mb-3 flex items-center gap-3'>
                  <span>{text('audit.loadError')}</span>
                  <AButton onClick={a.refresh}>{text('audit.retry')}</AButton>
                </div>
              )}
              <div className='min-w-0'>
                <div
                  className='overflow-auto rounded border'
                  style={{ maxHeight: fullscreen ? 'max(300px, calc(100vh - 320px))' : 660 }}
                  aria-busy={a.loading}
                >
                  <table data-testid='audit-record-table' className='w-full text-sm'>
                    <thead className={tableStyle.sticky ? 'sticky top-0 z-10 bg-card' : 'bg-card'}>
                      <tr>
                        {columns.map((key) => (
                          <th
                            className={cn(
                              padding,
                              'text-start font-medium whitespace-nowrap',
                              tableStyle.bordered ? 'border' : ''
                            )}
                            key={key}
                          >
                            {text(`audit.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {a.loading
                        ? Array.from({ length: a.size }, (_, i) => (
                            <tr key={i} aria-hidden='true'>
                              {columns.map((key) => (
                                <td key={key} className={padding} aria-hidden='true'>
                                  <Skeleton className='h-5 w-full' />
                                </td>
                              ))}
                            </tr>
                          ))
                        : a.rows.map((row, rowIndex) => (
                            <tr
                              key={row.id}
                              tabIndex={access.detail ? 0 : -1}
                              aria-selected={a.selectedID === row.id}
                              className={cn(
                                'cursor-pointer border-t hover:bg-muted/40 aria-selected:bg-muted',
                                tableStyle.striped && rowIndex % 2 ? 'bg-muted/30' : ''
                              )}
                              aria-label={text('audit.openEvent', { id: row.id })}
                              onClick={() => {
                                if (access.detail) a.setSelectedID(row.id);
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  if (access.detail) a.setSelectedID(row.id);
                                }
                              }}
                            >
                              {columns.map((key) => (
                                <td
                                  key={key}
                                  className={cn(
                                    'max-w-64 break-words',
                                    padding,
                                    tableStyle.bordered ? 'border' : ''
                                  )}
                                >
                                  {key === 'occurred_at' ? (
                                    <>
                                      <time
                                        className='whitespace-nowrap tabular-nums'
                                        dateTime={new Date(row.occurred_at).toISOString()}
                                      >
                                        {adminDate(row.occurred_at, timezone)}
                                      </time>
                                      {isLogin && row.operation === 'logout' && (
                                        <div className={mutedClass}>
                                          {text('audit.operationTypes.logout')}
                                        </div>
                                      )}
                                    </>
                                  ) : key === 'business' ? (
                                    <>
                                      <span className='font-medium'>{operationLabel(row)}</span>
                                      <div className='wrap-anywhere text-xs text-muted-foreground'>
                                        {row.method} {row.path}
                                      </div>
                                    </>
                                  ) : key === 'username' ? (
                                    actor(row)
                                  ) : key === 'client' ? (
                                    clientLabel(row.user_agent) || text('audit.otherClient')
                                  ) : key === 'duration_ms' ? (
                                    <span className='whitespace-nowrap tabular-nums'>
                                      {row.duration_ms} ms
                                    </span>
                                  ) : key === 'status' ? (
                                    <span
                                      className={cn(
                                        'whitespace-nowrap',
                                        row.outcome === 'mfa_challenge'
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : row.status < 400
                                            ? 'text-blue-600 dark:text-blue-400'
                                            : 'text-red-600 dark:text-red-400'
                                      )}
                                    >
                                      {resultLabel(row)}
                                    </span>
                                  ) : (
                                    String(row[key] ?? '—')
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                    </tbody>
                  </table>
                  {!a.loading && !a.error && !a.rows.length && (
                    <p className='p-8 text-center'>{text('audit.empty')}</p>
                  )}
                </div>
                <div className='mt-3 flex flex-wrap items-center justify-end gap-2'>
                  <span className={mutedClass}>
                    {text('audit.recordCount', { count: a.total })}
                  </span>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={text('system.common.previous')}
                    disabled={a.page === 1 || a.loading}
                    onClick={() => a.setPage(a.page - 1)}
                  >
                    <Icons.chevronLeft />
                  </Button>
                  {pageNumbers.map((number) => (
                    <Button
                      key={number}
                      variant={a.page === number ? 'outline' : 'ghost'}
                      size='icon-sm'
                      aria-current={a.page === number ? 'page' : undefined}
                      disabled={a.loading}
                      onClick={() => a.setPage(number)}
                    >
                      {number}
                    </Button>
                  ))}
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={text('system.common.next')}
                    disabled={a.page >= pageCount || a.loading}
                    onClick={() => a.setPage(a.page + 1)}
                  >
                    <Icons.chevronRight />
                  </Button>
                  <ASelect
                    label={text('audit.pageSize')}
                    value={String(a.size)}
                    onChange={(value) => {
                      a.setSize(Number(value));
                      a.setPage(1);
                    }}
                    options={[10, 20, 50, 100, 200].map((size) => ({
                      value: String(size),
                      label: String(size)
                    }))}
                  />
                </div>
              </div>
            </section>
            <aside
              data-testid={expanded ? undefined : 'audit-detail-scroll'}
              aria-label={text('audit.eventDetail')}
              className='max-h-[720px] min-w-0 overflow-auto rounded-lg border bg-card p-4'
            >
              {detail(a.selected)}
            </aside>
          </div>
          <Sheet open={expanded} onOpenChange={setExpanded}>
            <SheetContent
              showCloseButton={false}
              className='overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-[580px]'
            >
              <SheetTitle className='sr-only'>{text('audit.eventDetail')}</SheetTitle>
              <div data-testid='audit-detail-scroll'>{detail(a.selected, true)}</div>
            </SheetContent>
          </Sheet>
        </div>
      )}
    </PageContainer>
  );
}
function Highlight({ value, query }: { value: string; query: string }) {
  const index = value.toLocaleLowerCase().indexOf(query.trim().toLocaleLowerCase());
  return index < 0 || !query.trim() ? (
    value
  ) : (
    <>
      {value.slice(0, index)}
      <mark className='bg-transparent text-red-600 dark:text-red-400'>
        {value.slice(index, index + query.trim().length)}
      </mark>
      {value.slice(index + query.trim().length)}
    </>
  );
}
