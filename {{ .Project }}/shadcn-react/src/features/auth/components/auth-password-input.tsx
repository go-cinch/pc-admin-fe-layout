'use client';

import { useState, type ComponentProps } from 'react';
import { Icons } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/features/i18n/locale-context';
import { cn } from '@/lib/utils';

export function AuthPasswordInput({
  className,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type'>) {
  const { pick } = useLocale();
  const [visible, setVisible] = useState(false);
  return (
    <div className='relative'>
      <Input
        {...props}
        className={cn('h-11 pr-11', className)}
        disabled={disabled}
        type={visible ? 'text' : 'password'}
      />
      <button
        type='button'
        className='absolute inset-y-0 right-1 grid w-9 place-items-center rounded-md text-muted-foreground disabled:opacity-50'
        aria-label={visible ? pick('Hide password', '隐藏密码') : pick('Show password', '显示密码')}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <Icons.eye className='size-4' /> : <Icons.eyeOff className='size-4' />}
      </button>
    </div>
  );
}

export function PasswordStrength({ password }: { password: string }) {
  const { pick } = useLocale();
  if (!password) return null;
  const strength =
    Number(password.length >= 8) +
    [/[a-z]/, /[A-Z]/, /\d/, /[^\da-z]/i].filter((rule) => rule.test(password)).length;
  const indicator =
    strength > 3 ? 'bg-emerald-500' : strength === 3 ? 'bg-amber-500' : 'bg-destructive';
  return (
    <div
      className='grid grid-cols-5 gap-1'
      role='meter'
      aria-label={pick('Password strength', '密码强度')}
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={strength}
      data-testid='password-strength'
    >
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-1.5 rounded-sm transition-colors',
            index < strength ? indicator : 'bg-muted'
          )}
          aria-hidden='true'
        />
      ))}
    </div>
  );
}
