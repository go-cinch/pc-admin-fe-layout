'use client';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { useStatisticsWarning } from '@/features/admin/statistics-warning';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { AButton, useAdminText, useAdminTimezone, panelClass, mutedClass } from './admin-ui';
import { getAdminSummary } from '@/features/admin/service';
import {
  type AdminResource,
  type AdminSummary,
  type AdminQuery,
  type SummaryDay,
  selectedGroupNames,
  overviewGroupName
} from '@/features/admin/model';
interface Props {
  resource: AdminResource;
  allowed: boolean;
  refreshKey: number;
  filters: AdminQuery;
  canRefresh?: boolean;
  onFilter?: (updates: AdminQuery) => void;
  onGroup?: (id: number) => void;
}
export default function ManagementOverview({
  resource,
  allowed,
  refreshKey,
  filters,
  canRefresh = true,
  onFilter,
  onGroup
}: Props) {
  const text = useAdminText();
  const timezone = useAdminTimezone();
  const { label: catalogLabel } = useCatalogLabels();
  const groupName = (key: string) =>
    overviewGroupName(
      resource,
      key,
      (value) => catalogLabel('groups', value),
      text('system-insights.ungrouped')
    );
  const [days, setDays] = useState(14);
  const [summary, setSummary] = useState<AdminSummary>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const showWarning = useStatisticsWarning(error);
  useEffect(() => {
    let active = true;
    if (!allowed) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setLoading(true);
    setError(false);
    getAdminSummary(resource, resource === 'user' ? { days, time_zone: timezone } : {})
      .then((value) => {
        if (active) setSummary(value);
      })
      .catch(() => {
        if (active) {
          setSummary(undefined);
          setError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resource, allowed, refreshKey, days, timezone, retry]);
  if (!allowed) return null;
  const count = (key: string) => summary?.counts[key] ?? 0;
  function metric(label: string, value: number, key?: string, filter?: string | number | boolean) {
    const pressed = key ? String(filters[key] ?? '') === String(filter ?? '') : false;
    return (
      <button
        type='button'
        key={label}
        data-testid={
          key === 'status'
            ? 'management-status-' + ['pending', 'active', 'locked'][Number(filter)]
            : undefined
        }
        disabled={loading || error || !key || !onFilter}
        aria-pressed={key ? pressed : undefined}
        className='min-w-0 rounded-lg border p-4 text-start transition hover:bg-muted/50 disabled:cursor-default'
        onClick={() => key && onFilter?.({ [key]: pressed ? undefined : filter })}
      >
        <span className={mutedClass}>{label}</span>
        <strong
          data-testid={
            key === 'status'
              ? 'management-stat-' + ['pending', 'active', 'locked'][Number(filter)]
              : undefined
          }
          className='mt-2 block text-2xl tabular-nums'
        >
          {loading ? (
            <Skeleton className='h-8 w-16' />
          ) : error ? (
            '—'
          ) : (
            value.toLocaleString()
          )}
        </strong>
      </button>
    );
  }
  function selectDay(day: SummaryDay, login: boolean) {
    const key = login ? 'last_logged_in' : 'created';
    const same = Number(filters[`${key}_from`]) === day.from;
    onFilter?.({
      [`${key}_from`]: same ? undefined : day.from,
      [`${key}_to`]: same ? undefined : day.to
    });
  }
  const groupKey = resource === 'role' ? 'groups_all' : 'groups_exact';
  const selectedGroups = selectedGroupNames(filters[groupKey]);
  const maxDay = Math.max(
    1,
    ...(summary?.trend.flatMap((day) => [day.count, day.recent_logged_in_users]) ?? [])
  );
  const maxGroup = Math.max(1, ...(summary?.groups.map((group) => group.count) ?? []));
  const warning = showWarning && (
    <div
      role='alert'
      className='mb-3 flex items-center gap-3 rounded-lg border border-amber-500/40 p-3'
    >
      <span>{text('system-insights.overviewError')}</span>
      {canRefresh && (
        <AButton onClick={() => setRetry((value) => value + 1)}>
          {text('system-insights.retry')}
        </AButton>
      )}
    </div>
  );
  if (resource === 'role' || resource === 'user-group') {
    const isRole = resource === 'role';
    const metrics = [
      {
        id: 'total',
        label: text(isRole ? 'system-insights.roles' : 'system-insights.groups'),
        value: summary?.total ?? 0,
        filter: undefined
      },
      {
        id: 'with-permissions',
        label: text('system-insights.withPermissions'),
        value: count('with_permissions'),
        filter: true
      },
      {
        id: 'without-permissions',
        label: text('system-insights.withoutPermissions'),
        value: count('without_permissions'),
        filter: false
      }
    ];
    if (!isRole)
      metrics.push({
        id: 'empty',
        label: text('system-insights.withoutMembers'),
        value: count('empty_groups'),
        filter: false
      });
    return (
      <section
        data-testid='management-overview'
        aria-label={text('system-insights.overview')}
        aria-busy={loading}
      >
        {warning}
        <div className='grid min-w-0 gap-4 min-[951px]:grid-cols-2 min-[1201px]:grid-cols-[minmax(0,1.45fr)_minmax(290px,1fr)]'>
          <div className={`${panelClass} min-h-[260px] min-w-0`}>
            <h2 className='mb-4 text-[15px] font-semibold'>
              {text(isRole ? 'system-insights.roleDistribution' : 'system-insights.membersByGroup')}
            </h2>
            <div
              data-testid='management-group-distribution'
              className='grid h-[180px] auto-rows-[minmax(26px,1fr)] gap-x-5 gap-y-3 overflow-auto min-[741px]:grid-cols-2 min-[951px]:grid-cols-1 min-[1201px]:grid-cols-2'
            >
              {(() => {
                const groups = summary?.groups ?? [];
                const labelCounts = new Map<string, number>();
                for (const g of groups) {
                  const lbl = groupName(g.name);
                  labelCounts.set(lbl, (labelCounts.get(lbl) ?? 0) + 1);
                }
                return groups.map((group) => {
                  const baseName = groupName(group.name);
                  const isDup = (labelCounts.get(baseName) ?? 0) > 1 && group.name !== baseName;
                  const displayName = isDup ? `${baseName} (${group.name})` : baseName;
                  const pressed = selectedGroups.includes(group.name);
                  return (
                    <button
                      type='button'
                      key={`${group.id ?? ''}:${group.name}`}
                      data-testid={isRole ? 'management-role-group' : undefined}
                      aria-label={isRole ? text('system-insights.selectGroup', { name: baseName }) : displayName}
                      aria-pressed={isRole ? pressed : undefined}
                      disabled={loading || error || (isRole ? !onFilter : !onGroup)}
                      className='grid min-w-0 grid-cols-[minmax(80px,1fr)_minmax(50px,2fr)_minmax(2rem,auto)] items-center gap-3 rounded-md px-2 py-1 text-left text-xs hover:bg-muted/50 aria-pressed:bg-muted'
                      onClick={() => {
                        if (!isRole) {
                          if (group.id) onGroup?.(group.id);
                          return;
                        }
                        const next = pressed
                          ? selectedGroups.filter((value) => value !== group.name)
                          : [...selectedGroups, group.name];
                        onFilter?.({ [groupKey]: next.length ? JSON.stringify(next) : undefined });
                      }}
                    >
                      <span className='min-w-0 truncate text-muted-foreground' title={displayName}>
                        {displayName}
                      </span>
                      <span className='h-[7px] overflow-hidden rounded bg-muted'>
                        <span
                          className='block h-full rounded bg-primary'
                          style={{ width: `${(100 * group.count) / maxGroup}%` }}
                        />
                      </span>
                      <strong className='text-right font-medium tabular-nums'>{group.count}</strong>
                    </button>
                  );
                });
              })()}
              {loading &&
                !summary &&
                Array.from({ length: 6 }, (_, index) => (
                  <div
                    key={index}
                    aria-hidden='true'
                    className='grid min-w-0 grid-cols-[minmax(80px,1fr)_minmax(50px,2fr)_minmax(2rem,auto)] items-center gap-3 px-2 py-1'
                  >
                    <Skeleton className='h-3.5 w-4/5' />
                    <Skeleton className='h-[7px] w-full' />
                    <Skeleton className='ms-auto h-3.5 w-6' />
                  </div>
                ))}
              {!loading && !summary?.groups.length && (
                <p className='col-span-full m-auto text-sm text-muted-foreground'>
                  {text('system-insights.noSummary')}
                </p>
              )}
            </div>
          </div>
          <div className={`${panelClass} min-h-[260px] min-w-0`}>
            <h2 className='mb-4 text-[15px] font-semibold'>
              {text(isRole ? 'system-insights.roleOverview' : 'system-insights.groupOverview')}
            </h2>
            <div className='flex flex-wrap divide-x py-1 max-[540px]:grid max-[540px]:grid-cols-2 max-[540px]:gap-y-4 max-[540px]:divide-x-0'>
              {metrics.map(({ id, label, value, filter }) => {
                const filterKey = id === 'empty' ? 'has_members' : 'has_permissions';
                const pressed = String(filters[filterKey] ?? '') === String(filter ?? '');
                return (
                  <div key={id} className='min-w-0 flex-1 px-3 first:pl-0 min-[1201px]:px-[18px]'>
                    <strong
                      data-testid={`management-stat-${id === 'empty' ? 'empty-groups' : id}`}
                      className='mb-2 block text-[28px] font-semibold leading-tight tabular-nums'
                    >
                      {loading ? (
                        <Skeleton className='h-8 w-16' />
                      ) : error ? (
                        '—'
                      ) : (
                        value.toLocaleString()
                      )}
                    </strong>
                    <button
                      type='button'
                      data-testid={`management-${resource}-filter-${id}`}
                      aria-pressed={pressed}
                      disabled={loading || error || !onFilter}
                      className='rounded-sm text-start text-xs text-primary underline-offset-4 hover:underline aria-pressed:underline'
                      onClick={() =>
                        onFilter?.({ [filterKey]: id === 'empty' && pressed ? undefined : filter })
                      }
                    >
                      {label}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      data-testid='management-overview'
      aria-label={text('system-insights.overview')}
      aria-busy={loading}
      className={panelClass}
    >
      <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
        <h2 className='font-semibold'>{text('system-insights.overview')}</h2>
        {resource === 'user' && (
          <div role='group' aria-label={text('system-insights.period')} className='flex gap-2'>
            {[14, 30].map((value) => (
              <AButton key={value} active={days === value} onClick={() => setDays(value)}>
                {text('system-insights.lastDays', { count: value })}
              </AButton>
            ))}
          </div>
        )}
      </div>
      {warning}
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-5'>
        {metric(
          text(
            resource === 'user'
              ? 'system-insights.userTotal'
              : resource === 'action'
                ? 'system-insights.actionTotal'
                : 'system-insights.all'
          ),
          summary?.total ?? 0
        )}
        {resource === 'user' && (
          <>
            {metric(text('system.status.active'), count('active'), 'status', 1)}
            {metric(text('system.status.pending'), count('pending'), 'status', 0)}
            {metric(text('system.status.locked'), count('locked'), 'status', 2)}
            {metric(text('system-insights.recentLoginUsers'), count('recent_logged_in_users'))}
          </>
        )}
        {resource === 'action' && (
          <>
            {metric(text('system-insights.businessGroups'), summary?.groups.length ?? 0)}
            {['resource', 'menu', 'button'].map((key) =>
              metric(text(`system-insights.${key}Configured`), count(key))
            )}
          </>
        )}
        {resource === 'dictionary' && (
          <>
            {metric(text('system.enabled.yes'), count('enabled'), 'enabled', true)}
            {metric(text('system.enabled.no'), count('disabled'), 'enabled', false)}
          </>
        )}
        {resource === 'whitelist' && (
          <>
            {metric(text('system.category.permission'), count('permission'), 'category', 0)}
            {metric('JWT', count('jwt'), 'category', 1)}
          </>
        )}
      </div>
      {resource === 'user' && (
        <div className='mt-5'>
          <h3 className='mb-3 font-medium'>{text('system-insights.userTrend')}</h3>
          <div className='flex gap-1 pb-3' style={{ minHeight: 160 }}>
            {loading && !summary
              ? Array.from({ length: days }, (_, i) => {
                  const showTick =
                    days <= 14 || i === 0 || i === days - 1 || i % Math.ceil(days / 7) === 0;
                  return (
                    <div
                      className='flex min-w-0 flex-1 flex-col items-center'
                      key={i}
                      aria-hidden='true'
                    >
                      <div className='flex h-28 w-full items-end justify-center gap-0.5'>
                        <Skeleton
                          className='w-1.5 max-w-2 flex-1 rounded-t'
                          style={{ height: `${25 + ((i * 19) % 55)}%` }}
                        />
                        <Skeleton
                          className='w-1.5 max-w-2 flex-1 rounded-t'
                          style={{ height: `${20 + ((i * 29) % 50)}%` }}
                        />
                      </div>
                      <span className='mt-2 h-4 text-xs'>
                        {showTick ? <Skeleton className='h-3 w-8' /> : null}
                      </span>
                    </div>
                  );
                })
              : (summary?.trend ?? []).map((day, index, list) => {
                  const showTick =
                    list.length <= 14 ||
                    index === 0 ||
                    index === list.length - 1 ||
                    index % Math.ceil(list.length / 7) === 0;
                  return (
                    <div className='flex min-w-0 flex-1 flex-col items-center' key={day.date}>
                      <div className='flex h-28 w-full items-end justify-center gap-0.5'>
                        {[false, true].map((login) => (
                          <button
                            key={String(login)}
                            type='button'
                            disabled={loading || !onFilter}
                            aria-pressed={
                              Number(filters[login ? 'last_logged_in_from' : 'created_from']) ===
                              day.from
                            }
                            data-testid={login ? undefined : 'management-day-' + day.date}
                            aria-label={text(
                              login
                                ? 'system-insights.recentLoginDay'
                                : 'system-insights.newUserDay',
                              {
                                date: day.date,
                                count: login ? day.recent_logged_in_users : day.count
                              }
                            )}
                            title={text(
                              login
                                ? 'system-insights.recentLoginDay'
                                : 'system-insights.newUserDay',
                              {
                                date: day.date,
                                count: login ? day.recent_logged_in_users : day.count
                              }
                            )}
                            className={
                              login
                                ? 'w-1.5 max-w-2 flex-1 rounded-t bg-emerald-500 focus:ring-2'
                                : 'w-1.5 max-w-2 flex-1 rounded-t bg-primary focus:ring-2'
                            }
                            style={{
                              height: `${Math.max(3, (100 * (login ? day.recent_logged_in_users : day.count)) / maxDay)}%`
                            }}
                            onClick={() => selectDay(day, login)}
                          />
                        ))}
                      </div>
                      <span className='mt-2 h-4 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums'>
                        {showTick ? day.date.slice(5) : ''}
                      </span>
                    </div>
                  );
                })}
          </div>
        </div>
      )}
      {resource === 'action' && (
        <div className='mt-4 grid max-h-40 gap-2 overflow-y-auto pe-1 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6'>
          {loading && !summary
            ? Array.from({ length: 6 }, (_, index) => (
                <div key={index} className='rounded-lg border p-2' aria-hidden='true'>
                  <div className='flex items-center justify-between gap-2'>
                    <Skeleton className='h-4 w-2/3' />
                    <Skeleton className='h-4 w-6' />
                  </div>
                  <Skeleton className='mt-1.5 h-1 w-full' />
                </div>
              ))
            : (summary?.groups ?? []).map((group) => {
                const name = groupName(group.name);
                return (
                  <button
                    aria-label={text('system-insights.selectGroup', { name })}
                    key={`${group.id ?? ''}:${group.name}`}
                    type='button'
                    disabled={loading || error || !onFilter}
                    aria-pressed={selectedGroups.includes(group.name)}
                    className='min-w-0 rounded-lg border p-2 text-start text-sm hover:bg-muted/50'
                    onClick={() => {
                      const next = selectedGroups.includes(group.name)
                        ? selectedGroups.filter((value) => value !== group.name)
                        : [...selectedGroups, group.name];
                      onFilter?.({ [groupKey]: next.length ? JSON.stringify(next) : undefined });
                    }}
                  >
                    <span className='flex items-center justify-between gap-2'>
                      <span className='min-w-0 truncate' title={name}>
                        {name}
                      </span>
                      <strong className='shrink-0 tabular-nums'>{group.count}</strong>
                    </span>
                    <span className='mt-1 block h-1 overflow-hidden rounded bg-muted'>
                      <span
                        className='block h-full rounded bg-primary'
                        style={{ width: `${(100 * group.count) / maxGroup}%` }}
                      />
                    </span>
                  </button>
                );
              })}
        </div>
      )}
    </section>
  );
}
