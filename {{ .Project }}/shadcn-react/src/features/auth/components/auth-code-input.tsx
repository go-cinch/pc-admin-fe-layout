'use client';

import {
  useEffect,
  useRef,
  type ChangeEvent,
  type ClipboardEvent,
  type ComponentProps,
  type FormEvent
} from 'react';
import { cn } from '@/lib/utils';

export type VerificationCodeFeedback = 'idle' | 'success' | 'failure';

const VERIFICATION_CODE_ERROR_CODES = new Set([
  'AUTH_VERIFICATION_INVALID',
  'AUTH_EMAIL_CODE_INVALID',
  'AUTH_EMAIL_INVALID',
  'AUTH_STEP_UP_REQUIRED',
  'AUTH_RECOVERY_CODE_INVALID'
]);

const VERIFICATION_PASSWORD_ERROR_CODES = new Set([
  'AUTH_INCORRECT_PASSWORD',
  'AUTH_INVALID_CREDENTIAL'
]);

export function verificationErrorCode(cause: unknown): string | undefined {
  return (cause as { data?: { error_code?: string } })?.data?.error_code;
}

export function isVerificationCodeError(cause: unknown): boolean {
  const code = verificationErrorCode(cause);
  return Boolean(code && VERIFICATION_CODE_ERROR_CODES.has(code));
}

export function isVerificationPasswordError(cause: unknown): boolean {
  const code = verificationErrorCode(cause);
  return Boolean(code && VERIFICATION_PASSWORD_ERROR_CODES.has(code));
}

function digitOffset(value: string, position: number) {
  return Math.min(value.slice(0, position).replaceAll(/\D/g, '').length, 6);
}

export const VERIFICATION_SUCCESS_CUE_MS = 720;

export function waitVerificationSuccessCue(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reducedMotion) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, VERIFICATION_SUCCESS_CUE_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function restartShakeAnimation(node: HTMLElement | null) {
  if (!node) return;
  const animations = node.getAnimations?.() ?? [];
  if (animations.length > 0) {
    for (const anim of animations) {
      if ('animationName' in anim) anim.currentTime = 0;
    }
  } else {
    node.classList.remove('is-shaking');
    void node.offsetWidth;
    node.classList.add('is-shaking');
  }
}

export function AuthCodeInput({
  value,
  onChange,
  compact = false,
  verified = false,
  feedback,
  animation,
  animationAttempt = 0,
  className,
  disabled,
  name = 'verification_code',
  placeholder = '000000',
  ...props
}: Omit<ComponentProps<'input'>, 'onChange' | 'value' | 'maxLength' | 'type'> & {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  verified?: boolean;
  feedback?: VerificationCodeFeedback;
  animation?: VerificationCodeFeedback;
  animationAttempt?: number;
}) {
  const controlRef = useRef<HTMLDivElement>(null);
  const resolvedFeedback: VerificationCodeFeedback =
    feedback ?? (props['aria-invalid'] === true ? 'failure' : verified ? 'success' : 'idle');
  const resolvedAnimation: VerificationCodeFeedback =
    animation ??
    (resolvedFeedback === 'failure' && animationAttempt > 0
      ? 'failure'
      : resolvedFeedback === 'success'
        ? 'success'
        : 'idle');

  useEffect(() => {
    if (animationAttempt < 2 || resolvedAnimation !== 'failure') return;
    restartShakeAnimation(controlRef.current);
  }, [animationAttempt, resolvedAnimation]);

  function syncInput(
    input: HTMLInputElement,
    nextValue = input.value,
    start = input.selectionStart ?? nextValue.length,
    end = input.selectionEnd ?? start
  ) {
    if (disabled) return;
    const normalized = nextValue.replaceAll(/\D/g, '').slice(0, 6);
    const nextStart = Math.min(digitOffset(nextValue, start), normalized.length);
    const nextEnd = Math.min(digitOffset(nextValue, end), normalized.length);
    const direction = input.selectionDirection ?? 'none';
    if (normalized !== value) onChange(normalized);
    window.requestAnimationFrame(() => {
      if (document.activeElement === input) {
        input.setSelectionRange(nextStart, nextEnd, direction);
      }
    });
  }

  function insertDigits(input: HTMLInputElement, raw: string) {
    if (disabled) return;
    const digits = raw.replaceAll(/\D/g, '');
    if (!digits) return;
    const current = input.value.replaceAll(/\D/g, '').slice(0, 6);
    const start = Math.min(
      digitOffset(input.value, input.selectionStart ?? input.value.length),
      current.length
    );
    const end = Math.min(
      digitOffset(input.value, input.selectionEnd ?? input.value.length),
      current.length
    );
    const inserted = digits.slice(0, 6 - current.length + end - start);
    if (!inserted) return;
    syncInput(
      input,
      current.slice(0, start) + inserted + current.slice(end),
      start + inserted.length,
      start + inserted.length
    );
  }

  function handleBeforeInput(event: FormEvent<HTMLInputElement>) {
    const native = event.nativeEvent as InputEvent;
    if (disabled) {
      event.preventDefault();
      return;
    }
    if (
      native.cancelable &&
      !native.isComposing &&
      native.inputType?.startsWith('insert') &&
      typeof native.data === 'string' &&
      /\D/.test(native.data)
    ) {
      event.preventDefault();
      insertDigits(event.currentTarget, native.data);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (!event.clipboardData) return;
    event.preventDefault();
    insertDigits(event.currentTarget, event.clipboardData.getData('text/plain'));
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    syncInput(event.currentTarget);
  }

  return (
    <div
      ref={controlRef}
      data-feedback={resolvedFeedback}
      className={cn(
        'verification-code-control',
        compact && 'is-compact',
        resolvedAnimation === 'failure' && 'is-shaking',
        resolvedAnimation === 'success' && 'is-pulsing',
        className
      )}
    >
      <input
        {...props}
        type='text'
        name={name}
        value={value}
        disabled={disabled}
        maxLength={6}
        placeholder={placeholder}
        autoComplete='one-time-code'
        inputMode='numeric'
        spellCheck={false}
        aria-invalid={resolvedFeedback === 'failure'}
        className='verification-code-input'
        onBeforeInput={handleBeforeInput}
        onPaste={handlePaste}
        onChange={handleChange}
      />
    </div>
  );
}
