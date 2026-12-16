'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconShield } from '@tabler/icons-react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyMedia } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { auditProfileFields } from '@/features/admin/field-selectors';
import { adminDate, type AuditEvent, type AuditKind } from '@/features/admin/model';
import { getSelfAuditList } from '@/features/admin/service';
import { clientLabel } from '@/features/audit/presentation';
import { useLocale } from '@/features/i18n/locale-context';
import {
  panelClass,
  useAdminIdentity,
  useAdminText,
  useAdminTimezone
} from '@/features/system/components/admin-ui';
import { cn } from '@/lib/utils';

const INITIAL_LIMIT = 3;
const MAX_ITEMS = 50;
const SKELETON_TITLE_WIDTHS = ['w-2/5', 'w-1/3', 'w-3/8'] as const;
// Cumulative stages: 3 -> 6 (+3) -> 10 (+4) -> 20 (+10) -> 50 (+30).
const LOAD_STAGES = [
  { p: 1, s: 3 },
  { p: 2, s: 3 },
  { p: 1, s: 10 },
  { p: 2, s: 10 },
  { p: 1, s: 50 }
] as const;

const auditKinds = ['login', 'operation'] as const;
const profileAuditActions = {
  login: 'self_login_audit',
  operation: 'self_operation_audit'
} as const;
const outcomeClasses = {
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  failure: 'bg-destructive/10 text-destructive',
  mfa_challenge: 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
};
const detailsClass = 'grid grid-cols-2 gap-x-[18px] gap-y-2 min-[1101px]:grid-cols-4';

function mergeRows(
  existing: AuditEvent[],
  incoming: AuditEvent[]
): { added: number; merged: AuditEvent[] } {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  let added = 0;
  for (const item of incoming) {
    if (merged.length >= MAX_ITEMS) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    added += 1;
  }
  return { added, merged };
}

export default function ProfileActivity() {
  const text = useAdminText();
  const user = useAdminIdentity();
  const timezone = useAdminTimezone();
  const { locale } = useLocale();
  const [preferredKind, setPreferredKind] = useState<AuditKind>('login');
  const [rows, setRows] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [stage, setStage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [exhausted, setExhausted] = useState(false);

  const generationRef = useRef(0);
  const anchorRef = useRef({ from: 0, to: 0 });

  const kinds = auditKinds.filter((item) =>
    user?.permission.profile_actions?.includes(profileAuditActions[item])
  );
  const kind = kinds.includes(preferredKind) ? preferredKind : kinds[0];
  const userId = user?.id;

  const displayCap = Math.min(total, MAX_ITEMS);
  const hasMore =
    !loading &&
    !error &&
    !exhausted &&
    rows.length > 0 &&
    rows.length < displayCap &&
    stage < LOAD_STAGES.length - 1;
  const canCollapse = rows.length > INITIAL_LIMIT;
  const skeletonCount = loading
    ? INITIAL_LIMIT
    : Math.max(1, Math.min(2, displayCap - rows.length));

  const load = useCallback(async () => {
    const run = ++generationRef.current;
    setRows([]);
    setTotal(0);
    setStage(0);
    setError(false);
    setLoadMoreError(false);
    setLoading(false);
    setLoadingMore(false);
    setExhausted(false);
    if (!kind || !userId) return;

    setLoading(true);
    const to = Date.now();
    const from = to - 30 * 86_400_000;
    anchorRef.current = { from, to };
    const initialStage = LOAD_STAGES[0];
    try {
      const data = await getSelfAuditList(kind, {
        f: auditProfileFields[kind],
        from,
        to,
        p: initialStage.p,
        s: initialStage.s,
        sort: 'newest',
        time_zone: timezone
      });
      if (run !== generationRef.current) return;
      const initial = data.items.slice(0, INITIAL_LIMIT);
      const nextTotal = Math.max(data.t ?? data.items.length, initial.length);
      setRows(initial);
      setTotal(nextTotal);
      setExhausted(initial.length >= Math.min(nextTotal, MAX_ITEMS));
    } catch {
      if (run === generationRef.current) setError(true);
    } finally {
      if (run === generationRef.current) setLoading(false);
    }
  }, [kind, timezone, userId]);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current++;
    };
  }, [load, locale]);

  const loadMore = async () => {
    if (!kind || loading || loadingMore || !hasMore) return;
    const nextStage = stage + 1;
    const spec = LOAD_STAGES[nextStage];
    if (!spec) return;
    const run = generationRef.current;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const data = await getSelfAuditList(kind, {
        f: auditProfileFields[kind],
        from: anchorRef.current.from,
        to: anchorRef.current.to,
        p: spec.p,
        s: spec.s,
        sort: 'newest',
        time_zone: timezone
      });
      if (run !== generationRef.current) return;
      const { added, merged } = mergeRows(rows, data.items);
      const nextTotal = Math.max(data.t ?? merged.length, merged.length);
      setRows(merged);
      setTotal(nextTotal);
      setStage(nextStage);
      if (
        added === 0 ||
        merged.length >= Math.min(nextTotal, MAX_ITEMS) ||
        nextStage >= LOAD_STAGES.length - 1
      ) {
        setExhausted(true);
      }
    } catch {
      if (run === generationRef.current) setLoadMoreError(true);
    } finally {
      if (run === generationRef.current) setLoadingMore(false);
    }
  };

  const collapse = () => {
    if (loading || loadingMore || !canCollapse) return;
    const sliced = rows.slice(0, INITIAL_LIMIT);
    setRows(sliced);
    setStage(0);
    setLoadMoreError(false);
    setExhausted(sliced.length >= Math.min(total, MAX_ITEMS));
  };

  return (
    <section
      className={cn(panelClass, 'p-0')}
      data-testid='profile-activity'
      aria-busy={loading || loadingMore}
    >
      <header className='flex min-h-16 flex-wrap items-center justify-between gap-2 px-[18px] min-[761px]:px-6'>
        <h2 className='text-base font-semibold'>{text('profile-center.recentActivity')}</h2>
        {kind &&
          (kinds.length > 1 ? (
            <ToggleGroup
              aria-label={text('profile-center.activityType')}
              className='bg-muted p-0.5'
              size='sm'
              value={[kind]}
              onValueChange={(values) => {
                const next = auditKinds.find((value) => values.includes(value));
                if (next) setPreferredKind(next);
              }}
            >
              {kinds.map((value) => (
                <ToggleGroupItem
                  className='data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm'
                  key={value}
                  value={value}
                >
                  {text(`profile-center.${value}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : (
            <span className='text-xs text-muted-foreground'>{text(`profile-center.${kind}`)}</span>
          ))}
      </header>
      <div className='min-h-[220px] px-[18px] pt-1.5 pb-1 min-[761px]:px-6'>
        {!kinds.length ? (
          <Empty className='min-h-48'>
            <EmptyMedia variant='icon'>
              <Icons.inbox aria-hidden='true' />
            </EmptyMedia>
            <EmptyDescription>{text('profile-center.noActivityAccess')}</EmptyDescription>
          </Empty>
        ) : error ? (
          <div role='alert' className='flex flex-wrap items-center justify-between gap-3 py-4'>
            <p className='text-sm text-destructive'>{text('audit.loadError')}</p>
            <Button size='sm' variant='outline' onClick={() => void load()}>
              {text('audit.retry')}
            </Button>
          </div>
        ) : loading || rows.length > 0 ? (
          <>
            <ol data-testid={loading ? 'profile-activity-skeleton' : undefined}>
              {rows.map((event, index) => (
                <ActivityEvent
                  key={event.id}
                  event={event}
                  kind={kind!}
                  timezone={timezone}
                  hasContinuation={index === rows.length - 1 && (hasMore || loadingMore)}
                />
              ))}
              {(loading || loadingMore) &&
                Array.from({ length: skeletonCount }, (_, idx) => (
                  <li
                    key={`skeleton-${idx}`}
                    data-testid='profile-activity-skeleton-row'
                    aria-hidden='true'
                    className='relative flex gap-3.5 pb-5 not-last:before:absolute not-last:before:start-[13px] not-last:before:top-8 not-last:before:bottom-1 not-last:before:w-px not-last:before:bg-border'
                  >
                    <Skeleton className='size-7 shrink-0 rounded-full' />
                    <div className='min-w-0 flex-1 pt-0.5'>
                      <div className='flex items-center justify-between gap-4'>
                        <Skeleton
                          className={cn(
                            'h-4',
                            SKELETON_TITLE_WIDTHS[idx % SKELETON_TITLE_WIDTHS.length]
                          )}
                        />
                        <Skeleton className='h-3 w-28' />
                      </div>
                      <div className={cn(detailsClass, 'mt-2.5')}>
                        {[0, 1, 2, 3].map((field) => (
                          <Skeleton key={field} className='h-6 w-full' />
                        ))}
                      </div>
                      {kind === 'operation' && <Skeleton className='mt-2.5 h-7 w-full' />}
                    </div>
                  </li>
                ))}
            </ol>

            {loadMoreError && (
              <div
                role='alert'
                data-testid='profile-activity-load-more-error'
                className='mb-3 flex items-center justify-between gap-3 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive'
              >
                <span>{text('profile-center.loadMoreFailed')}</span>
                <button
                  type='button'
                  className='shrink-0 cursor-pointer font-medium underline underline-offset-2'
                  onClick={() => void loadMore()}
                >
                  {text('audit.retry')}
                </button>
              </div>
            )}

            {hasMore && !loadingMore && (
              <button
                type='button'
                data-testid='profile-activity-load-more'
                onClick={() => void loadMore()}
                className='group -mx-1.5 mb-2.5 flex w-[calc(100%+12px)] cursor-pointer items-center gap-3.5 rounded-lg px-1.5 py-1.5 text-left text-muted-foreground transition-colors hover:bg-foreground/4 hover:text-foreground'
              >
                <span
                  aria-hidden='true'
                  className='grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-foreground/25 bg-card text-muted-foreground transition-colors group-hover:border-primary group-hover:bg-primary/10 group-hover:text-primary'
                >
                  <Icons.chevronDown className='size-3.5' />
                </span>
                <span className='text-xs font-medium'>{text('profile-center.loadMore')}</span>
              </button>
            )}
          </>
        ) : (
          <Empty className='min-h-48'>
            <EmptyMedia variant='icon'>
              <Icons.inbox aria-hidden='true' />
            </EmptyMedia>
            <EmptyDescription>{text('profile-center.noActivity')}</EmptyDescription>
          </Empty>
        )}
      </div>
      {kind && !loading && !error && rows.length > 0 && (
        <footer className='flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3 text-xs text-muted-foreground tabular-nums'>
          <span>
            {rows.length < total
              ? text('profile-center.activityShownRange', { shown: rows.length, total })
              : text('profile-center.activityTotalRange', { total })}
          </span>
          {canCollapse && (
            <button
              type='button'
              data-testid='profile-activity-collapse'
              disabled={loadingMore}
              onClick={collapse}
              className='inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50'
            >
              <span>{text('profile-center.collapse')}</span>
              <Icons.chevronUp className='size-3.5' aria-hidden='true' />
            </button>
          )}
        </footer>
      )}
    </section>
  );
}

function ActivityEvent({
  event,
  kind,
  timezone,
  hasContinuation
}: {
  event: AuditEvent;
  kind: AuditKind;
  timezone: string;
  hasContinuation?: boolean;
}) {
  const text = useAdminText();
  const outcome =
    event.outcome ?? (event.status >= 200 && event.status < 400 ? 'success' : 'failure');
  const isOperation = kind === 'operation';
  const operation = event.operation;
  const title =
    operation === 'logout' || (isOperation && operation)
      ? text(`audit.operationTypes.${operation}`)
      : isOperation
        ? operationTitle(event, text)
        : text(
            outcome === 'mfa_challenge'
              ? 'audit.loginAttempt'
              : outcome === 'success'
                ? 'profile-center.loginSuccess'
                : 'profile-center.loginFailure'
          );
  const Indicator =
    outcome === 'mfa_challenge'
      ? IconShield
      : outcome === 'failure'
        ? Icons.close
        : isOperation
          ? Icons.check
          : Icons.login;
  const fields = [
    isOperation && event.resource_id
      ? ['audit.resourceId', event.resource_id]
      : ['audit.username', event.username || text('audit.anonymous')],
    ['audit.client', clientLabel(event.user_agent) || text('audit.otherClient')],
    ['audit.ip', event.ip || '—'],
    ['audit.duration_ms', `${event.duration_ms} ms`]
  ];

  return (
    <li
      data-testid='profile-event'
      className={cn(
        'relative flex gap-3.5 pb-5',
        hasContinuation
          ? 'before:absolute before:start-[13px] before:top-8 before:bottom-1 before:w-px before:border-s before:border-dashed before:border-border'
          : 'not-last:before:absolute not-last:before:start-[13px] not-last:before:top-8 not-last:before:bottom-1 not-last:before:w-px not-last:before:bg-border'
      )}
    >
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-full',
          outcomeClasses[outcome]
        )}
      >
        <Indicator className='size-4' aria-hidden='true' />
      </span>
      <div className='min-w-0 flex-1 pt-0.5'>
        <div className='flex flex-wrap items-baseline justify-between gap-x-[18px] gap-y-2'>
          <div className='flex flex-wrap items-center gap-2 text-sm font-medium'>
            {isOperation && (
              <span className='font-normal text-muted-foreground'>
                {text(`audit.modules.${event.module}`)}
              </span>
            )}
            <span>{title}</span>
            <Badge variant='secondary' className={outcomeClasses[outcome]}>
              {text(outcome === 'mfa_challenge' ? 'audit.mfaChallenge' : `audit.${outcome}`)}
            </Badge>
          </div>
          <time className='text-xs text-muted-foreground tabular-nums'>
            {adminDate(event.occurred_at, timezone)}
          </time>
        </div>
        <dl className={cn(detailsClass, 'mt-2.5 text-xs')}>
          {fields.map(([label, value]) => (
            <div key={label} className='min-w-0'>
              <dt className='text-muted-foreground'>{text(label)}</dt>
              <dd className='mt-0.5 wrap-anywhere tabular-nums'>{value}</dd>
            </div>
          ))}
        </dl>
        {isOperation && event.path && (
          <div className='mt-2.5 flex flex-wrap items-baseline gap-2 rounded-md bg-muted/50 px-2.5 py-1.5 text-xs'>
            <strong>{event.method}</strong>
            <span className='min-w-0 wrap-anywhere'>{event.path}</span>
            <span className='ms-auto text-muted-foreground'>
              {text('audit.httpStatus')} {event.status}
            </span>
          </div>
        )}
        {outcome === 'failure' && (
          <p className='mt-2 wrap-anywhere text-xs text-destructive'>
            {text('audit.errorInfo')} · {event.error_code || text('audit.requestFailed')}
          </p>
        )}
      </div>
    </li>
  );
}

function operationTitle(event: AuditEvent, text: ReturnType<typeof useAdminText>) {
  const moduleName = text(`audit.modules.${event.module}`);
  if (event.module === 'auth') return moduleName;
  const action =
    event.method === 'POST' ? 'create' : event.method === 'DELETE' ? 'remove' : 'update';
  return text(`audit.actions.${action}`, { module: moduleName });
}
