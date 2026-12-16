/* oxlint-disable react/set-state-in-effect -- Reset async catalog state when the controlled record changes. */
'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/features/i18n/locale-context';
import { type AdminRecord } from '@/features/admin/model';
import { getPermissionCatalog, hydrateActions } from './service';
import { actionSelection, normalizeSelection } from './permission-selection';
import { expandEffectiveSelection } from './permission-sources';
import { menuResourceKeys } from './resource-catalog';
import { permissionResult } from './permission-result';
import ResourceEditor from './resource-editor';
import type { ActionConfig, ActionResourceBinding, PermissionCatalog, UserPermissionSource } from './types';

export default function PermissionDetail({
  record,
  focusField
}: {
  record: AdminRecord;
  focusField?: 'button' | 'menu';
}) {
  const { pick } = useLocale();
  const root = useRef<HTMLElement>(null);
  const [source, setSource] = useState('all');
  const [catalog, setCatalog] = useState<PermissionCatalog>();
  const [resolved, setResolved] = useState<Record<string, ActionResourceBinding[]>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const sources = record.permission_sources as UserPermissionSource[] | undefined;
  const signature = JSON.stringify([
    record.id,
    record.action_codes,
    record.actions,
    sources,
    record.config
  ]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    setResolved({});
    const actions = sources
      ? sources.flatMap((entry) => entry.actions)
      : Array.isArray(record.actions)
        ? record.actions
        : record.config
          ? [record]
          : [];
    const codes = [
      ...new Set([
        ...(sources
          ? sources.flatMap((entry) => entry.action_codes)
          : Array.isArray(record.action_codes)
            ? record.action_codes.map(String)
            : []),
        ...actions.map((action) => String(action.code))
      ])
    ];
    const supplied = new Map(actions.filter((action) => action.config).map((action) => [String(action.code), action]));
    Promise.all([getPermissionCatalog(), hydrateActions(codes.filter((code) => !supplied.has(code)))])
      .then(([document, definitions]) => {
        if (!active) return;
        const next: Record<string, ActionResourceBinding[]> = {},
          missing: string[] = [];
        for (const code of codes) {
          try {
            const action = supplied.get(code) ?? definitions.get(code);
            if (!action) throw new Error();
            const bindings = actionSelection(document.resource_catalog, action);
            next[code] = sources
              ? expandEffectiveSelection(document.resource_catalog, bindings)
              : bindings;
          } catch {
            missing.push(code);
          }
        }
        setCatalog(document);
        setResolved(next);
        setMissing(missing);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [signature, retry]);
  const visibleSources = sources?.filter((entry) => source === 'all' || entry.kind === source);
  const visibleCodes = visibleSources
    ? [
        ...new Set(
          visibleSources.flatMap((entry) => [
            ...entry.action_codes,
            ...entry.actions.map((action) => action.code)
          ])
        )
      ]
    : Object.keys(resolved);
  const selection = catalog
    ? normalizeSelection(
        catalog.resource_catalog,
        visibleCodes.flatMap((code) => resolved[code] ?? [])
      )
    : [];
  useEffect(() => {
    const panel = root.current;
    if (!panel || !focusField || loading || failed || !catalog) return;
    const result = permissionResult(record.config as ActionConfig | undefined);
    const owners = menuResourceKeys(catalog.resource_catalog);
    const keys = new Set(
      focusField === 'menu' ? result.menus.map((key) => owners.get(key)) : result.features
    );
    const attribute =
      focusField === 'menu' ? 'data-permission-resource-key' : 'data-permission-feature-key';
    const targets = Array.from(panel.querySelectorAll<HTMLElement>(`[${attribute}]`)).filter(
      (target) => keys.delete(target.getAttribute(attribute) ?? '')
    );
    const clearHighlight = () => {
      for (const target of targets) delete target.dataset.permissionHighlight;
      delete panel.dataset.highlightedField;
    };
    for (const target of targets) target.dataset.permissionHighlight = focusField;
    if (targets.length) panel.dataset.highlightedField = focusField;
    (targets[0] ?? panel).scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
    const timeout = window.setTimeout(clearHighlight, 2200);
    return () => {
      window.clearTimeout(timeout);
      clearHighlight();
    };
  }, [catalog, failed, focusField, loading, record]);
  return (
    <section
      ref={root}
      className='space-y-4 [&_[data-permission-highlight]]:rounded [&_[data-permission-highlight]]:bg-accent [&_[data-permission-highlight]]:ring-2 [&_[data-permission-highlight]]:ring-primary/60'
      data-testid='permission-detail'
      aria-busy={loading}
    >
      <h3 className='font-semibold'>{pick('Permissions', '权限')}</h3>
      {sources && (
        <>
          <div
            className='flex flex-wrap gap-2'
            data-testid='permission-source-filter'
            role='group'
            aria-label={pick('Permission sources', '权限来源')}
          >
            {[
              ['direct', pick('User', '用户')],
              ['role', pick('Role', '角色')],
              ['group', pick('User group', '用户组')],
              ['all', pick('All', '全部')]
            ].map(([key, title]) => (
              <Button
                key={key}
                type='button'
                aria-pressed={source === key}
                variant={source === key ? 'default' : 'outline'}
                onClick={() => setSource(key)}
              >
                {title}
              </Button>
            ))}
          </div>
          <p className='text-sm text-muted-foreground'>
            {visibleSources
              ?.filter((entry) => entry.kind !== 'direct')
              .map((entry) => entry.name)
              .join(', ')}
          </p>
        </>
      )}
      {failed && (
        <div role='alert' className='flex items-center gap-3 rounded-lg border border-destructive/40 p-3'>
          <span>{pick('Unable to load permissions', '无法加载权限')}</span>
          <Button type='button' variant='outline' onClick={() => setRetry((value) => value + 1)}>
            {pick('Retry', '重试')}
          </Button>
        </div>
      )}
      {missing.filter((code) => !sources || visibleCodes.includes(code)).length > 0 && (
        <p className='text-amber-600 dark:text-amber-400'>
          {pick('Some revoked definitions cannot be displayed.', '部分已撤销的权限定义无法显示。')}
        </p>
      )}
      {loading ? (
        <div className='space-y-3 rounded-lg border p-4' aria-hidden='true'>
          <div className='flex items-center gap-2'>
            <Skeleton className='h-6 w-28' />
            <Skeleton className='h-6 w-20' />
          </div>
          <div className='grid gap-4 md:grid-cols-[14rem_1fr]'>
            <div className='space-y-2 border-e pe-3'>
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className='h-8 w-full' />
              ))}
            </div>
            <div className='space-y-3'>
              <Skeleton className='h-5 w-36' />
              <div className='flex flex-wrap gap-2'>
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className='h-7 w-20' />
                ))}
              </div>
              <Skeleton className='h-20 w-full' />
            </div>
          </div>
        </div>
      ) : (
        !failed &&
        catalog && (
          <>
            <ResourceEditor key={source} catalog={catalog} selection={selection} readOnly />
            {!selection.length && (
              <p className='text-muted-foreground'>
                {pick('No permissions in this source', '此来源暂无权限')}
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
