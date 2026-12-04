'use client';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { Icons } from '@/components/icons';
import type { CaptchaPoint, PointCaptcha } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import { cn } from '@/lib/utils';
import * as React from 'react';

interface PointCaptchaChallengeProps {
  captcha: PointCaptcha;
  autoOpen?: boolean;
  busy?: boolean;
  passed?: boolean;
  failed?: boolean;
  onChange: (points: CaptchaPoint[]) => void;
  onRefresh: () => void;
}

export function PointCaptchaChallenge({
  captcha,
  autoOpen = true,
  busy = false,
  passed = false,
  failed = false,
  onChange,
  onRefresh
}: PointCaptchaChallengeProps) {
  const { pick } = useLocale();
  const [open, setOpen] = React.useState(autoOpen);
  return (
    <Popover
      open={open && !passed}
      onOpenChange={(next) => {
        if (!busy && !passed) setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            className={cn(
              'h-10 w-full justify-start gap-3 px-3',
              failed && 'ring-2 ring-destructive ring-inset'
            )}
          />
        }
        disabled={busy || passed}
      >
        {passed ? (
          <Icons.circleCheck className='size-5 text-emerald-600' aria-hidden='true' />
        ) : (
          <span
            className='grid size-6 shrink-0 place-items-center rounded-full border border-primary/70'
            aria-hidden='true'
          >
            <span className='size-2.5 rounded-full bg-primary/80' />
          </span>
        )}
        {passed
          ? pick('Verification passed', '验证通过')
          : busy
            ? pick('Verifying…', '正在校验…')
            : open
              ? pick('Verification in progress…', '验证中…')
              : pick('Click to start verification', '点击开始验证')}
        {passed ? (
          <Icons.circleCheck className='ml-auto size-5 text-emerald-600' aria-hidden='true' />
        ) : (
          <Icons.lock className='ml-auto size-5 text-primary' aria-hidden='true' />
        )}
      </PopoverTrigger>
      <PopoverContent side='top' className='w-auto max-w-[calc(100vw-2rem)] p-0'>
        <PointCaptchaView
          key={captcha.captcha_id}
          captcha={captcha}
          busy={busy}
          failed={failed}
          onChange={onChange}
          onRefresh={onRefresh}
        />
      </PopoverContent>
      <span className='sr-only' role='status'>
        {failed ? pick('Incorrect order. Try again', '顺序错误，请重试') : ''}
      </span>
    </Popover>
  );
}

function PointCaptchaView({
  captcha,
  busy,
  failed,
  onChange,
  onRefresh
}: Omit<PointCaptchaChallengeProps, 'autoOpen' | 'passed'>) {
  const { pick } = useLocale();
  const [points, setPoints] = React.useState<CaptchaPoint[]>([]);
  function select(next: CaptchaPoint[]) {
    setPoints(next);
    onChange(next);
  }
  return (
    <div
      role='region'
      aria-label={pick('Point verification', '点选验证')}
      aria-busy={busy}
      className={cn('space-y-2 rounded-md border px-3 py-4', failed && 'border-destructive')}
    >
      <div className='flex items-center justify-between gap-2'>
        <PopoverTitle>{pick('Additional verification', '安全验证')}</PopoverTitle>
        <Button
          type='button'
          size='icon-sm'
          variant='ghost'
          aria-label={pick('Refresh', '刷新')}
          disabled={busy}
          onClick={() => {
            setPoints([]);
            onRefresh();
          }}
        >
          <Icons.refresh className='size-5' aria-hidden='true' />
        </Button>
      </div>
      <div className='relative max-w-full' style={{ width: captcha.width }}>
        <button
          type='button'
          aria-label={pick('Select captcha points', '选择验证码图中的目标点')}
          className='block w-full cursor-crosshair overflow-hidden rounded'
          disabled={busy}
          onClick={(event) => {
            if (points.length >= captcha.target_count) return;
            const rect = event.currentTarget.getBoundingClientRect();
            select([
              ...points,
              {
                x: Math.round(((event.clientX - rect.left) * captcha.width) / rect.width),
                y: Math.round(((event.clientY - rect.top) * captcha.height) / rect.height)
              }
            ]);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={captcha.captcha_image}
            alt={pick('Point selection captcha', '点选验证码')}
            width={captcha.width}
            height={captcha.height}
            className='h-auto w-full'
          />
        </button>
        {points.map((point, index) => (
          <button
            type='button'
            data-click-point={index + 1}
            key={`${point.x}:${point.y}`}
            className='absolute flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-primary-foreground bg-primary text-xs text-primary-foreground'
            style={{
              left: `${(point.x / captcha.width) * 100}%`,
              top: `${(point.y / captcha.height) * 100}%`
            }}
            aria-label={pick(`Remove marked point ${index + 1}`, `移除标记点 ${index + 1}`)}
            disabled={busy}
            onClick={() => select(points.filter((_, pointIndex) => pointIndex !== index))}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <div className='flex min-h-10 items-center justify-center rounded-sm border px-2 text-center'>
        {pick('Please click in order', '请依次点击')}【{captcha.hint_text}】
      </div>
    </div>
  );
}
