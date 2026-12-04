'use client';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
export type Density = 'compact' | 'default' | 'loose';
const toolButtonClass = 'h-6 w-8 [&_svg]:size-3.5';

export function TableRowsIcon({ matrix = false }: { matrix?: boolean }) {
  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      strokeLinejoin='round'
    >
      <rect x='3' y='3' width='18' height='18' rx='2' />
      <path d='M3 9h18M3 15h18' />
      {matrix && <path d='M15 3v18' />}
    </svg>
  );
}

export function ResultRefresh({ loading, refresh }: { loading: boolean; refresh: () => void }) {
  const { pick } = useLocale();
  const label = pick('Refresh', '刷新');
  return (
    <Button
      aria-label={label}
      title={label}
      className={toolButtonClass}
      size='icon-sm'
      variant='outline'
      onClick={refresh}
      focusableWhenDisabled
      aria-busy={loading}
      disabled={loading}
    >
      <Icons.refresh className={loading ? 'motion-safe:animate-spin' : ''} />
    </Button>
  );
}

export function ResultFullscreen({
  fullscreen,
  toggleFullscreen
}: {
  fullscreen: boolean;
  toggleFullscreen: () => void;
}) {
  const { pick } = useLocale();
  const label = pick('Fullscreen', '全屏');
  return (
    <Button
      aria-label={label}
      aria-pressed={fullscreen}
      title={fullscreen ? pick('Exit fullscreen', '退出全屏') : label}
      className={toolButtonClass}
      size='icon-sm'
      variant='outline'
      onClick={toggleFullscreen}
    >
      {fullscreen ? <Icons.minimize /> : <Icons.maximize />}
    </Button>
  );
}

export default function ResultToolbar({
  loading,
  canRefresh = true,
  refresh,
  density,
  setDensity,
  fullscreen,
  toggleFullscreen,
  bordered,
  setBordered,
  striped,
  setStriped,
  sticky,
  setSticky,
  children
}: {
  loading: boolean;
  canRefresh?: boolean;
  refresh: () => void;
  density: Density;
  setDensity: (v: Density) => void;
  fullscreen: boolean;
  toggleFullscreen: () => void;
  bordered: boolean;
  setBordered: (v: boolean) => void;
  striped: boolean;
  setStriped: (v: boolean) => void;
  sticky: boolean;
  setSticky: (v: boolean) => void;
  children: ReactNode;
}) {
  const { pick } = useLocale();
  return (
    <>
      {canRefresh && <ResultRefresh loading={loading} refresh={refresh} />}
      <Popover>
        <PopoverTrigger
          render={
            <Button
              aria-label={pick('Density', '表格密度')}
              title={pick('Density', '表格密度')}
              className={toolButtonClass}
              size='icon-sm'
              variant='outline'
            />
          }
        >
          <TableRowsIcon />
        </PopoverTrigger>
        <PopoverContent align='end' className='w-28 gap-0 p-2'>
          {(['compact', 'default', 'loose'] as Density[]).map((item) => (
            <Button
              key={item}
              variant={density === item ? 'secondary' : 'ghost'}
              size='xs'
              aria-pressed={density === item}
              onClick={() => setDensity(item)}
            >
              {item === 'compact'
                ? pick('Compact', '紧凑')
                : item === 'loose'
                  ? pick('Loose', '宽松')
                  : pick('Default', '默认')}
            </Button>
          ))}
        </PopoverContent>
      </Popover>
      <ResultFullscreen fullscreen={fullscreen} toggleFullscreen={toggleFullscreen} />
      <Popover>
        <PopoverTrigger
          render={
            <Button
              aria-label={pick('Columns', '列设置')}
              title={pick('Columns', '列设置')}
              className={toolButtonClass}
              size='icon-sm'
              variant='outline'
            />
          }
        >
          <Icons.columns />
        </PopoverTrigger>
        <PopoverContent align='end' className='w-52'>
          <div className='border-b pb-1.5 font-medium'>{pick('Visible columns', '显示列')}</div>
          {children}
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              aria-label={pick('Table style', '表格样式')}
              title={pick('Table style', '表格样式')}
              className={toolButtonClass}
              size='icon-sm'
              variant='outline'
            />
          }
        >
          <Icons.tableSettings />
        </PopoverTrigger>
        <PopoverContent align='end' className='w-44 gap-2 p-2'>
          <div className='font-medium'>{pick('Table style', '表格样式')}</div>
          <div className='flex items-center justify-between gap-3'>
            {pick('Bordered', '边框')}
            <Switch
              aria-label={pick('Bordered', '边框')}
              checked={bordered}
              onCheckedChange={setBordered}
            />
          </div>
          <div className='flex items-center justify-between gap-3'>
            {pick('Striped', '斑马纹')}
            <Switch
              aria-label={pick('Striped', '斑马纹')}
              checked={striped}
              onCheckedChange={setStriped}
            />
          </div>
          <div className='flex items-center justify-between gap-3'>
            {pick('Sticky', '固定表头')}
            <Switch
              aria-label={pick('Sticky', '固定表头')}
              checked={sticky}
              onCheckedChange={setSticky}
            />
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
