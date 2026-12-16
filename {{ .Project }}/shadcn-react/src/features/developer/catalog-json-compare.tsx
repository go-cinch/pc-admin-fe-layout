'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminText } from '@/features/system/components/admin-ui';
import { compareJson, type JsonComparisonBlock } from './catalog-json-comparison';
import type { Catalog, Change } from './catalog-model';
import { catalogPathLabel } from './catalog-path-label';

const ROW_HEIGHT = 22;
const OVERSCAN = 30;

const tokenClasses: Record<string, string> = {
  key: 'text-purple-700 dark:text-purple-300',
  string: 'text-emerald-700 dark:text-emerald-300',
  number: 'text-cyan-700 dark:text-sky-300',
  literal: 'text-orange-700 dark:text-amber-300',
  plain: ''
};

const matchesBlock = (block: JsonComparisonBlock, change: Change) =>
  block.paths.some((path) => change.path.every((part, index) => path[index] === part));

export default function CatalogJsonCompare({
  local,
  online,
  changes,
  filterActive
}: {
  local: Catalog;
  online: Catalog;
  changes: Change[];
  filterActive: boolean;
}) {
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [comparison, setComparison] = useState<ReturnType<typeof compareJson>>();
  const [computing, setComputing] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);

  useEffect(() => {
    let cancelled = false;
    setComputing(true);
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const result = compareJson(local, online);
      if (cancelled) return;
      setComparison(result);
      setComputing(false);
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [local, online]);

  const navigation = useMemo(
    () =>
      !comparison
        ? []
        : filterActive
          ? comparison.blocks.filter((block) =>
              changes.some((change) => matchesBlock(block, change))
            )
          : comparison.blocks,
    [comparison, changes, filterActive]
  );

  const position = navigation.findIndex((block) => block.id === active);
  const activePath = useMemo(() => {
    const block = navigation[position];
    if (!block) return [];
    const change = changes.find((c) => matchesBlock(block, c));
    return change?.path ?? block.paths[0] ?? [];
  }, [navigation, position, changes]);

  useEffect(() => {
    if (!navigation.some((block) => block.id === active)) {
      setActive(navigation[0]?.id ?? null);
    }
  }, [navigation, active]);

  useEffect(() => {
    if (active === null || !viewportRef.current || !comparison) return;
    const block = comparison.blocks.find((item) => item.id === active);
    if (!block) return;
    const targetTop = Math.max(0, block.start * ROW_HEIGHT - viewportRef.current.clientHeight / 4);
    viewportRef.current.scrollTo({ top: targetTop, behavior: 'auto' });
    setScrollTop(targetTop);
  }, [active, comparison]);

  function navigate(direction: -1 | 1) {
    const target = navigation[position + direction];
    if (target) setActive(target.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'F7') return;
    event.preventDefault();
    navigate(event.shiftKey ? -1 : 1);
  }

  async function copyJson(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('jsonCopied'));
    } catch {
      toast.error(t('copyJsonFailed'));
    }
  }

  const totalRows = comparison?.rows.length ?? 0;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(totalRows, startIndex + visibleCount);
  const visibleRows = comparison ? comparison.rows.slice(startIndex, endIndex) : [];
  const topSpacer = startIndex * ROW_HEIGHT;
  const bottomSpacer = Math.max(0, (totalRows - endIndex) * ROW_HEIGHT);

  return (
    <section
      className='flex h-[clamp(420px,68dvh,760px)] min-w-0 flex-col overflow-hidden rounded-lg border bg-card'
      data-testid='catalog-json-comparison'
      aria-label={t('jsonDiff')}
      aria-busy={computing}
    >
      <div className='flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5'>
        <div className='flex shrink-0 items-center gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            title={t('previousChange')}
            aria-label={t('previousChange')}
            disabled={computing || position <= 0}
            onClick={() => navigate(-1)}
          >
            <Icons.arrowUp className='size-4' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            title={t('nextChange')}
            aria-label={t('nextChange')}
            disabled={computing || position < 0 || position >= navigation.length - 1}
            onClick={() => navigate(1)}
          >
            <Icons.arrowDown className='size-4' />
          </Button>
          <span
            className='mx-2 whitespace-nowrap text-xs tabular-nums text-muted-foreground'
            role='status'
            aria-live='polite'
          >
            {t('changePosition')} {computing ? '—' : `${position + 1} / ${navigation.length}`}
          </span>
        </div>
        {!computing &&
          (position >= 0 ? (
            <code
              className='min-w-0 truncate text-xs text-muted-foreground'
              title={activePath.join(' / ') || '$'}
            >
              {catalogPathLabel(activePath, textLabel)}
            </code>
          ) : (
            <span className='text-xs text-muted-foreground'>
              {t(comparison?.blocks.length ? 'noMatchingDifferences' : 'noDifferences')}
            </span>
          ))}
      </div>

      <div
        ref={viewportRef}
        className='relative min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary'
        tabIndex={0}
        aria-label={t('jsonDiff')}
        onKeyDown={handleKeyDown}
        onScroll={(event) => {
          const el = event.currentTarget;
          setScrollTop(el.scrollTop);
          setViewportHeight(el.clientHeight || 640);
        }}
      >
        <div className='sticky top-0 z-10 grid min-h-12 grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] border-b bg-card'>
          <header className='flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2'>
            <strong className='text-sm font-semibold'>{t('localDraft')}</strong>
            <div className='inline-flex items-center gap-2'>
              <span className='text-xs text-muted-foreground'>{t('fullJson')}</span>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                disabled={computing || !comparison}
                title={t('copyJson')}
                aria-label={t('copyLocalJson')}
                onClick={() => {
                  if (comparison) void copyJson(comparison.localText);
                }}
              >
                <Icons.copy className='size-4' />
              </Button>
            </div>
          </header>
          <div
            className='grid select-none grid-cols-2 items-center border-x bg-muted/45 text-center text-[11px] text-muted-foreground'
            aria-label={t('lineNumbers')}
          >
            <span>{t('localLine')}</span>
            <span>{t('onlineLine')}</span>
          </div>
          <header className='flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2'>
            <strong className='text-sm font-semibold'>{t('onlineLatest')}</strong>
            <div className='inline-flex items-center gap-2'>
              <span className='text-xs text-muted-foreground'>{t('fullJson')}</span>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                disabled={computing || !comparison}
                title={t('copyJson')}
                aria-label={t('copyOnlineJson')}
                onClick={() => {
                  if (comparison) void copyJson(comparison.onlineText);
                }}
              >
                <Icons.copy className='size-4' />
              </Button>
            </div>
          </header>
        </div>

        {computing || !comparison ? (
          <div data-testid='catalog-json-skeleton' aria-hidden='true' className='space-y-2 p-3'>
            {Array.from({ length: 12 }, (_, index) => (
              <div
                key={index}
                className='grid grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] items-center gap-2'
              >
                <Skeleton className='h-4 w-4/5' />
                <Skeleton className='mx-auto h-4 w-16' />
                <Skeleton className='h-4 w-4/5' />
              </div>
            ))}
          </div>
        ) : (
          <div>
            {topSpacer > 0 && <div style={{ height: topSpacer }} aria-hidden='true' />}
            {visibleRows.map((row, offset) => {
              const index = startIndex + offset;
              const isCurrent = row.block !== null && row.block === active;
              const isStart = row.block !== null && comparison.blocks[row.block]?.start === index;
              const isEnd = row.block !== null && comparison.blocks[row.block]?.end === index;
              return (
                <div
                  key={index}
                  data-block-start={isStart ? row.block : undefined}
                  data-diff-block={row.block ?? undefined}
                  className={`grid min-h-[22px] grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] font-mono text-[13px] leading-[22px] ${
                    isStart ? 'border-t border-primary/25' : ''
                  } ${isEnd ? 'border-b border-primary/25' : ''}`}
                >
                  <pre
                    data-local-line={row.local?.number}
                    className={`m-0 min-h-[22px] min-w-0 whitespace-pre-wrap break-words px-3 ${
                      row.block !== null && row.local
                        ? 'bg-emerald-50 dark:bg-emerald-950/50'
                        : !row.local
                          ? 'bg-muted/35'
                          : ''
                    } ${isCurrent ? 'shadow-[inset_2px_0_0_var(--primary)]' : ''}`}
                  >
                    {row.local?.tokens.map((token, ti) => (
                      <span key={ti} className={tokenClasses[token.kind] ?? ''}>
                        {token.text}
                      </span>
                    ))}
                  </pre>
                  <div
                    aria-hidden='true'
                    className={`grid select-none grid-cols-2 border-x text-end text-xs tabular-nums ${
                      isCurrent
                        ? 'bg-primary/10 text-primary'
                        : 'bg-muted/45 text-muted-foreground'
                    }`}
                  >
                    <span className='pe-2'>{row.local?.number}</span>
                    <span className='border-s border-border/60 pe-2'>{row.online?.number}</span>
                  </div>
                  <pre
                    data-online-line={row.online?.number}
                    className={`m-0 min-h-[22px] min-w-0 whitespace-pre-wrap break-words px-3 ${
                      row.block !== null && row.online
                        ? 'bg-rose-50 dark:bg-rose-950/40'
                        : !row.online
                          ? 'bg-muted/35'
                          : ''
                    } ${isCurrent ? 'shadow-[inset_-2px_0_0_var(--primary)]' : ''}`}
                  >
                    {row.online?.tokens.map((token, ti) => (
                      <span key={ti} className={tokenClasses[token.kind] ?? ''}>
                        {token.text}
                      </span>
                    ))}
                  </pre>
                </div>
              );
            })}
            {bottomSpacer > 0 && <div style={{ height: bottomSpacer }} aria-hidden='true' />}
          </div>
        )}
      </div>
    </section>
  );
}
