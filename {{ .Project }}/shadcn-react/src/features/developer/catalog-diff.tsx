'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { adminDate } from '@/features/admin/model';
import { useLocale } from '@/features/i18n/locale-context';
import { pendingGroupRenames } from '@/features/permissions/action-group-model';
import { useAdminText } from '@/features/system/components/admin-ui';
import { StyledSelect } from '@/features/system/components/record-selects';
import ResultPagination from '@/features/system/components/result-pagination';
import CatalogJsonCompare from './catalog-json-compare';
import {
  assign,
  merge,
  messageCategories,
  stable,
  validate,
  type Catalog,
  type Change,
  type Conflict,
  type EditorUI,
  type Problem
} from './catalog-model';
import { catalogPathLabel } from './catalog-path-label';
import { pendingResourceRenames } from './resource-renames';

function displayValue(value: unknown) {
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

export default function CatalogDiff({
  base,
  document,
  online,
  ui,
  changes,
  conflicts,
  problems,
  fetchedAt,
  disabled,
  loading,
  onRefresh,
  onRebase,
  onMutateUI,
  onRevertChange
}: {
  base: Catalog;
  document: Catalog;
  online: Catalog;
  ui: EditorUI;
  changes: Change[];
  conflicts: Conflict[];
  problems: Problem[];
  fetchedAt: number;
  disabled: boolean;
  loading: boolean;
  onRefresh: () => void;
  onRebase: (next: Catalog) => void;
  onMutateUI: (mutate: (ui: EditorUI) => void) => void;
  onRevertChange: (path: string[], before: unknown) => void;
}) {
  const textLabel = useAdminText();
  const { timezone } = useLocale();
  const t = (key: string) => textLabel(`developer.${key}`);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [mergeError, setMergeError] = useState('');
  const [mergeErrorPath, setMergeErrorPath] = useState('');

  const groupRenames = useMemo(
    () => Object.entries(pendingGroupRenames(online, document, ui.groupRenames)),
    [online, document, ui.groupRenames]
  );

  const resourceRenames = useMemo(() => {
    const renames = pendingResourceRenames(
      online,
      document,
      ui.resourceRenames,
      ui.featureRenames
    );
    return [
      ...Object.entries(renames.resources).map(([from, to]) => ({
        kind: 'resources',
        from,
        to
      })),
      ...Object.entries(renames.features).map(([from, to]) => ({
        kind: 'features',
        from,
        to
      }))
    ];
  }, [online, document, ui.resourceRenames, ui.featureRenames]);

  const filtered = useMemo(
    () =>
      changes.filter(
        (c) =>
          (!ui.diffKind || c.kind === ui.diffKind) &&
          (!ui.diffQuery ||
            (
              catalogPathLabel(c.path, textLabel) +
              c.path.join(' / ') +
              stable(c.before) +
              stable(c.after)
            )
              .toLocaleLowerCase()
              .includes(ui.diffQuery.toLocaleLowerCase()))
      ),
    [changes, ui.diffKind, ui.diffQuery, textLabel]
  );

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    setPage((prev) => Math.min(prev, pages));
  }, [pages]);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

  const snapshot = useMemo(() => stable(online), [online]);
  const choiceOf = (c: Conflict) =>
    ui.resolutionSnapshot === snapshot
      ? ui.resolutions[JSON.stringify(c.path)]
      : undefined;
  const unresolved = conflicts.filter((c) => !choiceOf(c)?.choice).length;

  function choose(c: Conflict, mode: 'local' | 'online' | 'custom') {
    onMutateUI((next) => {
      if (next.resolutionSnapshot !== snapshot) next.resolutions = {};
      next.resolutionSnapshot = snapshot;
      next.resolutions[JSON.stringify(c.path)] = {
        choice: mode,
        custom:
          typeof c.after === 'string'
            ? c.after
            : JSON.stringify(c.after ?? null, null, 2)
      };
    });
    setMergeError('');
    setMergeErrorPath('');
  }

  function applyMerge() {
    const next = merge(base, document, online).document;
    for (const c of conflicts) {
      const resolved = choiceOf(c);
      if (!resolved) return;
      let value = resolved.choice === 'online' ? c.before : c.after;
      if (resolved.choice === 'custom') {
        try {
          value =
            typeof c.after === 'string' || typeof c.before === 'string'
              ? resolved.custom
              : JSON.parse(resolved.custom);
        } catch {
          setMergeError('invalidJson');
          setMergeErrorPath('');
          return;
        }
      }
      assign(next, c.path, value);
    }
    const blocking = validate(next).filter((p) => !p.warning);
    if (blocking.length > 0) {
      setMergeError('validationFailed');
      setMergeErrorPath(blocking[0]?.path.join(' / ') ?? '');
      return;
    }
    onRebase(next);
    onMutateUI((nextUI) => {
      nextUI.resolutions = {};
    });
    setMergeError('');
    setMergeErrorPath('');
  }

  function locate(problem: Problem) {
    const path = problem.path;
    onMutateUI((next) => {
      if (path[0] === 'locales' || path[0] === 'default_locale') {
        next.tab = 'languages';
      } else if (path[0] === 'scopes') {
        next.tab = 'scopes';
      } else if (
        path[0] === 'group_order' ||
        (path[0] === 'messages' && path[2] === 'frontend' && path[3] === 'groups')
      ) {
        next.tab = 'groups';
      } else if (path[0] === 'messages') {
        next.tab = 'messages';
        const categoryIndex = messageCategories.includes(path[1] ?? '') ? 1 : 2;
        next.category = path[categoryIndex] === 'backend' ? 'backend' : 'frontend';
        next.messageQuery = path.slice(categoryIndex + 1).join('.');
        next.messagePage = 1;
      } else if (path[1] === 'resources') {
        next.tab = 'resources';
        next.resource = path[2] ?? '';
        next.scope = next.resource.split(':')[0] || 'admin';
      } else {
        next.tab = 'resources';
      }
    });
  }

  function actionLabel(change: Change) {
    if (change.kind === 'added') return t('undoAdd');
    if (change.kind === 'deleted') return t('restore');
    return t('useOnline');
  }

  const errorCount = problems.filter((p) => !p.warning).length;
  const warningCount = problems.filter((p) => p.warning).length;
  const kindOptions = ['', 'added', 'changed', 'deleted'].map((value) => ({
    value,
    label: `${t(value || 'all')} ${
      value ? changes.filter((c) => c.kind === value).length : changes.length
    }`
  }));

  return (
    <div className='space-y-4'>
      <section className='rounded-lg border p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <h3 className='text-base font-semibold'>{t('versionCompare')}</h3>
            <p className='mt-1 text-[13px] text-muted-foreground'>{t('compareHint')}</p>
          </div>
          <Button type='button' variant='outline' disabled={loading} onClick={onRefresh}>
            {t('fetchOnline')}
          </Button>
        </div>
        <div className='my-4 flex flex-wrap items-center justify-between gap-4 text-sm'>
          <span>{t('localDraft')}</span>
          <span>
            {t('onlineLatest')} · {fetchedAt ? adminDate(fetchedAt, timezone) : '—'}
          </span>
        </div>
        <div className='flex items-start gap-2.5 rounded-md border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-[13px]'>
          <Icons.info aria-hidden='true' className='mt-0.5 size-4 shrink-0 text-primary' />
          <span>{t('refreshKeepsDraft')}</span>
        </div>
      </section>

      {!!conflicts.length && (
        <section className='space-y-4 rounded-lg border p-5' data-testid='catalog-conflicts'>
          <div className='flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-800 dark:text-amber-200'>
            <Icons.alertCircle aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
            <span>
              {t('conflictHint')} · {conflicts.length}
            </span>
          </div>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <h3 className='text-base font-semibold'>{t('resolveConflicts')}</h3>
            <Badge
              variant='outline'
              className={
                unresolved
                  ? 'border-destructive/40 bg-destructive/10 text-destructive'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }
            >
              {t('unresolved')} {unresolved}
            </Badge>
          </div>

          {conflicts.map((c) => {
            const pathKey = JSON.stringify(c.path);
            const resolved = choiceOf(c);
            return (
              <article
                key={pathKey}
                data-field-path={pathKey}
                className='space-y-3 border-b py-4 last:border-b-0'
              >
                <strong
                  className='block break-words font-mono text-xs'
                  data-testid='conflict-path'
                  title={c.path.join(' / ')}
                >
                  {catalogPathLabel(c.path, textLabel)}
                </strong>
                <div className='grid grid-cols-1 gap-3 md:grid-cols-3'>
                  <div className='min-w-0 rounded-md border bg-muted/40 p-3'>
                    <div className='mb-1.5 text-xs font-medium text-muted-foreground'>
                      {t('localDraft')}
                    </div>
                    <pre
                      data-testid='conflict-local'
                      className='max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-emerald-50 p-2.5 text-xs text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200'
                    >
                      {displayValue(c.after)}
                    </pre>
                  </div>
                  <div className='min-w-0 rounded-md border bg-muted/40 p-3'>
                    <div className='mb-1.5 text-xs font-medium text-muted-foreground'>
                      {t('editBase')}
                    </div>
                    <pre className='max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-background p-2.5 text-xs'>
                      {displayValue(c.base)}
                    </pre>
                  </div>
                  <div className='min-w-0 rounded-md border bg-muted/40 p-3'>
                    <div className='mb-1.5 text-xs font-medium text-muted-foreground'>
                      {t('onlineLatest')}
                    </div>
                    <pre
                      data-testid='conflict-online'
                      className='max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-rose-50 p-2.5 text-xs text-rose-950 dark:bg-rose-950/40 dark:text-rose-200'
                    >
                      {displayValue(c.before)}
                    </pre>
                  </div>
                </div>
                <div className='inline-flex rounded-md bg-muted p-0.5'>
                  {(
                    [
                      ['local', 'keepLocal'],
                      ['online', 'useOnline'],
                      ['custom', 'manualEdit']
                    ] as const
                  ).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type='button'
                      disabled={disabled}
                      aria-pressed={resolved?.choice === mode}
                      onClick={() => choose(c, mode)}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                        resolved?.choice === mode
                          ? 'bg-background text-primary shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
                {resolved?.choice === 'custom' && (
                  <Textarea
                    aria-label={t('mergeResult')}
                    disabled={disabled}
                    rows={3}
                    value={resolved.custom}
                    onChange={(event) => {
                      const val = event.target.value;
                      onMutateUI((next) => {
                        if (next.resolutions[pathKey]) {
                          next.resolutions[pathKey]!.custom = val;
                        }
                      });
                    }}
                  />
                )}
              </article>
            );
          })}

          {mergeError && (
            <p role='alert' className='text-sm text-destructive'>
              {[t(mergeError), mergeErrorPath].filter(Boolean).join(' · ')}
            </p>
          )}
          <div className='flex flex-wrap items-center justify-between gap-3 pt-1'>
            <span className='text-xs text-muted-foreground'>{t('mergeHint')}</span>
            <Button type='button' disabled={disabled || unresolved > 0} onClick={applyMerge}>
              {t('applyMerge')}
            </Button>
          </div>
        </section>
      )}

      <section className='min-w-0 space-y-4 rounded-lg border p-5'>
        {!!resourceRenames.length && (
          <div className='rounded-md border border-primary/25 bg-primary/5 p-3.5 text-sm'>
            <div className='flex items-center gap-2 font-medium'>
              <Icons.info aria-hidden='true' className='size-4 shrink-0 text-primary' />
              <span>{t('resourceIdentifierChanges')}</span>
            </div>
            <p className='mt-1 text-xs text-muted-foreground'>
              {t('resourceIdentifierChangesHint')}
            </p>
            <ul className='mt-2 max-h-44 space-y-1 overflow-auto text-xs'>
              {resourceRenames.map((change) => (
                <li key={change.kind + change.from} className='flex flex-wrap items-center gap-2'>
                  <span className='text-muted-foreground'>{t(change.kind)}</span>
                  <code className='break-all'>{change.from}</code>
                  <span>→</span>
                  <code className='break-all font-medium text-primary'>{change.to}</code>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!!groupRenames.length && (
          <div className='rounded-md border border-primary/25 bg-primary/5 p-3.5 text-sm'>
            <div className='flex items-center gap-2 font-medium'>
              <Icons.info aria-hidden='true' className='size-4 shrink-0 text-primary' />
              <span>{t('groupIdentifierChanges')}</span>
            </div>
            <p className='mt-1 text-xs text-muted-foreground'>
              {t('groupIdentifierChangesHint')}
            </p>
            <ul className='mt-2 max-h-44 space-y-1 overflow-auto text-xs'>
              {groupRenames.map(([from, to]) => (
                <li key={from} className='flex flex-wrap items-center gap-2'>
                  <code className='break-all'>{from}</code>
                  <span>→</span>
                  <code className='break-all font-medium text-primary'>{to}</code>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className='flex flex-wrap items-center gap-3'>
          <div className='relative min-w-52 flex-1'>
            <Input
              aria-label={t('searchDiff')}
              placeholder={t('searchDiff')}
              value={ui.diffQuery}
              className='pe-8'
              onChange={(event) => {
                const value = event.target.value;
                onMutateUI((next) => {
                  next.diffQuery = value;
                });
                setPage(1);
              }}
            />
            {ui.diffQuery && (
              <button
                type='button'
                aria-label={textLabel('system.common.reset')}
                onClick={() => {
                  onMutateUI((next) => {
                    next.diffQuery = '';
                  });
                  setPage(1);
                }}
                className='absolute inset-y-0 end-0 grid w-8 place-items-center text-muted-foreground hover:text-foreground'
              >
                <Icons.close aria-hidden='true' className='size-3.5' />
              </button>
            )}
          </div>
          <div className='w-36 shrink-0'>
            <StyledSelect
              ariaLabel={t('field')}
              value={ui.diffKind}
              options={kindOptions}
              onChange={(value) => {
                onMutateUI((next) => {
                  next.diffKind = value;
                });
                setPage(1);
              }}
            />
          </div>
          <div role='group' className='inline-flex shrink-0 rounded-md bg-muted p-0.5'>
            <button
              type='button'
              aria-pressed={!ui.jsonDiff}
              onClick={() =>
                onMutateUI((next) => {
                  next.jsonDiff = false;
                })
              }
              className={`rounded px-3 py-1.5 text-sm font-medium transition ${
                !ui.jsonDiff
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('structuredDiff')}
            </button>
            <button
              type='button'
              aria-pressed={ui.jsonDiff}
              onClick={() =>
                onMutateUI((next) => {
                  next.jsonDiff = true;
                })
              }
              className={`rounded px-3 py-1.5 text-sm font-medium transition ${
                ui.jsonDiff
                  ? 'bg-background text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('jsonDiff')}
            </button>
          </div>
        </div>

        {ui.jsonDiff ? (
          <div className='space-y-3'>
            <p className='text-[13px] text-muted-foreground'>{t('jsonCompareHint')}</p>
            <CatalogJsonCompare
              local={document}
              online={online}
              changes={filtered}
              filterActive={!!ui.diffQuery || !!ui.diffKind}
            />
          </div>
        ) : (
          <div>
            <div className='hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px] gap-4 border-b py-3 text-sm font-medium text-muted-foreground md:grid'>
              <span>{t('field')}</span>
              <span>{t('localDraft')}</span>
              <span>{t('onlineLatest')}</span>
              <span>{t('actions')}</span>
            </div>
            {loading ? (
              <div data-testid='catalog-diff-skeleton' aria-busy='true' className='divide-y'>
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    aria-hidden='true'
                    className='grid grid-cols-1 gap-4 py-3.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px]'
                  >
                    <div className='space-y-2'>
                      <Skeleton className='h-5 w-16' />
                      <Skeleton className='h-4 w-44 max-w-full' />
                    </div>
                    <Skeleton className='h-14 w-full' />
                    <Skeleton className='h-14 w-full' />
                    <Skeleton className='h-4 w-16' />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {rows.map((c) => (
                  <div
                    key={JSON.stringify(c.path)}
                    data-testid='catalog-diff-row'
                    data-change-kind={c.kind}
                    className='grid grid-cols-1 gap-4 border-b py-3.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px]'
                  >
                    <div className='min-w-0 space-y-1'>
                      <Badge
                        variant='outline'
                        className={
                          c.kind === 'added'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : c.kind === 'deleted'
                              ? 'border-destructive/40 bg-destructive/10 text-destructive'
                              : 'border-primary/40 bg-primary/10 text-primary'
                        }
                      >
                        {t(c.kind)}
                      </Badge>
                      <code className='block break-words text-xs' title={c.path.join(' / ')}>
                        {catalogPathLabel(c.path, textLabel)}
                      </code>
                    </div>
                    <pre className='m-0 max-h-60 min-w-0 overflow-auto whitespace-pre-wrap break-words rounded bg-emerald-50 p-3 text-[13px] text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200'>
                      {displayValue(c.after)}
                    </pre>
                    <pre className='m-0 max-h-60 min-w-0 overflow-auto whitespace-pre-wrap break-words rounded bg-rose-50 p-3 text-[13px] text-rose-950 dark:bg-rose-950/40 dark:text-rose-200'>
                      {displayValue(c.before)}
                    </pre>
                    <div className='min-w-0'>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        className='h-auto p-0'
                        disabled={disabled || !!ui.buffer}
                        onClick={() => onRevertChange(c.path, c.before)}
                      >
                        {actionLabel(c)}
                      </Button>
                    </div>
                  </div>
                ))}
                {!filtered.length && (
                  <p className='py-10 text-center text-sm text-muted-foreground'>
                    {t(changes.length ? 'noMatchingDifferences' : 'noDifferences')}
                  </p>
                )}
                {filtered.length > 0 && (
                  <div className='mt-4'>
                    <ResultPagination
                      page={page}
                      size={pageSize}
                      total={filtered.length}
                      onPage={setPage}
                      onSize={(value) => {
                        setPageSize(value);
                        setPage(1);
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <section className='space-y-3 rounded-lg border p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h3 className='text-base font-semibold'>{t('validation')}</h3>
          <Badge
            variant='outline'
            className={
              errorCount > 0
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }
          >
            {t('errors')} {errorCount} · {t('warnings')} {warningCount}
          </Badge>
        </div>
        <p className='text-[13px] text-muted-foreground'>{t('validationHint')}</p>
        <div
          data-testid='catalog-validation-errors'
          role={errorCount > 0 ? 'alert' : undefined}
          className='divide-y'
        >
          {problems.slice(0, 30).map((problem, index) => (
            <div
              key={index}
              className='flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm'
            >
              <span
                className={
                  problem.warning
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-destructive'
                }
              >
                {t(problem.code)} ·{' '}
                <code className='break-all text-xs'>{problem.path.join(' / ')}</code>
              </span>
              <Button
                type='button'
                variant='link'
                size='sm'
                className='h-auto p-0'
                onClick={() => locate(problem)}
              >
                {t('locate')}
              </Button>
            </div>
          ))}
        </div>
        {!problems.length && (
          <p className='text-sm text-emerald-600 dark:text-emerald-400'>{t('valid')}</p>
        )}
        {problems.length > 30 && (
          <p className='text-xs text-muted-foreground'>
            {t('moreProblems')} {problems.length - 30}
          </p>
        )}
      </section>
    </div>
  );
}
