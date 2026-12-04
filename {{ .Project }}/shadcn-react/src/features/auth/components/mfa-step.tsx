'use client';
import { emailRetryDeadline } from '@/features/auth/email-cooldown';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
import { acceptSession, encryptCredential, request, type LoginResult } from '../api';
import { browserID, finishMfa, type EmailTicket } from '../verification';
import { recordLoginAccount } from '../account-history';
import { useAuth } from '../auth-context';
import { AuthCodeInput } from './auth-code-input';
import { AuthPasswordInput } from './auth-password-input';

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
    [error, setError] = useState('');
  const [address, setAddress] = useState(''),
    [emailTicket, setEmailTicket] = useState(''),
    [expiresAt, setExpiresAt] = useState(0),
    [retryAt, setRetryAt] = useState(0),
    [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [checkingCooldown, setCheckingCooldown] = useState(false);
  const sending = useRef(false);
  const autoSubmit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const headers = { 'X-MFA-Ticket': ticket };
  useEffect(() => () => clearTimeout(autoSubmit.current), []);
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
    setAddress('');
  };
  function submitTotp(value: string) {
    clearTimeout(autoSubmit.current);
    if (dialog || verified || sending.current) return;
    if (!/^\d{6}$/.test(value)) {
      setError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
      return;
    }
    void run(async () => {
      await finishMfa(ticket, value, false);
      setVerified(true);
      await finish();
    });
  }
  function selectMode(next: RecoveryMode) {
    setMode(next);
    setCode('');
    setPassword('');
    setError('');
    setNow(Date.now());
    if (next === 'email-send') setCheckingCooldown(true);
  }
  const sendPassword = initialPassword || password;
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const canReuseEmailCode = Boolean(emailTicket && expiresAt > now);
  const needsPassword =
    (mode === 'email-send' && !initialPassword) || (mode === 'recovery' && emailLogin);
  const emailDelivery = pick(`Code sent to ${address}`, `验证码已发送至 ${address}`);
  function submitRecovery(event: React.FormEvent) {
    event.preventDefault();
    if (mode === 'email-send' && (checkingCooldown || remaining)) return;
    if (needsPassword && !password.trim()) {
      setError(pick('Enter your current password', '请输入当前密码'));
      return;
    }
    void run(async () => {
      if (mode === 'email-send') {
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
        return;
      }
      if (mode === 'recovery') {
        await finishMfa(ticket, code.trim(), true, emailLogin ? { username, password } : undefined);
      } else {
        const credential = await encryptCredential('login', {
          method: 'email_code',
          username,
          browser_uuid: browserID(),
          verification_id: emailTicket,
          verification_code: code
        });
        acceptSession(
          await request<LoginResult>(
            '/pub/totp/reset/confirm',
            { method: 'POST', headers, body: JSON.stringify(credential) },
            false
          )
        );
      }
      await finish();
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
          required
          autoFocus
          aria-invalid={Boolean(error && !dialog)}
          aria-describedby={error && !dialog ? 'mfa-code-error' : undefined}
          disabled={busy || verified}
          verified={verified}
          value={otp}
          onChange={(value) => {
            setOtp(value);
            setError('');
            clearTimeout(autoSubmit.current);
            if (value.length === 6) autoSubmit.current = setTimeout(() => submitTotp(value), 100);
          }}
        />
        {!dialog && error && (
          <p id='mfa-code-error' role='alert' className='sr-only'>
            {error}
          </p>
        )}
        <Button type='submit' className='mt-4 h-11' disabled={busy || verified}>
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
        <DialogContent className='gap-4 sm:max-w-[492px]' showCloseButton={!busy}>
          <DialogTitle className='flex items-center gap-3'>
            <span className='grid size-[34px] shrink-0 place-items-center rounded-md bg-primary/10 text-primary'>
              <Icons.shieldCheck className='size-5' aria-hidden='true' />
            </span>
            {mode === 'options'
              ? pick('Can’t use your authenticator?', '验证器无法使用？')
              : mode === 'recovery'
                ? pick('Use a recovery code', '使用恢复码')
                : pick('Reset authenticator by email', '通过邮箱重置验证器')}
          </DialogTitle>
          {mode === 'options' ? (
            <>
              <p className='text-muted-foreground'>
                {pick('Choose a recovery method', '选择恢复方式')}
              </p>
              <RecoveryMethod
                icon={Icons.shieldCheck}
                title={pick('Use a recovery code', '使用恢复码')}
                description={pick('Use one of your saved recovery codes.', '使用已保存的恢复码。')}
                onClick={() => selectMode('recovery')}
              />
              {loadingOptions ? (
                <div aria-busy='true' className='h-14 animate-pulse rounded-md bg-muted' />
              ) : (
                address && (
                  <RecoveryMethod
                    icon={Icons.mail}
                    title={pick('Reset authenticator by email', '通过邮箱重置验证器')}
                    description={emailDelivery}
                    onClick={() =>
                      selectMode(
                        emailTicket && expiresAt > Date.now() ? 'email-code' : 'email-send'
                      )
                    }
                  />
                )
              )}
              <DialogFooter>
                <Button type='button' variant='outline' onClick={reset}>
                  {pick('Cancel', '取消')}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form className='grid gap-4' onSubmit={submitRecovery}>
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
                <RecoveryMethod
                  icon={Icons.mail}
                  title={pick('Linked email', '已绑定邮箱')}
                  description={address}
                />
              )}
              {mode === 'recovery' && (
                <div className='grid gap-2'>
                  <Label htmlFor='mfa-recovery-code'>{pick('Recovery code', '恢复码')}</Label>
                  <Input
                    id='mfa-recovery-code'
                    className='h-[49px] font-mono'
                    autoComplete='off'
                    maxLength={128}
                    required
                    disabled={busy}
                    name='recovery_code'
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value);
                      setError('');
                    }}
                  />
                </div>
              )}
              {mode === 'email-code' && (
                <div className='grid gap-2'>
                  <Label htmlFor='mfa-recovery-email-code'>
                    {pick('Verification code', '验证码')}
                  </Label>
                  <AuthCodeInput
                    id='mfa-recovery-email-code'
                    name='verification_code'
                    autoFocus
                    aria-invalid={Boolean(error)}
                    disabled={busy}
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      setError('');
                    }}
                  />
                  <div className='flex items-center justify-between gap-2 text-[13px] text-muted-foreground'>
                    <span>{emailDelivery}</span>
                    <Button
                      type='button'
                      variant='link'
                      className='h-auto px-0'
                      disabled={busy || remaining > 0}
                      onClick={() => selectMode('email-send')}
                    >
                      {remaining
                        ? pick(`Resend in ${remaining}s`, `${remaining} 秒后重发`)
                        : pick('Resend code', '重新发送')}
                    </Button>
                  </div>
                  <p className='mt-2 text-[13px] text-muted-foreground'>
                    {pick(
                      'Confirming invalidates your old authenticator, recovery codes and sessions. You will need to enroll a new authenticator.',
                      '确认后，原验证器、恢复码及旧会话将失效。下一步需绑定新验证器。'
                    )}
                  </p>
                </div>
              )}
              {error && (
                <p role='alert' className='text-destructive'>
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type='button'
                  variant='outline'
                  disabled={busy}
                  onClick={() => selectMode('options')}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button
                  type='submit'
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
              </DialogFooter>
            </form>
          )}
          {mode === 'options' && error && (
            <p role='alert' className='text-destructive'>
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RecoveryMethod({
  icon: Icon,
  title,
  description,
  onClick
}: {
  icon: typeof Icons.mail;
  title: string;
  description: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className='flex items-center gap-3 rounded-md border px-3 py-2.5 text-start'
    >
      <span className='grid size-9 shrink-0 place-items-center rounded-md bg-muted text-primary'>
        <Icon className='size-5' aria-hidden='true' />
      </span>
      <span className='grid min-w-0 gap-1'>
        <span className='font-medium'>{title}</span>
        <span className='text-xs break-all text-muted-foreground'>{description}</span>
      </span>
      {onClick && <Icons.chevronRight className='ms-auto size-4' aria-hidden='true' />}
    </Tag>
  );
}
