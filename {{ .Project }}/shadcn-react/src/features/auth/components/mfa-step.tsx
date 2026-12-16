'use client';
import { emailRetryDeadline } from '@/features/auth/email-cooldown';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
import { acceptSession, encryptCredential, request, type LoginResult } from '../api';
import { browserID, finishMfa, type EmailTicket } from '../verification';
import { recordLoginAccount } from '../account-history';
import { useAuth } from '../auth-context';
import {
  AuthCodeInput,
  isVerificationCodeError,
  isVerificationPasswordError,
  restartShakeAnimation,
  waitVerificationSuccessCue
} from './auth-code-input';
import { AuthPasswordInput } from './auth-password-input';
import { SecurityMethodCard } from './security-method-card';
import { cn } from '@/lib/utils';

type RecoveryMode = 'options' | 'recovery' | 'email-send' | 'email-code';

export function MfaStep({
  ticket,
  username,
  initialPassword,
  emailLogin,
  onBusyChange
}: {
  ticket: string;
  username: string;
  initialPassword: string;
  emailLogin: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const auth = useAuth(),
    { pick } = useLocale();
  const [dialog, setDialog] = useState(false),
    [mode, setMode] = useState<RecoveryMode>('options');
  const [password, setPassword] = useState(''),
    [code, setCode] = useState(''),
    [otp, setOtp] = useState(''),
    [error, setError] = useState(''),
    [codeError, setCodeError] = useState(''),
    [otpFailures, setOtpFailures] = useState(0),
    [recoveryFailures, setRecoveryFailures] = useState(0),
    [emailCodeFailures, setEmailCodeFailures] = useState(0);
  const recoveryControlRef = useRef<HTMLDivElement>(null);
  const [address, setAddress] = useState(''),
    [emailTicket, setEmailTicket] = useState(''),
    [expiresAt, setExpiresAt] = useState(0),
    [retryAt, setRetryAt] = useState(0),
    [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [emailCodeVerified, setEmailCodeVerified] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [checkingCooldown, setCheckingCooldown] = useState(false);
  const sending = useRef(false);
  const autoSubmit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cueAbort = useRef<AbortController | null>(null);
  const headers = { 'X-MFA-Ticket': ticket };
  useEffect(
    () => () => {
      clearTimeout(autoSubmit.current);
      cueAbort.current?.abort();
    },
    []
  );
  useEffect(() => {
    if (recoveryFailures >= 2) restartShakeAnimation(recoveryControlRef.current);
  }, [recoveryFailures]);
  useEffect(() => {
    if (!dialog) return;
    let current = true;
    request<{ methods: { email: boolean; address?: string } }>(
      '/pub/status?purpose=login_totp_recovery&f=methods',
      { headers: { 'X-MFA-Ticket': ticket } },
      false
    )
      .then(({ methods }) => {
        if (current) setAddress(methods.email ? (methods.address ?? '') : '');
      })
      .catch((err) => {
        if (current) setError(err.message);
      })
      .finally(() => {
        if (current) setLoadingOptions(false);
      });
    return () => {
      current = false;
    };
  }, [ticket, dialog]);
  useEffect(() => {
    if (!dialog || mode !== 'email-send') return;
    let active = true;
    const query = new URLSearchParams({
      purpose: 'login_totp_recovery',
      f: 'email_code',
      browser_uuid: browserID()
    });
    request<{ server_time: number; email_code: EmailTicket }>(
      '/pub/status?' + query,
      { headers: { 'X-MFA-Ticket': ticket } },
      false
    )
      .then((data) => {
        if (active) {
          const current = Date.now();
          setEmailTicket(data.email_code.verification_id ?? '');
          setRetryAt(current + Math.max(0, (data.email_code.retry_at ?? 0) - data.server_time));
          setExpiresAt(current + Math.max(0, (data.email_code.expired_at ?? 0) - data.server_time));
          setNow(current);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setCheckingCooldown(false);
      });
    return () => {
      active = false;
    };
  }, [ticket, dialog, mode]);
  useEffect(() => {
    if (!dialog || (mode !== 'email-send' && mode !== 'email-code')) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [dialog, mode]);
  const run = async (action: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      await action();
    } catch (err) {
      const failure = err as Error & {
        data?: { error_code?: string; retry_at?: number; server_time?: number };
      };
      if (failure.data?.error_code === 'AUTH_EMAIL_COOLDOWN') {
        const current = Date.now(),
          deadline = emailRetryDeadline(failure.data, current);
        if (deadline !== undefined) {
          setNow(current);
          setRetryAt(deadline);
        }
      }
      setError(failure.message);
    } finally {
      sending.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  };
  const finish = async () => {
    recordLoginAccount(username);
    await auth.synchronize();
  };
  const reset = () => {
    setDialog(false);
    setMode('options');
    setCode('');
    setError('');
    setCodeError('');
    setRecoveryFailures(0);
    setEmailCodeFailures(0);
    setEmailCodeVerified(false);
    setAddress('');
  };
  function submitTotp(value: string) {
    clearTimeout(autoSubmit.current);
    if (dialog || verified || sending.current) return;
    if (!/^\d{6}$/.test(value)) {
      setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
      setOtpFailures((n) => n + 1);
      return;
    }
    setCodeError('');
    void run(async () => {
      try {
        await finishMfa(ticket, value, false);
        setVerified(true);
        const controller = new AbortController();
        cueAbort.current = controller;
        await waitVerificationSuccessCue(controller.signal);
        if (controller.signal.aborted) return;
        await finish();
      } catch (err) {
        setCodeError(err instanceof Error ? err.message : String(err));
        setOtpFailures((n) => n + 1);
      }
    });
  }
  function selectMode(next: RecoveryMode) {
    setMode(next);
    setCode('');
    setPassword('');
    setError('');
    setCodeError('');
    setRecoveryFailures(0);
    setEmailCodeFailures(0);
    setEmailCodeVerified(false);
    setNow(Date.now());
    if (next === 'email-send') setCheckingCooldown(true);
  }
  const sendPassword = initialPassword || password;
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const canReuseEmailCode = Boolean(emailTicket && expiresAt > now);
  const needsPassword =
    (mode === 'email-send' && !initialPassword) || (mode === 'recovery' && emailLogin);
  async function deliverRecoveryEmailCode() {
    const credential = await encryptCredential('login', {
      username,
      password: sendPassword,
      method: 'password',
      browser_uuid: browserID()
    });
    const result = await request<EmailTicket>(
      '/pub/totp/reset/email-code',
      { method: 'POST', headers, body: JSON.stringify(credential) },
      false
    );
    const current = Date.now();
    setEmailTicket(result.verification_id ?? '');
    setRetryAt(current + Math.max(0, (result.retry_at ?? 0) - result.server_time));
    setExpiresAt(current + Math.max(0, (result.expired_at ?? 0) - result.server_time));
    setNow(current);
    selectMode('email-code');
  }
  function submitRecovery(event: React.FormEvent) {
    event.preventDefault();
    if (mode === 'email-send' && (checkingCooldown || remaining)) return;
    if (needsPassword && !password.trim()) {
      setError(pick('Enter your current password', '请输入当前密码'));
      return;
    }
    if (mode === 'recovery' && !code.trim()) {
      setError('');
      setCodeError(pick('Recovery code is required', '请输入恢复码'));
      setRecoveryFailures((n) => n + 1);
      return;
    }
    if (mode === 'email-code') {
      if (!canReuseEmailCode) {
        setError('');
        setCodeError(pick('Verification code expired', '验证码已过期'));
        setEmailCodeFailures((n) => n + 1);
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        setError('');
        setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
        setEmailCodeFailures((n) => n + 1);
        return;
      }
    }
    setCodeError('');
    void run(async () => {
      if (mode === 'email-send') {
        await deliverRecoveryEmailCode();
        return;
      }
      try {
        if (mode === 'recovery') {
          await finishMfa(
            ticket,
            code.trim(),
            true,
            emailLogin ? { username, password } : undefined
          );
        } else {
          const credential = await encryptCredential('login', {
            method: 'email_code',
            username,
            browser_uuid: browserID(),
            verification_id: emailTicket,
            verification_code: code
          });
          const session = await request<LoginResult>(
            '/pub/totp/reset/confirm',
            { method: 'POST', headers, body: JSON.stringify(credential) },
            false
          );
          setEmailCodeVerified(true);
          const controller = new AbortController();
          cueAbort.current = controller;
          await waitVerificationSuccessCue(controller.signal);
          if (controller.signal.aborted) return;
          acceptSession(session);
        }
        await finish();
      } catch (err) {
        if (needsPassword && isVerificationPasswordError(err)) throw err;
        if (isVerificationCodeError(err) || mode === 'recovery') {
          setCodeError(err instanceof Error ? err.message : String(err));
          if (mode === 'recovery') setRecoveryFailures((n) => n + 1);
          else setEmailCodeFailures((n) => n + 1);
          return;
        }
        throw err;
      }
    });
  }
  return (
    <div className='grid gap-3' data-testid='mfa-login-step' data-mode='totp'>
      <form
        noValidate
        className='grid gap-2'
        onSubmit={(e) => {
          e.preventDefault();
          submitTotp(otp);
        }}
      >
        <div className='flex items-baseline justify-between gap-4'>
          <Label htmlFor='mfa-code' className='font-normal'>
            {pick('Authenticator code', '验证器动态码')}
          </Label>
          <span className='text-right text-xs break-all text-muted-foreground'>
            {pick('Account', '账号')} <b className='font-medium text-foreground'>{username}</b>
          </span>
        </div>
        <AuthCodeInput
          id='mfa-code'
          name='verification_code'
          autoFocus
          feedback={codeError && !dialog ? 'failure' : verified ? 'success' : 'idle'}
          animation={otpFailures && !dialog ? 'failure' : verified ? 'success' : 'idle'}
          animationAttempt={otpFailures}
          aria-describedby={codeError && !dialog ? 'mfa-code-error' : undefined}
          disabled={busy || verified}
          verified={verified}
          value={otp}
          onChange={(value) => {
            setOtp(value);
            setError('');
            setCodeError('');
            setOtpFailures(0);
            clearTimeout(autoSubmit.current);
            if (value.length === 6) autoSubmit.current = setTimeout(() => submitTotp(value), 100);
          }}
        />
        {!dialog && codeError && (
          <p id='mfa-code-error' role='alert' className='sr-only'>
            {codeError}
          </p>
        )}
        <Button type='submit' className='mt-4 h-11' disabled={busy || verified}>
          {(busy || verified) && (
            <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
          )}
          {pick('Verify', '验证')}
        </Button>
      </form>
      <Button
        variant='ghost'
        className='justify-self-center text-muted-foreground'
        aria-haspopup='dialog'
        disabled={busy || verified}
        onClick={() => {
          clearTimeout(autoSubmit.current);
          setDialog(true);
          setLoadingOptions(true);
          setOtp('');
          setError('');
          setCodeError('');
          setOtpFailures(0);
        }}
      >
        {pick('Can’t use your authenticator?', '验证器无法使用？')}
      </Button>
      <Dialog
        open={dialog}
        onOpenChange={(open) => {
          if (!open && !busy) reset();
        }}
      >
        <DialogContent
          className='gap-0 overflow-hidden p-0 sm:max-w-[492px]'
          showCloseButton={!busy}
        >
          <div className='px-6 pt-5 pb-4 pe-12'>
            <DialogTitle className='flex items-center gap-3 text-lg leading-snug font-semibold'>
              <span className='grid size-[34px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'>
                <Icons.shieldCheck className='size-5' aria-hidden='true' />
              </span>
              {mode === 'options'
                ? pick('Can’t use your authenticator?', '验证器无法使用？')
                : mode === 'recovery'
                  ? pick('Use a recovery code', '使用恢复码')
                  : pick('Reset authenticator by email', '通过邮箱重置验证器')}
            </DialogTitle>
          </div>
          {mode === 'options' ? (
            <>
              <div className='grid gap-2.5 px-6 pb-[22px]'>
                <p className='text-[13px] text-muted-foreground'>
                  {pick('Choose a recovery method', '选择恢复方式')}
                </p>
                <SecurityMethodCard
                  icon={Icons.shieldCheck}
                  title={pick('Use a recovery code', '使用恢复码')}
                  description={pick('Use one of your saved recovery codes.', '使用已保存的恢复码。')}
                  onClick={() => selectMode('recovery')}
                />
                {loadingOptions ? (
                  <div aria-busy='true' className='h-16 animate-pulse rounded-lg bg-muted' />
                ) : (
                  address && (
                    <SecurityMethodCard
                      icon={Icons.mail}
                      title={pick('Reset authenticator by email', '通过邮箱重置验证器')}
                      description={pick(`Send a code to ${address}`, `向 ${address} 发送验证码`)}
                      onClick={() =>
                        selectMode(
                          emailTicket && expiresAt > Date.now() ? 'email-code' : 'email-send'
                        )
                      }
                    />
                  )
                )}
                {error && (
                  <p role='alert' className='mt-1 text-sm text-destructive'>
                    {error}
                  </p>
                )}
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button type='button' variant='outline' className='h-9 px-4' onClick={reset}>
                  {pick('Cancel', '取消')}
                </Button>
              </footer>
            </>
          ) : (
            <form noValidate onSubmit={submitRecovery}>
              <div className='grid gap-4 px-6 pb-[22px]'>
                {needsPassword && (
                  <div className='grid gap-2'>
                    <Label htmlFor='mfa-recovery-password'>
                      {pick('Current password', '当前密码')}
                    </Label>
                    <AuthPasswordInput
                      id='mfa-recovery-password'
                      autoComplete='current-password'
                      disabled={busy}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setError('');
                      }}
                    />
                  </div>
                )}
                {mode === 'email-send' && (
                  <SecurityMethodCard
                    icon={Icons.mail}
                    title={pick('Linked email', '已绑定邮箱')}
                    description={address}
                  />
                )}
                {mode === 'recovery' && (
                  <div className='grid gap-2'>
                    <Label htmlFor='mfa-recovery-code'>{pick('Recovery code', '恢复码')}</Label>
                    <div
                      ref={recoveryControlRef}
                      className={cn(
                        'recovery-code-control',
                        recoveryFailures > 0 && 'is-shaking'
                      )}
                    >
                      <Input
                        id='mfa-recovery-code'
                        className='h-[49px] font-mono'
                        autoComplete='off'
                        maxLength={128}
                        aria-invalid={Boolean(codeError)}
                        aria-describedby={codeError ? 'mfa-recovery-code-error' : undefined}
                        disabled={busy}
                        name='recovery_code'
                        value={code}
                        onChange={(event) => {
                          setCode(event.target.value);
                          setError('');
                          setCodeError('');
                          setRecoveryFailures(0);
                        }}
                      />
                    </div>
                    {codeError && (
                      <p id='mfa-recovery-code-error' role='alert' className='sr-only'>
                        {codeError}
                      </p>
                    )}
                  </div>
                )}
                {mode === 'email-code' && (
                  <div className='grid gap-2'>
                    <div className='flex items-baseline justify-between gap-4'>
                      <Label htmlFor='mfa-recovery-email-code' className='shrink-0'>
                        {pick('Verification code', '验证码')}
                      </Label>
                      {address && (
                        <span className='min-w-0 text-[13px] font-medium wrap-anywhere text-muted-foreground'>
                          {address}
                        </span>
                      )}
                    </div>
                    <AuthCodeInput
                      id='mfa-recovery-email-code'
                      name='verification_code'
                      autoFocus
                      verified={emailCodeVerified}
                      feedback={emailCodeVerified ? 'success' : codeError ? 'failure' : 'idle'}
                      animation={
                        emailCodeVerified ? 'success' : emailCodeFailures ? 'failure' : 'idle'
                      }
                      animationAttempt={emailCodeFailures}
                      aria-describedby={codeError ? 'mfa-recovery-email-code-error' : undefined}
                      disabled={busy || emailCodeVerified}
                      value={code}
                      onChange={(value) => {
                        setCode(value);
                        setError('');
                        setCodeError('');
                        setEmailCodeFailures(0);
                        setEmailCodeVerified(false);
                      }}
                    />
                    {codeError && (
                      <p id='mfa-recovery-email-code-error' role='alert' className='sr-only'>
                        {codeError}
                      </p>
                    )}
                    <div className='flex justify-end text-[13px]'>
                      <Button
                        type='button'
                        variant='link'
                        className='h-auto shrink-0 px-0'
                        disabled={busy || remaining > 0}
                        onClick={() => {
                          if (!initialPassword) {
                            selectMode('email-send');
                            return;
                          }
                          void run(deliverRecoveryEmailCode);
                        }}
                      >
                        {remaining
                          ? pick(`Resend in ${remaining}s`, `${remaining} 秒后重发`)
                          : pick('Resend code', '重新发送')}
                      </Button>
                    </div>
                    <p className='mt-1 text-[13px] text-muted-foreground'>
                      {pick(
                        'Confirming invalidates your old authenticator, recovery codes and sessions. You will need to enroll a new authenticator.',
                        '确认后，原验证器、恢复码及旧会话将失效。下一步需绑定新验证器。'
                      )}
                    </p>
                  </div>
                )}
                {error && (
                  <p role='alert' className='text-sm text-destructive'>
                    {error}
                  </p>
                )}
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button
                  type='button'
                  variant='outline'
                  className='h-9 px-4'
                  disabled={busy}
                  onClick={() => selectMode('options')}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button
                  type='submit'
                  className='h-9 px-4'
                  disabled={
                    busy ||
                    (mode === 'email-send'
                      ? checkingCooldown || remaining > 0
                      : mode === 'email-code' && (!canReuseEmailCode || code.length !== 6))
                  }
                >
                  {mode === 'email-send'
                    ? remaining
                      ? pick(`Resend in ${remaining}s`, `${remaining} 秒后重发`)
                      : pick('Confirm and send code', '确认发送验证码')
                    : pick('Reset', '重置')}
                </Button>
              </footer>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
