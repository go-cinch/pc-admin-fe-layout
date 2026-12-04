'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconShield } from '@tabler/icons-react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyMedia } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { auditProfileFields } from '@/features/admin/field-selectors';
import { adminDate, type AuditEvent, type AuditKind } from '@/features/admin/model';
import { getAuditList } from '@/features/admin/service';
import { clientLabel } from '@/features/audit/presentation';
import { useLocale } from '@/features/i18n/locale-context';
import {
  panelClass,
  useAdminIdentity,
  useAdminText,
  useAdminTimezone
} from '@/features/system/components/admin-ui';
import { cn } from '@/lib/utils';

const auditKinds = ['login', 'operation'] as const;
const outcomeClasses = {
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  failure: 'bg-destructive/10 text-destructive',
  mfa_challenge: 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
};
const detailsClass = 'grid grid-cols-2 gap-x-[18px] gap-y-2 min-[1101px]:grid-cols-4';

export default function ProfileActivity() {
  const text = useAdminText();
  const user = useAdminIdentity();
  const timezone = useAdminTimezone();
  const { locale } = useLocale();
  const [preferredKind, setPreferredKind] = useState<AuditKind>('login');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; events: AuditEvent[] | null }>();
  const kinds = auditKinds.filter(
    (kind) =>
      user?.permission.permission_scope === '*' || user?.permission.menus.includes(`/audit/${kind}`)
  );
  const kind = kinds.includes(preferredKind) ? preferredKind : kinds[0];
  const username = user?.username;
  const key = JSON.stringify([user?.id, username, kind, locale, timezone, retry]);
  const current = result?.key === key ? result : undefined;
  const events = current?.events;
  const loading = Boolean(kind && username && !current);

  useEffect(() => {
    if (!kind || !username) return;
    let active = true;
    const to = Date.now();
    getAuditList(kind, {
      f: auditProfileFields[kind],
      username,
      from: to - 30 * 86_400_000,
      to,
      p: 1,
      s: 6,
      sort: 'newest',
      time_zone: timezone
    })
      .then(({ items }) => {
        if (active) setResult({ key, events: items });
      })
      .catch(() => {
        if (active) setResult({ key, events: null });
      });
    return () => {
      active = false;
    };
  }, [key, kind, timezone, username]);

  return (
    <section className={cn(panelClass, 'p-0')} data-testid='profile-activity' aria-busy={loading}>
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
        {loading ? (
          <ol aria-hidden='true'>
            {[0, 1, 2].map((index) => (
              <li key={index} className='flex gap-3.5 pb-5'>
                <Skeleton className='size-7 shrink-0 rounded-full' />
                <div className='min-w-0 flex-1 pt-0.5'>
                  <div className='flex justify-between gap-2'>
                    <Skeleton className='h-5 w-34' />
                    <Skeleton className='h-4 w-28' />
                  </div>
                  <div className={cn(detailsClass, 'mt-2.5')}>
                    {[0, 1, 2, 3].map((field) => (
                      <div key={field} className='grid gap-1'>
                        <Skeleton className='h-3 w-12' />
                        <Skeleton className='h-4 max-w-24' />
                      </div>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        ) : events === null ? (
          <div role='alert' className='flex flex-wrap items-center justify-between gap-3'>
            <p>{text('audit.loadError')}</p>
            <Button size='sm' variant='outline' onClick={() => setRetry((value) => value + 1)}>
              {text('audit.retry')}
            </Button>
          </div>
        ) : kind && events?.length ? (
          <ol>
            {events.map((event) => (
              <ActivityEvent key={event.id} event={event} kind={kind} timezone={timezone} />
            ))}
          </ol>
        ) : (
          <Empty className='min-h-48'>
            <EmptyMedia variant='icon'>
              <Icons.inbox aria-hidden='true' />
            </EmptyMedia>
            <EmptyDescription>
              {text(kind ? 'profile-center.noActivity' : 'profile-center.noActivityAccess')}
            </EmptyDescription>
          </Empty>
        )}
      </div>
      {kind && username && (
        <footer className='flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3 text-xs text-muted-foreground'>
          {!!events?.length && text('profile-center.activityRange', { count: events.length })}
          <Link
            className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ms-auto')}
            href={{ pathname: `/audit/${kind}`, query: { username, days: '30' } }}
          >
            {text('profile-center.viewAudit')}
          </Link>
        </footer>
      )}
    </section>
  );
}

function ActivityEvent({
  event,
  kind,
  timezone
}: {
  event: AuditEvent;
  kind: AuditKind;
  timezone: string;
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
      className='relative flex gap-3.5 pb-5 not-last:before:absolute not-last:before:start-[13px] not-last:before:top-8 not-last:before:bottom-1 not-last:before:w-px not-last:before:bg-border'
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
