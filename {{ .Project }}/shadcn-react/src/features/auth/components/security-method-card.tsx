'use client';

import { Icons, type Icon } from '@/components/icons';
import { cn } from '@/lib/utils';

export function SecurityMethodCard({
  icon: IconComponent,
  title,
  description,
  disabled,
  onClick,
  testId,
  className
}: {
  icon: Icon;
  title: string;
  description: string;
  disabled?: boolean;
  onClick?: () => void;
  testId?: string;
  className?: string;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      disabled={onClick ? disabled : undefined}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border border-primary/15 bg-primary/[0.04] px-3.5 py-3 text-start text-foreground transition-colors',
        onClick &&
          'cursor-pointer hover:border-primary/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
        className
      )}
    >
      <span
        aria-hidden='true'
        className='grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary'
      >
        <IconComponent className='size-[18px]' aria-hidden='true' />
      </span>
      <span className='min-w-0 flex-1 wrap-anywhere'>
        <strong className='block text-sm leading-[22px] font-semibold'>{title}</strong>
        <small className='mt-0.5 block text-[13px] leading-5 text-muted-foreground'>
          {description}
        </small>
      </span>
      {onClick && (
        <Icons.chevronRight
          className='size-4 shrink-0 text-primary rtl:rotate-180'
          aria-hidden='true'
        />
      )}
    </Tag>
  );
}
