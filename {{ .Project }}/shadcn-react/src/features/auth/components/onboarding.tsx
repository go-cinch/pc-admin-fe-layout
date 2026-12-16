'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/features/i18n/locale-context';
import { acceptSession, encryptCredential, request, type LoginResult } from '../api';
import { useAuth } from '../auth-context';
import { browserID, skipStep } from '../verification';
import { AuthShell } from './sign-in-view';
import { EmailVerification } from './email-verification';
import { AuthPasswordInput } from './auth-password-input';
import {
  AuthCodeInput,
  isVerificationCodeError,
  waitVerificationSuccessCue
} from './auth-code-input';
import { cn } from '@/lib/utils';

type TotpSetupResult = { uri: string; secret: string; expired_at?: number };

export function Onboarding({
  kind,
  onComplete,
  onCancel,
  onBusy,
  onStage,
  completing = false
}: {
  kind: 'totp' | 'email';
  onComplete?: () => Promise<void>;
  onCancel?: () => void;
  onBusy?: (busy: boolean) => void;
  onStage?: (stage: 'password' | 'scan' | 'recovery') => void;
  completing?: boolean;
}) {
  const auth = useAuth();
  const { pick } = useLocale();
  const draftKey = auth.user?.id ? `shadcn-email-binding:${auth.user.id}` : '';
  const [email, setEmail] = useState(() => {
    if (kind !== 'email' || !draftKey || typeof window === 'undefined') return '';
    try {
      return sessionStorage.getItem(draftKey) || '';
    } catch {
      return '';
    }
  });
  const [sendTrigger, setSendTrigger] = useState(0);
  const [emailCodeStage, setEmailCodeStage] = useState(false);
  const [bindingBusy, setBindingBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordRequired, setPasswordRequired] = useState<boolean>();
  const [uri, setUri] = useState('');
  const [secret, setSecret] = useState('');
  const [setupExpired, setSetupExpired] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeFailures, setCodeFailures] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [copied, setCopied] = useState<'secret' | 'recovery'>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [savingRecovery, setSavingRecovery] = useState(false);
  const [initializing, setInitializing] = useState(kind === 'totp');
  const [retry, setRetry] = useState(0);
  const expiryTimer = useRef<number | undefined>(undefined);
  const cueAbort = useRef<AbortController | null>(null);
  const inlineBinding = kind === 'email' && Boolean(onCancel);

  const clearDraft = useCallback(() => {
    if (!draftKey || typeof window === 'undefined') return;
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* Optional storage. */
    }
  }, [draftKey]);

  const scheduleSetupExpiry = useCallback((expiredAt?: number) => {
    window.clearTimeout(expiryTimer.current);
    setSetupExpired(false);
    if (typeof expiredAt === 'number' && Number.isFinite(expiredAt)) {
      const delay = Math.max(0, expiredAt - Date.now());
      if (delay === 0) setSetupExpired(true);
      else
        expiryTimer.current = window.setTimeout(() => {
          setSetupExpired(true);
        }, delay);
    }
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(expiryTimer.current);
      cueAbort.current?.abort();
    },
    []
  );

  useEffect(() => {
    onBusy?.(
      busy || skipping || savingRecovery || bindingBusy || initializing || completing || recovery.length > 0
    );
  }, [busy, skipping, savingRecovery, bindingBusy, initializing, completing, recovery.length, onBusy]);

  useEffect(() => {
    if (kind !== 'totp') return;
    if (recovery.length > 0) onStage?.('recovery');
    else if (secret || passwordRequired === false) onStage?.('scan');
    else onStage?.('password');
  }, [kind, recovery.length, secret, passwordRequired, onStage]);

  useEffect(() => {
    if (kind !== 'totp') return;
    let active = true;
    setInitializing(true);
    request<{ requirements: { password_required: boolean } }>(
      '/status?purpose=totp_enrollment&f=requirements'
    )
      .then(async ({ requirements }) => {
        if (!active) return;
        setPasswordRequired(requirements.password_required);
        if (!requirements.password_required) {
          try {
            const next = await request<TotpSetupResult>('/totp/setup', {
              method: 'POST',
              body: '{}'
            });
            if (!active) return;
            setUri(next.uri);
            setSecret(next.secret);
            scheduleSetupExpiry(next.expired_at);
            setError('');
          } catch (err) {
            if (!active) return;
            const detail = (err as { data?: { error_code?: string } }).data;
            if (detail?.error_code === 'AUTH_INCORRECT_PASSWORD') {
              setPasswordRequired(true);
              setError('');
            } else {
              setError(err instanceof Error ? err.message : String(err));
            }
          }
        } else {
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, [kind, retry, scheduleSetupExpiry]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      const detail = (err as { data?: { error_code?: string } }).data;
      if (kind === 'totp' && !passwordRequired && detail?.error_code === 'AUTH_INCORRECT_PASSWORD') {
        setPasswordRequired(true);
        setSecret('');
        setUri('');
        setSetupExpired(false);
        window.clearTimeout(expiryTimer.current);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const refreshQr = () => {
    if (busy || initializing) return;
    window.clearTimeout(expiryTimer.current);
    setCode('');
    setCodeError('');
    setCodeFailures(0);
    setError('');
    if (passwordRequired) {
      setSecret('');
      setUri('');
      setSetupExpired(false);
      return;
    }
    void run(async () => {
      const result = await request<TotpSetupResult>('/totp/setup', {
        method: 'POST',
        body: '{}'
      });
      setSecret(result.secret);
      setUri(result.uri);
      scheduleSetupExpiry(result.expired_at);
    });
  };

  const handleCancel = () => {
    if (kind === 'email') clearDraft();
    onCancel?.();
  };

  const maySkip =
    kind === 'totp'
      ? auth.requirements?.totp_skip_allowed
      : !auth.requirements?.email_binding_required;
  const title =
    kind === 'email'
      ? pick('Link your email', '绑定邮箱')
      : recovery.length
        ? pick('Save recovery codes', '保存恢复码')
        : pick('Bind authenticator', '绑定验证器');

  async function copy(value: string, purpose: 'secret' | 'recovery') {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(purpose);
    } catch {
      setError(pick('Could not copy. Copy the text manually.', '复制失败，请手动复制。'));
    }
  }

  const body = (
    <section
      aria-label={title}
      aria-busy={busy || bindingBusy || initializing}
      className='grid gap-4'
    >
      {kind === 'email' ? (
        <>
          <div className='space-y-2' hidden={emailCodeStage}>
            <Label htmlFor='bind-email' className='font-normal'>
              {inlineBinding ? pick('Email address', '邮箱地址') : pick('Email', '邮箱')}
            </Label>
            <Input
              id='bind-email'
              type='email'
              className='h-11'
              autoComplete='email'
              inputMode='email'
              autoCapitalize='none'
              spellCheck={false}
              placeholder='name@example.com'
              disabled={busy || skipping || bindingBusy}
              value={email}
              onChange={(event) => {
                const next = event.target.value;
                setEmail(next);
                setEmailCodeStage(false);
                if (draftKey) {
                  try {
                    sessionStorage.setItem(draftKey, next);
                  } catch {
                    /* Optional storage. */
                  }
                }
              }}
              onKeyDown={(event) => {
                if (inlineBinding && event.key === 'Enter') {
                  event.preventDefault();
                  setSendTrigger((n) => n + 1);
                }
              }}
            />
          </div>
          <EmailVerification
            kind='bind'
            email={email}
            disabled={busy || skipping}
            inlineBinding={inlineBinding}
            sendTrigger={sendTrigger}
            onCancel={handleCancel}
            identifierInputId='bind-email'
            onCodeStageChange={setEmailCodeStage}
            onBusyChange={setBindingBusy}
            onConfirm={async (verification_id, verification_code, onVerified) => {
              const normalized = email.trim().toLowerCase();
              const session = await request<LoginResult>('/email/bind', {
                method: 'POST',
                prepareBody: () =>
                  encryptCredential('email_bind', {
                    email: normalized,
                    browser_uuid: browserID(),
                    verification_id,
                    verification_code
                  })
              });
              acceptSession(session);
              await onVerified();
              clearDraft();
              if (onComplete) await onComplete();
              else await auth.synchronize(false);
            }}
          />
        </>
      ) : recovery.length ? (
        <>
          <p className='flex items-center gap-2 rounded-md border bg-muted px-3 py-2 text-sm'>
            <Icons.warning className='size-4 shrink-0' aria-hidden='true' />
            {pick(
              'These recovery codes are shown only once. Save them before continuing.',
              '恢复码仅显示一次，请保存后继续。'
            )}
          </p>
          <ul
            data-testid='totp-recovery-codes'
            className='grid grid-cols-2 gap-2 rounded-md bg-muted p-4 font-mono'
          >
            {recovery.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
          <div className={cn('flex flex-wrap gap-2', !onComplete && 'flex-col')}>
            <Button
              className='h-10'
              data-testid='totp-save-recovery'
              disabled={completing || savingRecovery}
              onClick={async () => {
                if (onComplete) {
                  await onComplete();
                  return;
                }
                setSavingRecovery(true);
                try {
                  const next = await auth.synchronize();
                  if (next === kind || next === 'error') setSavingRecovery(false);
                } catch {
                  setSavingRecovery(false);
                }
              }}
            >
              {(completing || savingRecovery) && (
                <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
              )}
              {completing || savingRecovery ? pick('Saving…', '保存中…') : pick('Saved', '已保存')}
            </Button>
            <Button
              type='button'
              variant='outline'
              className='h-10'
              disabled={completing}
              onClick={() => void copy(recovery.join('\n'), 'recovery')}
            >
              {copied === 'recovery' ? (
                <Icons.check aria-hidden='true' />
              ) : (
                <Icons.copy aria-hidden='true' />
              )}
              {copied === 'recovery'
                ? pick('Copied', '已复制')
                : pick('Copy recovery codes', '复制恢复码')}
            </Button>
          </div>
        </>
      ) : (
        <form
          noValidate
          data-testid='totp-enrollment'
          aria-busy={busy || initializing}
          className='grid gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || initializing || passwordRequired === undefined) return;
            if (secret) {
              if (setupExpired) return;
              if (!/^\d{6}$/.test(code.trim())) {
                setError('');
                setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
                setCodeFailures((n) => n + 1);
                return;
              }
            }
            void run(async () => {
              if (!secret) {
                if (passwordRequired && !password.trim()) {
                  throw new Error(pick('Current password is required', '请输入当前密码'));
                }
                const result = await request<TotpSetupResult>('/totp/setup', {
                  method: 'POST',
                  body: passwordRequired ? undefined : '{}',
                  prepareBody: passwordRequired
                    ? () => encryptCredential('totp_setup', { password })
                    : undefined
                });
                setSecret(result.secret);
                setUri(result.uri);
                setPassword('');
                setCode('');
                setCodeError('');
                setCodeFailures(0);
                scheduleSetupExpiry(result.expired_at);
              } else {
                setCodeError('');
                try {
                  const result = await request<LoginResult & { recovery_codes: string[] }>(
                    '/totp/confirm',
                    { method: 'POST', body: JSON.stringify({ verification_code: code.trim() }) }
                  );
                  acceptSession(result);
                  window.clearTimeout(expiryTimer.current);
                  setSetupExpired(false);
                  setCodeError('');
                  setCodeFailures(0);
                  setCodeVerified(true);
                  const controller = new AbortController();
                  cueAbort.current = controller;
                  await waitVerificationSuccessCue(controller.signal);
                  if (controller.signal.aborted) return;
                  setCodeVerified(false);
                  setRecovery(result.recovery_codes);
                  setSecret('');
                  setUri('');
                  setCode('');
                } catch (err) {
                  if (isVerificationCodeError(err)) {
                    setCodeError(err instanceof Error ? err.message : String(err));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                  throw err;
                }
              }
            });
          }}
        >
          {!secret && passwordRequired && (
            <>
              <Label htmlFor='setup-password'>{pick('Current password', '当前密码')}</Label>
              <AuthPasswordInput
                id='setup-password'
                name='totp_password'
                autoComplete='current-password'
                required
                disabled={busy || initializing}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
              />
            </>
          )}
          {secret && (
            <>
              <div className='totp-qr-frame relative mx-auto rounded-md border bg-white p-3'>
                <QRCodeSVG
                  value={uri}
                  size={184}
                  title={pick('Authenticator setup QR code', '验证器绑定二维码')}
                />
                {setupExpired && (
                  <div className='absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md bg-white/90 text-sm text-foreground'>
                    <span>{pick('QR code expired', '二维码已过期')}</span>
                    <Button type='button' size='sm' disabled={busy} onClick={refreshQr}>
                      {pick('Refresh QR code', '刷新二维码')}
                    </Button>
                  </div>
                )}
              </div>
              <details className='group'>
                <summary className='mx-auto flex w-fit cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground'>
                  {pick('Can’t scan? Enter the setup key manually', '无法扫码？手动输入密钥')}
                  <Icons.chevronDown className='size-4 group-open:rotate-180' aria-hidden='true' />
                </summary>
                <div className='mt-2 flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2'>
                  <code data-testid='totp-secret' className='break-all'>
                    {secret}
                  </code>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    data-testid='totp-copy-secret'
                    disabled={setupExpired}
                    aria-label={
                      copied === 'secret'
                        ? pick('Copied', '已复制')
                        : pick('Copy setup key', '复制密钥')
                    }
                    onClick={() => void copy(secret, 'secret')}
                  >
                    {copied === 'secret' ? (
                      <Icons.check aria-hidden='true' />
                    ) : (
                      <Icons.copy aria-hidden='true' />
                    )}
                  </Button>
                </div>
              </details>
              <Label htmlFor='setup-code' className='font-normal'>
                {pick('Authenticator code', '验证器动态码')}
              </Label>
              <AuthCodeInput
                id='setup-code'
                name='totp_code'
                disabled={busy || codeVerified || setupExpired}
                verified={codeVerified}
                feedback={codeVerified ? 'success' : codeError ? 'failure' : 'idle'}
                animation={codeVerified ? 'success' : codeFailures ? 'failure' : 'idle'}
                animationAttempt={codeFailures}
                aria-describedby={codeError ? 'setup-code-error' : undefined}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setCodeError('');
                  setCodeFailures(0);
                  setCodeVerified(false);
                  setError('');
                }}
              />
              {codeError && (
                <p id='setup-code-error' role='alert' className='sr-only'>
                  {codeError}
                </p>
              )}
            </>
          )}
          <div className={cn('flex flex-wrap items-center gap-2', !onComplete && 'grid')}>
            <Button
              type='submit'
              className={onComplete ? 'h-10' : 'h-11'}
              disabled={
                busy ||
                skipping ||
                initializing ||
                passwordRequired === undefined ||
                Boolean(secret && setupExpired)
              }
            >
              {busy && <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />}
              {secret
                ? pick('Confirm binding', '确认绑定')
                : error && !passwordRequired
                  ? pick('Retry', '重试')
                  : onComplete
                    ? pick('Next', '下一步')
                    : pick('Set up authenticator', '设置验证器')}
            </Button>
            {onCancel && (
              <Button
                type='button'
                variant='ghost'
                className='h-10'
                disabled={busy || initializing}
                onClick={handleCancel}
              >
                {pick('Cancel', '取消')}
              </Button>
            )}
          </div>
        </form>
      )}
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      {error && kind === 'totp' && passwordRequired === undefined && (
        <Button
          disabled={initializing}
          onClick={() => {
            setError('');
            setInitializing(true);
            setRetry((v) => v + 1);
          }}
        >
          {pick('Retry', '重试')}
        </Button>
      )}
      {!onComplete && maySkip && !recovery.length && (
        <Button
          variant='link'
          disabled={busy || skipping || bindingBusy || initializing}
          onClick={async () => {
            if (busy || skipping || bindingBusy || initializing) return;
            setSkipping(true);
            setError('');
            try {
              await skipStep(kind);
              const next = await auth.synchronize(kind !== 'email');
              if (next === kind || next === 'error') setSkipping(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
              setSkipping(false);
            }
          }}
        >
          {skipping && <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />}
          {pick('Skip', '跳过')}
        </Button>
      )}
      {!onComplete && (
        <Button
          variant='ghost'
          className='justify-self-center text-xs text-muted-foreground'
          disabled={busy || skipping || bindingBusy}
          onClick={() => void auth.signOut(false)}
        >
          {pick('Sign out and return to login', '退出并返回登录')}
        </Button>
      )}
    </section>
  );
  if (onComplete) return body;
  const steps = [
    ...(passwordRequired
      ? [{ state: 'password', title: pick('Password verification', '密码验证') }]
      : []),
    { state: 'setup', title: pick('Bind authenticator', '绑定验证器') },
    { state: 'recovery', title: pick('Recovery codes', '恢复码') }
  ];
  const currentStep = steps.findIndex(
    (step) =>
      step.state ===
      (recovery.length ? 'recovery' : passwordRequired && !secret ? 'password' : 'setup')
  );
  return (
    <AuthShell
      title={title}
      contentClassName={kind === 'totp' && !recovery.length ? 'max-w-sm' : undefined}
      beforeTitle={
        kind === 'totp' && (
          <ol
            aria-label={pick('Account security setup progress', '账号安全设置进度')}
            className='mb-6 flex justify-between gap-2 text-xs'
          >
            {steps.map((step, index) => (
              <li
                key={step.state}
                aria-current={currentStep === index ? 'step' : undefined}
                className='flex flex-1 flex-col items-center gap-2 text-center'
              >
                <span
                  className={cn(
                    'grid size-7 place-items-center rounded-full border',
                    currentStep >= index && 'border-primary text-primary'
                  )}
                  aria-hidden='true'
                >
                  {currentStep > index ? <Icons.check className='size-4' /> : index + 1}
                </span>
                {step.title}
              </li>
            ))}
          </ol>
        )
      }
    >
      {body}
    </AuthShell>
  );
}
