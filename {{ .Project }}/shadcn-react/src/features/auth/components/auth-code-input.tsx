'use client';

import type { ComponentProps } from 'react';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { cn } from '@/lib/utils';

export function AuthCodeInput({
  compact,
  verified,
  ...props
}: Omit<ComponentProps<typeof InputOTP>, 'maxLength' | 'children' | 'render'> & {
  compact?: boolean;
  verified?: boolean;
}) {
  const invalid = props['aria-invalid'] === true;
  return (
    <InputOTP
      autoComplete='one-time-code'
      inputMode='numeric'
      pattern='[0-9]*'
      {...props}
      maxLength={6}
    >
      <InputOTPGroup className={cn('w-full gap-2', compact && 'max-w-[12.5rem] gap-1.5')}>
        {Array.from({ length: 6 }, (_, index) => (
          <InputOTPSlot
            key={index}
            index={index}
            className={cn(
              'h-12 min-w-0 flex-1 rounded-md border text-base',
              compact && 'h-10 text-sm',
              invalid &&
                'border-destructive data-[active=true]:border-destructive data-[active=true]:ring-destructive/20',
              verified && 'border-emerald-500'
            )}
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
