'use client';

import * as React from 'react';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useFieldContext, useFieldInvalid, type BaseFieldProps } from '@/lib/form-context';

/**
 * Text-style input (text, email, password, tel, url, time, number).
 * For `type='number'` the value converts at the edge: clearing writes
 * `undefined` so a required `z.number({ error: '…' })` reports a human
 * message instead of a type error.
 */
export function TextField({
  label,
  description,
  required,
  ...inputProps
}: BaseFieldProps & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur'>) {
  const field = useFieldContext<string | number | undefined>();
  const isInvalid = useFieldInvalid();
  const isValidating = field.state.meta.isValidating;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const isDateTime = inputProps.type === 'datetime-local';
  const { className, ...restInputProps } = inputProps;

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {label}
        {required && <span aria-hidden='true'> *</span>}
      </FieldLabel>
      <div className='relative'>
        <Input
          ref={inputRef}
          id={field.name}
          name={field.name}
          value={field.state.value ?? ''}
          onBlur={field.handleBlur}
          onChange={(e) =>
            field.handleChange(
              inputProps.type === 'number'
                ? e.target.value === ''
                  ? undefined
                  : Number(e.target.value)
                : e.target.value
            )
          }
          aria-invalid={isInvalid}
          aria-describedby={isInvalid ? `${field.name}-error` : undefined}
          className={cn(
            isDateTime &&
              'pr-9 tabular-nums [&::-webkit-calendar-picker-indicator]:pointer-events-none [&::-webkit-calendar-picker-indicator]:opacity-0',
            className
          )}
          {...restInputProps}
        />
        {isDateTime && !isValidating && (
          <button
            type='button'
            tabIndex={-1}
            aria-hidden='true'
            onClick={() => {
              const el = inputRef.current;
              if (!el) return;
              el.focus();
              if (typeof el.showPicker === 'function') {
                try {
                  el.showPicker();
                } catch {
                  /* Ignore if browser blocks showPicker outside user gesture */
                }
              }
            }}
            className='absolute top-1/2 right-2.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
          >
            <Icons.calendar className='size-4' />
          </button>
        )}
        {isValidating && <Spinner className='absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2' />}
      </div>
      {description && <FieldDescription>{description}</FieldDescription>}
      {isInvalid && <FieldError id={`${field.name}-error`} errors={field.state.meta.errors} />}
    </Field>
  );
}
