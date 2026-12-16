'use client';

import { GoCinchLogo } from '@/components/go-cinch-logo';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
import { cn } from '@/lib/utils';

export function GlobalLoading({
  message,
  className
}: {
  message?: string;
  className?: string;
}) {
  const { pick } = useLocale();
  const label = message ?? pick('Loading session…', '正在加载会话…');
  return (
    <div
      role='status'
      aria-live='polite'
      aria-busy='true'
      data-testid='global-loading'
      className={cn(
        'fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/95 text-foreground backdrop-blur-xs',
        className
      )}
    >
      <div className='relative flex size-14 items-center justify-center rounded-2xl border bg-card shadow-xs'>
        <GoCinchLogo size={32} />
      </div>
      <div className='flex items-center gap-2 text-sm text-muted-foreground'>
        <Icons.spinner aria-hidden='true' className='size-4 text-primary motion-safe:animate-spin' />
        <span>{label}</span>
      </div>
    </div>
  );
}
