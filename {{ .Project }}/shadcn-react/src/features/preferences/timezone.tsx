'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/features/i18n/locale-context';
import { request } from '@/features/auth/api';
import { Icons } from '@/components/icons';

interface Zone {
  value: string;
  name: Record<string, string>;
  region: string;
  enabled: boolean;
}
export function TimezonePicker({ compact = false }: { compact?: boolean }) {
  const { locale, timezone, setTimezone, pick } = useLocale();
  const [selected, setSelected] = useState(timezone);
  const [open, setOpen] = useState(false),
    [zones, setZones] = useState<Zone[]>([]),
    [search, setSearch] = useState('');
  const [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    request<{ items: Zone[] }>('/pub/timezones', {}, false)
      .then((data) => {
        if (active) setZones(data.items.filter((z) => z.enabled !== false));
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [open, attempt]);
  const filtered = zones.filter((z) =>
    (z.value + ' ' + z.region + ' ' + (z.name?.[locale] ?? ''))
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );
  return (
    <>
      <Button
        type='button'
        size={compact ? 'icon' : 'sm'}
        variant={compact ? 'ghost' : 'outline'}
        aria-label={pick('Set Timezone', '设置时区')}
        title={timezone}
        onClick={() => {
          setError('');
          setOpen(true);
          setSearch('');
          setSelected(timezone);
        }}
      >
        {compact ? <Icons.globe aria-hidden='true' /> : timezone}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>{pick('Set Timezone', '设置时区')}</DialogTitle>
          <Input
            aria-label={pick('Search city or timezone', '搜索城市或时区')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {error && (
            <>
              <p role='alert' className='text-destructive'>
                {error}
              </p>
              <Button onClick={() => setAttempt((v) => v + 1)}>{pick('Retry', '重试')}</Button>
            </>
          )}
          <fieldset
            aria-label={pick('Timezones', '时区列表')}
            className='grid max-h-80 gap-1 overflow-auto'
          >
            {filtered.map((z) => (
              <label
                aria-label={(z.name?.[locale] ?? z.value) + ' ' + z.value}
                htmlFor={'zone-' + z.value}
                key={z.value}
                className='flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-muted'
              >
                <input
                  id={'zone-' + z.value}
                  type='radio'
                  name='timezone'
                  value={z.value}
                  checked={selected === z.value}
                  onChange={() => setSelected(z.value)}
                />
                <span className='grid'>
                  <span>{z.name?.[locale] ?? z.value}</span>
                  <span className='text-xs text-muted-foreground'>{z.value}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className='flex justify-end gap-2'>
            <Button variant='outline' onClick={() => setOpen(false)}>
              {pick('Cancel', '取消')}
            </Button>
            <Button
              disabled={!selected || selected === timezone}
              onClick={() => {
                setTimezone(selected);
                setOpen(false);
              }}
            >
              {pick('Save', '保存')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
