'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '../auth-context';
import { AuthCodeInput, waitVerificationSuccessCue } from './auth-code-input';
import { SecurityMethodCard } from './security-method-card';
import { cn } from '@/lib/utils';
import {
  emailHeaders,
  registerPrompt,
  sendSensitiveCode,
  sensitiveEmailStatus,
  type VerifiedRequest,
  type Methods
} from '../sensitive';

const RETRYABLE_CODES = new Set([
  'AUTH_VERIFICATION_INVALID',
  'AUTH_EMAIL_CODE_INVALID',
  'AUTH_EMAIL_INVALID',
  'AUTH_VERIFICATION_RATE_LIMITED',
  'AUTH_STEP_UP_REQUIRED'
]);

export function SensitiveDialog() {
  const router = useRouter();
  const { user, step } = useAuth(),
    { pick } = useLocale();
  const [methods, setMethods] = useState<Methods>(),
    [mode, setMode] = useState<'totp' | 'email'>('totp');
  const [code, setCode] = useState(''),
    [ticket, setTicket] = useState(''),
    [retry, setRetry] = useState(0),
    [expiresAt, setExpiresAt] = useState(0),
    [helpOpen, setHelpOpen] = useState(false),
    [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false),
    [loadingEmail, setLoadingEmail] = useState(false),
    [error, setError] = useState(''),
    [codeError, setCodeError] = useState(''),
    [codeFailures, setCodeFailures] = useState(0),
    [codeVerified, setCodeVerified] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);
  const pending = useRef<{
    send: VerifiedRequest;
    resolve: (response: Response) => void;
    reject: (err: Error) => void;
    settled?: Response;
  } | null>(null);
  const cancel = useCallback(() => {
    cueAbort.current?.abort();
    const current = pending.current;
    pending.current = null;
    if (current?.settled) current.resolve(current.settled);
    else current?.reject(new Error(pick('Verification cancelled', '已取消验证')));
    setMethods(undefined);
    setCode('');
    setCodeError('');
    setCodeFailures(0);
    setCodeVerified(false);
    setTicket('');
    setExpiresAt(0);
    setHelpOpen(false);
  }, [pick]);

  const applyEmailStatus = useCallback(
    (value: {
      verification_id?: string;
      retry_at?: number;
      expired_at?: number;
      server_time: number;
    }) => {
      const current = Date.now();
      setNow(current);
      setRetry(current + Math.max(0, (value.retry_at ?? 0) - value.server_time));
      if (value.verification_id && (!value.expired_at || value.expired_at > value.server_time)) {
        setTicket(value.verification_id);
        setExpiresAt(
          value.expired_at ? current + Math.max(0, value.expired_at - value.server_time) : 0
        );
      } else {
        setTicket('');
        setExpiresAt(0);
      }
    },
    []
  );

  useEffect(() => {
    const remove = registerPrompt((next, send) => {
      if (pending.current)
        return Promise.reject(new Error(pick('Verification in progress', '验证进行中')));
      setError('');
      setCodeError('');
      setCodeFailures(0);
      setCodeVerified(false);
      setCode('');
      setTicket('');
      setExpiresAt(0);
      setHelpOpen(false);
      setBusy(false);
      setRetry(0);
      setMethods(next);
      setMode(next.totp ? 'totp' : 'email');
      return new Promise((resolve, reject) => {
        pending.current = { send, resolve, reject };
      });
    });
    return () => {
      remove();
      cancel();
    };
  }, [user?.id, step, cancel, pick]);

  useEffect(() => {
    if (!methods || mode !== 'email') return;
    let active = true;
    setLoadingEmail(true);
    sensitiveEmailStatus()
      .then((value) => {
        if (active) applyEmailStatus(value);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingEmail(false);
      });
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [methods, mode, applyEmailStatus]);

  const ticketExpired = Boolean(ticket && expiresAt > 0 && expiresAt <= now);
  const awaitingSend = mode === 'email' && (!ticket || ticketExpired);

  const sendCodeAction = async () => {
    if (busy || loadingEmail || retry > now) return;
    setBusy(true);
    setError('');
    const owner = pending.current;
    try {
      const result = await sendSensitiveCode();
      if (owner === pending.current) {
        applyEmailStatus(result);
        setCode('');
        setCodeError('');
        setCodeFailures(0);
        setCodeVerified(false);
      }
    } catch (err) {
      const detail = (
        err as {
          data?: { error_code?: string; retry_at?: number; server_time?: number };
        }
      ).data;
      if (owner !== pending.current) return;
      if (detail?.error_code === 'AUTH_EMAIL_COOLDOWN') {
        try {
          const value =
            Number.isFinite(detail.retry_at) && Number.isFinite(detail.server_time)
              ? { retry_at: detail.retry_at, server_time: detail.server_time! }
              : await sensitiveEmailStatus();
          if (owner === pending.current) {
            const current = Date.now();
            setNow(current);
            setRetry(current + Math.max(0, (value.retry_at ?? 0) - value.server_time));
          }
        } catch (statusError) {
          setError((statusError as Error).message);
        }
      } else setError((err as Error).message);
    } finally {
      if (owner === pending.current) setBusy(false);
    }
  };

  return (
    <Dialog
      open={!!methods}
      onOpenChange={(open) => {
        if (!open && !busy) cancel();
      }}
    >
      <DialogContent
        className='gap-0 overflow-hidden p-0 sm:max-w-[448px]'
        showCloseButton={!busy}
      >
        <div className='px-6 pt-5 pb-4 pe-12'>
          <DialogTitle className='text-lg leading-snug font-semibold'>
            {pick('Verify sensitive operation', '敏感操作验证')}
          </DialogTitle>
        </div>
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (awaitingSend) {
              await sendCodeAction();
              return;
            }
            const request = pending.current;
            if (!request || busy) return;
            if (!/^\d{6}$/.test(code)) {
              setError('');
              setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
              setCodeFailures((n) => n + 1);
              codeInputRef.current?.focus();
              return;
            }
            if (mode === 'email' && (!ticket || ticketExpired)) {
              setError('');
              setCodeError(pick('Verification code expired', '验证码已过期'));
              setCodeFailures((n) => n + 1);
              codeInputRef.current?.focus();
              return;
            }
            setBusy(true);
            setError('');
            setCodeError('');
            try {
              const headers =
                mode === 'email' ? await emailHeaders(ticket, code) : { 'X-TOTP-Code': code };
              if (pending.current !== request) return;
              let response: Response;
              try {
                response = await request.send(headers);
              } catch (err) {
                if (pending.current === request) {
                  pending.current = null;
                  setMethods(undefined);
                  setTicket('');
                  setCode('');
                  setCodeError('');
                  setCodeFailures(0);
                  request.reject(err instanceof Error ? err : new Error(String(err)));
                }
                return;
              }
              if (pending.current !== request) return;
              if (!response.ok && (response.status === 400 || response.status === 403 || response.status === 429)) {
                const result = await response
                  .clone()
                  .json()
                  .catch(() => ({}));
                if (RETRYABLE_CODES.has(result.error_code)) {
                  setCodeError(
                    result.msg || result.message || pick('Invalid verification code', '验证码无效')
                  );
                  setCodeFailures((n) => n + 1);
                  codeInputRef.current?.focus();
                  return;
                }
              }
              request.settled = response;
              setCodeVerified(true);
              const controller = new AbortController();
              cueAbort.current = controller;
              await waitVerificationSuccessCue(controller.signal);
              if (pending.current !== request || controller.signal.aborted) return;
              pending.current = null;
              setMethods(undefined);
              setCode('');
              setCodeError('');
              setCodeFailures(0);
              setCodeVerified(false);
              setTicket('');
              request.resolve(response);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className='px-6 pb-[22px]'>
            <div
              aria-hidden='true'
              className='mx-auto mt-2 mb-[30px] grid size-[76px] place-items-center rounded-full bg-primary/10 text-primary'
            >
              <Icons.shieldCheck className='size-9' aria-hidden='true' />
            </div>
            {awaitingSend ? (
              <SecurityMethodCard
                icon={Icons.mail}
                title={pick('Linked email', '已绑定邮箱')}
                description={methods?.address ?? ''}
              />
            ) : (
              <div>
                {mode === 'email' ? (
                  <div className='mb-2.5 flex items-baseline justify-between gap-4'>
                    <Label htmlFor='sensitive-otp' className='shrink-0 text-sm font-medium'>
                      {pick('Verification code', '验证码')}
                    </Label>
                    {methods?.address && (
                      <span className='min-w-0 text-[13px] font-medium wrap-anywhere text-muted-foreground'>
                        {methods.address}
                      </span>
                    )}
                  </div>
                ) : (
                  <Label htmlFor='sensitive-otp' className='mb-2.5 block text-sm font-medium'>
                    {pick('Verification code', '验证码')}
                  </Label>
                )}
                <AuthCodeInput
                  ref={codeInputRef}
                  id='sensitive-otp'
                  name='verification_code'
                  autoFocus
                  disabled={busy || codeVerified}
                  verified={codeVerified}
                  feedback={codeVerified ? 'success' : codeError ? 'failure' : 'idle'}
                  animation={codeVerified ? 'success' : codeFailures ? 'failure' : 'idle'}
                  animationAttempt={codeFailures}
                  aria-describedby={codeError ? 'sensitive-otp-error' : undefined}
                  value={code}
                  onChange={(value) => {
                    setCode(value);
                    setCodeError('');
                    setCodeFailures(0);
                    setCodeVerified(false);
                    setError('');
                  }}
                />
                {codeError && (
                  <p id='sensitive-otp-error' role='alert' className='sr-only'>
                    {codeError}
                  </p>
                )}
                {mode === 'email' && (
                  <div className='mt-2 flex justify-end text-[13px]'>
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      className='h-auto shrink-0 px-0'
                      disabled={busy || loadingEmail || retry > now}
                      onClick={() => void sendCodeAction()}
                    >
                      {retry > now
                        ? pick(`Resend in ${Math.ceil((retry - now) / 1000)}s`, `${Math.ceil((retry - now) / 1000)} 秒后重发`)
                        : pick('Resend', '重新发送')}
                    </Button>
                  </div>
                )}
              </div>
            )}
            {helpOpen && methods?.totp && mode === 'totp' && (
              <div id='sensitive-recovery-help' className='mt-4'>
                {methods.email ? (
                  <SecurityMethodCard
                    icon={Icons.mail}
                    title={pick('Use email verification', '使用邮箱验证')}
                    description={pick(
                      `Send a code to ${methods.address}`,
                      `向 ${methods.address} 发送验证码`
                    )}
                    disabled={busy}
                    onClick={() => {
                      setMode('email');
                      setHelpOpen(false);
                      setCode('');
                      setCodeError('');
                      setCodeFailures(0);
                      setError('');
                    }}
                  />
                ) : (
                  <SecurityMethodCard
                    icon={Icons.shieldCheck}
                    testId='totp-restart-recovery'
                    title={pick('Go to reset authenticator', '前往重置验证器')}
                    description={pick(
                      'Open your profile to reset the authenticator with a recovery code',
                      '前往个人中心使用恢复码重置验证器'
                    )}
                    disabled={busy}
                    onClick={() => {
                      cancel();
                      router.push('/profile?tab=security&recover=totp');
                    }}
                  />
                )}
              </div>
            )}
            {error && (
              <p role='alert' className='mt-3 text-sm text-destructive'>
                {error}
              </p>
            )}
          </div>
          <footer className='flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4'>
            {methods?.totp && mode === 'totp' && (
              <button
                type='button'
                data-testid='sensitive-help'
                aria-expanded={helpOpen}
                aria-controls='sensitive-recovery-help'
                className='inline-flex h-8 cursor-pointer items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-primary disabled:cursor-not-allowed disabled:opacity-50'
                disabled={busy}
                onClick={() => setHelpOpen((v) => !v)}
              >
                <span>{pick('Authenticator unavailable', '验证器不可用')}</span>
                <Icons.chevronDown
                  className={cn(
                    'size-3.5 shrink-0 transition-transform duration-150',
                    helpOpen && 'rotate-180'
                  )}
                  aria-hidden='true'
                />
              </button>
            )}
            {methods?.totp && mode === 'email' && (
              <button
                type='button'
                className='inline-flex h-8 cursor-pointer items-center text-[13px] text-muted-foreground transition-colors hover:text-primary disabled:cursor-not-allowed disabled:opacity-50'
                disabled={busy}
                onClick={() => {
                  setMode('totp');
                  setCode('');
                  setCodeError('');
                  setCodeFailures(0);
                  setCodeVerified(false);
                  setError('');
                }}
              >
                {pick('Use authenticator', '使用验证器')}
              </button>
            )}
            <div className='ms-auto flex items-center gap-2.5'>
              <Button
                data-testid='sensitive-cancel'
                type='button'
                disabled={busy}
                variant='outline'
                className='h-9 px-4'
                onClick={cancel}
              >
                {pick('Cancel', '取消')}
              </Button>
              <Button
                type='submit'
                data-testid='sensitive-submit'
                className='h-9 min-w-[122px] px-4'
                disabled={
                  busy ||
                  loadingEmail ||
                  (awaitingSend ? retry > now : code.length !== 6)
                }
              >
                {awaitingSend
                  ? retry > now
                    ? pick(`Resend in ${Math.ceil((retry - now) / 1000)}s`, `${Math.ceil((retry - now) / 1000)} 秒后重发`)
                    : pick('Confirm and send code', '确认发送验证码')
                  : pick('Verify and continue', '验证并继续')}
              </Button>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
