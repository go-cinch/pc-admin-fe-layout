'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/features/i18n/locale-context';
import { request } from '@/features/auth/api';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';

interface Zone {
  value: string;
  name: Record<string, string>;
  region: string;
  sort?: number;
  enabled: boolean;
}

const REGIONS = ['All', 'Asia', 'Europe', 'Americas', 'Oceania', 'Africa', 'Other'] as const;

const REGION_LABELS: Record<(typeof REGIONS)[number], [string, string]> = {
  All: ['All', '全部'],
  Asia: ['Asia', '亚洲'],
  Europe: ['Europe', '欧洲'],
  Americas: ['Americas', '美洲'],
  Oceania: ['Oceania', '大洋洲'],
  Africa: ['Africa', '非洲'],
  Other: ['Other', '其他']
};

function formatTimezoneOffset(zone: string, at: Date): string {
  try {
    const offset = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'longOffset'
    })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value;
    return !offset || offset === 'GMT' ? 'UTC+00:00' : offset.replace('GMT', 'UTC');
  } catch {
    return '';
  }
}

function formatTimezoneTime(zone: string, at: Date): string {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
        .formatToParts(at)
        .map((part) => [part.type, part.value])
    );
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  } catch {
    return '';
  }
}

function zoneDisplayName(item: Pick<Zone, 'value' | 'name'>, locale: string): string {
  return item.name?.[locale] || item.name?.['en-US'] || item.value;
}

let cachedZonesPromise: Promise<Zone[]> | undefined;
let cachedZonesList: Zone[] = [];

async function fetchTimezoneOptions(force = false): Promise<Zone[]> {
  if (force) cachedZonesPromise = undefined;
  cachedZonesPromise ??= request<{ items: Zone[] }>('/pub/timezones', {}, false)
    .then((data) => {
      const items = (data.items ?? [])
        .filter((z) => z.enabled !== false)
        .toSorted((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      cachedZonesList = items;
      return items;
    })
    .catch((err) => {
      cachedZonesPromise = undefined;
      throw err;
    });
  return cachedZonesPromise;
}

export function TimezonePicker({
  compact = false,
  settingsEntry = false
}: {
  compact?: boolean;
  settingsEntry?: boolean;
}) {
  const { locale, timezone, setTimezone, pick } = useLocale();
  const id = useId();

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(timezone);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState<(typeof REGIONS)[number]>('All');
  const [zones, setZones] = useState<Zone[]>(() => cachedZonesList);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());
  const requestVersion = useRef(0);

  const ensureCurrentIncluded = useCallback((items: Zone[], currentZone: string) => {
    if (!currentZone || items.some((item) => item.value === currentZone)) return items;
    return [
      ...items,
      {
        value: currentZone,
        name: { 'en-US': currentZone, 'zh-CN': currentZone },
        region: 'Other',
        sort: 9999,
        enabled: true
      }
    ];
  }, []);

  useEffect(() => {
    if (!settingsEntry || zones.length > 0) return;
    let active = true;
    void fetchTimezoneOptions()
      .then((items) => {
        if (active) setZones(ensureCurrentIncluded(items, timezone));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settingsEntry, zones.length, ensureCurrentIncluded, timezone]);

  const loadZones = useCallback(
    async (force = false) => {
      const version = ++requestVersion.current;
      setLoading(true);
      setError('');
      try {
        const items = await fetchTimezoneOptions(force);
        if (version === requestVersion.current) {
          setZones(ensureCurrentIncluded(items, timezone));
        }
      } catch (err) {
        if (version === requestVersion.current) {
          setError(err instanceof Error ? err.message : pick('Failed to load timezones', '加载时区列表失败'));
        }
      } finally {
        if (version === requestVersion.current) {
          setLoading(false);
        }
      }
    },
    [ensureCurrentIncluded, timezone, pick]
  );

  useEffect(() => {
    if (!open) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Initialize dialog state and clock when opened.
    setSelected(timezone);
    setSearch('');
    setRegion('All');
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    void loadZones(false);
    const ref = requestVersion;
    return () => {
      ref.current++;
      window.clearInterval(timer);
    };
  }, [open, timezone, loadZones]);

  const currentItem = useMemo<Pick<Zone, 'value' | 'name'>>(
    () =>
      zones.find((item) => item.value === timezone) ?? {
        value: timezone,
        name: { 'en-US': timezone, 'zh-CN': timezone }
      },
    [zones, timezone]
  );

  const selectedItem = useMemo(
    () => zones.find((item) => item.value === selected),
    [zones, selected]
  );

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return zones.filter((z) => {
      const itemRegion = z.region || 'Other';
      if (region !== 'All' && itemRegion !== region) return false;
      if (!keyword) return true;
      return [
        z.value,
        itemRegion,
        ...Object.values(z.name || {}),
        formatTimezoneOffset(z.value, now)
      ]
        .join(' ')
        .toLowerCase()
        .includes(keyword);
    });
  }, [zones, search, region, now]);

  const currentName = zoneDisplayName(currentItem, locale);
  const currentOffset = formatTimezoneOffset(currentItem.value, now);

  return (
    <>
      {settingsEntry ? (
        <button
          type='button'
          data-testid='settings-timezone'
          aria-label={`${pick('Timezone', '时区')}: ${currentName} ${currentOffset}`}
          onClick={() => setOpen(true)}
          className='flex w-full items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:bg-accent'
        >
          <span>{pick('Timezone', '时区')}</span>
          <span className='flex min-w-0 items-center gap-2'>
            <span className='min-w-0 text-right'>
              <span className='block truncate font-medium'>{currentName}</span>
              <span className='block text-xs tabular-nums text-muted-foreground'>
                {currentOffset}
              </span>
            </span>
            <Icons.chevronRight aria-hidden='true' className='size-4 shrink-0 text-muted-foreground' />
          </span>
        </button>
      ) : (
        <Button
          type='button'
          size={compact ? 'icon' : 'sm'}
          variant={compact ? 'ghost' : 'outline'}
          aria-label={pick('Set Timezone', '设置时区')}
          title={`${pick('Set Timezone', '设置时区')} · ${currentName} (${currentOffset})`}
          data-timezone={timezone}
          onClick={() => setOpen(true)}
        >
          {compact ? (
            <Icons.globe aria-hidden='true' />
          ) : (
            <span className='inline-flex items-center gap-1.5'>
              <span className='truncate'>{currentName}</span>
              <span className='text-xs tabular-nums text-muted-foreground'>{currentOffset}</span>
            </span>
          )}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='sm:max-w-[620px] gap-0 p-0 overflow-hidden'>
          <DialogHeader className='px-6 pt-5 pb-3'>
            <DialogTitle>{pick('Set Timezone', '设置时区')}</DialogTitle>
          </DialogHeader>

          <div className='px-6 pb-5'>
            <div className='relative'>
              <Icons.search
                aria-hidden='true'
                className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
              />
              <Input
                aria-label={pick('Search city, timezone, or UTC offset', '搜索城市、时区或 UTC 偏移')}
                placeholder={pick(
                  'Search city, timezone, or UTC offset',
                  '搜索城市、时区或 UTC 偏移'
                )}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className='h-10 pl-9'
              />
            </div>

            <div
              className='my-3 flex flex-wrap gap-1'
              role='group'
              aria-label={pick('Filter by region', '按地区筛选')}
            >
              {REGIONS.map((item) => {
                const active = region === item;
                const [en, zh] = REGION_LABELS[item];
                return (
                  <button
                    key={item}
                    type='button'
                    aria-pressed={active}
                    onClick={() => setRegion(item)}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-sm transition-colors',
                      active
                        ? 'bg-primary/10 font-medium text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                    )}
                  >
                    {pick(en, zh)}
                  </button>
                );
              })}
            </div>

            <div className='mb-2 flex items-center justify-between gap-2 px-3 text-xs text-muted-foreground'>
              <span>
                {pick('Common timezones', '常用时区')}
                {!loading && !error ? ` · ${filtered.length}` : ''}
              </span>
              <span>{pick('Current UTC offset', '当前 UTC 偏移')}</span>
            </div>

            <div className='h-[324px] overflow-y-auto pr-1' aria-busy={loading}>
              {loading && zones.length === 0 ? (
                <div
                  className='space-y-1.5'
                  role='status'
                  aria-label={pick('Loading', '加载中')}
                >
                  {Array.from({ length: 5 }, (_, index) => (
                    <div
                      key={index}
                      className='flex min-h-16 items-center gap-3 rounded-lg bg-muted/50 px-3 py-2'
                    >
                      <Skeleton className='size-4 shrink-0 rounded-full' />
                      <div className='grid flex-1 gap-1.5'>
                        <Skeleton className='h-4 w-32' />
                        <Skeleton className='h-3 w-44' />
                      </div>
                      <Skeleton className='h-4 w-20' />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div
                  role='alert'
                  className='flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground'
                >
                  <p className='text-destructive'>{error}</p>
                  <Button variant='outline' size='sm' onClick={() => void loadZones(true)}>
                    {pick('Retry', '重试')}
                  </Button>
                </div>
              ) : filtered.length === 0 ? (
                <div
                  role='status'
                  className='flex h-full items-center justify-center text-sm text-muted-foreground'
                >
                  {pick('No matching timezones', '没有匹配的时区')}
                </div>
              ) : (
                <RadioGroup
                  aria-label={pick('Common timezones', '常用时区')}
                  className='gap-1'
                  value={selected}
                  onValueChange={(value) => setSelected(String(value))}
                >
                  {filtered.map((z) => {
                    const isSelected = selected === z.value;
                    const itemName = zoneDisplayName(z, locale);
                    const itemOffset = formatTimezoneOffset(z.value, now);
                    const radioId = `${id}-${z.value}`;
                    return (
                      <label
                        key={z.value}
                        htmlFor={radioId}
                        aria-label={`${itemName} ${z.value} ${itemOffset}`}
                        className={cn(
                          'flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 transition-colors',
                          isSelected
                            ? 'border-primary/35 bg-primary/5'
                            : 'border-transparent hover:bg-accent/70'
                        )}
                      >
                        <RadioGroupItem id={radioId} value={z.value} className='shrink-0' />
                        <span className='min-w-0 flex-1'>
                          <span className='block truncate text-sm font-medium'>{itemName}</span>
                          <span className='block break-all text-xs text-muted-foreground'>
                            {z.value}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'shrink-0 text-xs tabular-nums sm:text-sm',
                            isSelected ? 'font-medium text-primary' : 'text-muted-foreground'
                          )}
                        >
                          {itemOffset}
                        </span>
                      </label>
                    );
                  })}
                </RadioGroup>
              )}
            </div>

            {selectedItem && !loading && !error && (
              <div
                className='mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-3.5 py-3'
                aria-live='polite'
              >
                <div>
                  <div className='text-xs text-muted-foreground'>
                    {pick('Selected timezone', '已选时区')}
                  </div>
                  <div className='mt-0.5 text-sm font-medium'>
                    {zoneDisplayName(selectedItem, locale)} ·{' '}
                    <span className='tabular-nums'>{formatTimezoneOffset(selected, now)}</span>
                  </div>
                </div>
                <span className='text-sm font-medium tabular-nums' aria-live='off'>
                  {formatTimezoneTime(selected, now)}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className='mx-0 mb-0 flex-row items-center justify-between border-t px-6 py-4 sm:justify-between'>
            <span className='text-xs text-muted-foreground'>
              {pick('Offsets adjust for daylight saving time', '偏移量会随夏令时自动调整')}
            </span>
            <div className='flex items-center gap-2'>
              <Button variant='outline' size='sm' onClick={() => setOpen(false)}>
                {pick('Cancel', '取消')}
              </Button>
              <Button
                size='sm'
                disabled={loading || !!error || !selected || selected === timezone}
                onClick={() => {
                  setTimezone(selected);
                  setOpen(false);
                }}
              >
                {pick('Save', '保存')}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
