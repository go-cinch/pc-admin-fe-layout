'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useLocale } from '@/features/i18n/locale-context';
import { acceptSession } from '@/features/auth/api';
import { emailRetryDeadline } from '@/features/auth/email-cooldown';
import { sendSensitiveCode, sensitiveEmailStatus } from '@/features/auth/sensitive';
import {
  changeEmail,
  getEmailChangeStatus,
  sendChangeEmailCode,
  verifyEmailChange,
  type EmailChangeStatus,
  type EmailChangeVerifyProof,
  type EmailTicket
} from '@/features/auth/verification';
import {
  AuthCodeInput,
  verificationErrorCode,
  waitVerificationSuccessCue
} from '@/features/auth/components/auth-code-input';
import { AuthPasswordInput } from '@/features/auth/components/auth-password-input';
import { SecurityMethodCard } from '@/features/auth/components/security-method-card';

type Step1Mode = 'choose' | 'old_email' | 'totp' | 'password';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function maskAddress(address: string) {
  const trimmed = address.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 1) return '';
  return `${trimmed.slice(0, Math.min(2, at))}***${trimmed.slice(at)}`;
}

export function EmailChangeDialog({
  email,
  masked,
  disabled = false,
  onComplete
}: {
  email: string;
  masked: string;
  disabled?: boolean;
  onComplete: () => Promise<void>;
}) {
  const { pick } = useLocale();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendingOld, setSendingOld] = useState(false);
  const [sendingNew, setSendingNew] = useState(false);
  const [status, setStatus] = useState<EmailChangeStatus>();
  const [step, setStep] = useState<1 | 2>(1);
  const [step1Mode, setStep1Mode] = useState<Step1Mode>('choose');
  const [changeToken, setChangeToken] = useState('');

  // Step 1
  const [oldEmailCode, setOldEmailCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [password, setPassword] = useState('');
  const [step1Error, setStep1Error] = useState('');
  const [step1CodeFailures, setStep1CodeFailures] = useState(0);
  const [step1CodeVerified, setStep1CodeVerified] = useState(false);
  const [expiredNotice, setExpiredNotice] = useState('');

  // Clocks
  const [oldTicket, setOldTicket] = useState('');
  const [oldRetryAt, setOldRetryAt] = useState(0);
  const [oldExpiresAt, setOldExpiresAt] = useState(0);

  // Step 2
  const [step2Stage, setStep2Stage] = useState<'address' | 'code'>('address');
  const [newEmail, setNewEmail] = useState('');
  const [newEmailError, setNewEmailError] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newCodeError, setNewCodeError] = useState('');
  const [newCodeFailures, setNewCodeFailures] = useState(0);
  const [newCodeVerified, setNewCodeVerified] = useState(false);

  const [newTicket, setNewTicket] = useState('');
  const [newRetryAt, setNewRetryAt] = useState(0);
  const [newExpiresAt, setNewExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now);

  const cueAbort = useRef<AbortController | null>(null);
  const loadSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadSeq.current++;
      cueAbort.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [open]);

  const modalBusy = busy || sendingOld || sendingNew;
  const displayMasked = status?.address || masked;
  const fallbackMode: 'password' | 'totp' =
    status?.fallback === 'totp' || status?.totp ? 'totp' : 'password';

  const hasOldTicket = Boolean(oldTicket);
  const oldCodeExpired = Boolean(hasOldTicket && oldExpiresAt > 0 && oldExpiresAt <= now);
  const oldRemaining = oldRetryAt > now ? Math.ceil((oldRetryAt - now) / 1000) : 0;

  const trimmedNewEmail = newEmail.trim().toLowerCase();
  const newEmailValid = EMAIL_PATTERN.test(trimmedNewEmail);
  const isSameAsCurrent = trimmedNewEmail === email.trim().toLowerCase();
  const hasNewTicket = Boolean(newTicket);
  const newCodeExpired = Boolean(hasNewTicket && newExpiresAt > 0 && newExpiresAt <= now);
  const newRemaining = newRetryAt > now ? Math.ceil((newRetryAt - now) / 1000) : 0;
  const canEnterNewCode = hasNewTicket && !newCodeExpired && !modalBusy;
  const newMaskedPreview = newEmailValid ? maskAddress(trimmedNewEmail) : '—';

  const applyOldTicket = useCallback((state: EmailTicket) => {
    const current = Date.now();
    setNow(current);
    setOldRetryAt(current + Math.max(0, (state.retry_at ?? 0) - state.server_time));
    if (state.verification_id && (!state.expired_at || state.expired_at > state.server_time)) {
      setOldTicket(state.verification_id);
      setOldExpiresAt(
        state.expired_at ? current + Math.max(0, state.expired_at - state.server_time) : 0
      );
    } else {
      setOldTicket('');
      setOldExpiresAt(0);
    }
  }, []);

  const applyNewTicket = useCallback((state: EmailTicket) => {
    const current = Date.now();
    setNow(current);
    setNewRetryAt(current + Math.max(0, (state.retry_at ?? 0) - state.server_time));
    if (state.verification_id && (!state.expired_at || state.expired_at > state.server_time)) {
      setNewTicket(state.verification_id);
      setNewExpiresAt(
        state.expired_at ? current + Math.max(0, state.expired_at - state.server_time) : 0
      );
    } else {
      setNewTicket('');
      setNewExpiresAt(0);
    }
  }, []);

  const resetState = useCallback(() => {
    cueAbort.current?.abort();
    setStatus(undefined);
    setStep(1);
    setStep1Mode('choose');
    setStep2Stage('address');
    setChangeToken('');
    setOldEmailCode('');
    setTotpCode('');
    setPassword('');
    setStep1Error('');
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setExpiredNotice('');
    setOldTicket('');
    setOldRetryAt(0);
    setOldExpiresAt(0);
    setNewEmail('');
    setNewEmailError('');
    setNewCode('');
    setNewCodeError('');
    setNewCodeFailures(0);
    setNewCodeVerified(false);
    setNewTicket('');
    setNewRetryAt(0);
    setNewExpiresAt(0);
  }, []);

  const close = () => {
    if (modalBusy) return;
    setOpen(false);
    resetState();
  };

  const load = useCallback(async () => {
    const req = ++loadSeq.current;
    setLoading(true);
    setExpiredNotice('');
    try {
      const result = await getEmailChangeStatus();
      if (!mounted.current || req !== loadSeq.current) return;
      setStatus(result);
      applyNewTicket(result.email_code);
      setStep(1);
      setStep1Mode('choose');
    } catch (err) {
      if (!mounted.current || req !== loadSeq.current) return;
      toast.error(err instanceof Error ? err.message : pick('Request failed', '请求失败'));
    } finally {
      if (mounted.current && req === loadSeq.current) setLoading(false);
    }
  }, [applyNewTicket, pick]);

  const start = () => {
    resetState();
    setOpen(true);
    void load();
  };

  const handleExpiredToken = () => {
    setChangeToken('');
    setNewTicket('');
    setNewExpiresAt(0);
    setStep2Stage('address');
    setNewCode('');
    setStep(1);
    setStep1Mode('choose');
    setExpiredNotice(pick('Verification expired. Verify again.', '身份验证已过期，请重新验证'));
  };

  const selectStep1Mode = async (mode: Step1Mode) => {
    setStep1Error('');
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setExpiredNotice('');
    if (mode === 'totp' && status && status.grant_expired_at > status.server_time) {
      if (modalBusy) return;
      setBusy(true);
      try {
        const verified = await verifyEmailChange({ mode: 'grant' });
        if (!mounted.current) return;
        setChangeToken(verified.change_token);
        setStep(2);
        return;
      } catch {
        if (!mounted.current) return;
        setStatus((prev) => (prev ? { ...prev, grant_expired_at: 0 } : prev));
      } finally {
        if (mounted.current) setBusy(false);
      }
    }
    setStep1Mode(mode);
    if (mode === 'old_email') {
      try {
        const cooldown = await sensitiveEmailStatus();
        if (mounted.current) applyOldTicket(cooldown);
      } catch {
        /* Optional cooldown prefetch. */
      }
    }
  };

  const sendOldCode = async () => {
    if (modalBusy || oldRemaining > 0) return;
    setSendingOld(true);
    setStep1Error('');
    try {
      const res = await sendSensitiveCode();
      if (!mounted.current) return;
      applyOldTicket(res);
      setOldEmailCode('');
      setStep1CodeFailures(0);
    } catch (err) {
      if (!mounted.current) return;
      const failure = err as Error & {
        data?: { error_code?: string; retry_at?: number; server_time?: number };
      };
      const current = Date.now();
      const deadline = failure.data ? emailRetryDeadline(failure.data, current) : undefined;
      if (deadline !== undefined) {
        setNow(current);
        setOldRetryAt(deadline);
      } else {
        setStep1Error(failure.message || pick('Request failed', '请求失败'));
      }
    } finally {
      if (mounted.current) setSendingOld(false);
    }
  };

  const mapStep1Error = (err: unknown) => {
    const code = verificationErrorCode(err);
    if (code === 'AUTH_EMAIL_CHANGE_THROTTLED')
      return pick('Too many password attempts. Try again later.', '密码尝试次数过多，请稍后再试');
    if (code === 'AUTH_INCORRECT_PASSWORD')
      return pick('Current password is incorrect', '当前密码不正确');
    if (code === 'AUTH_EMAIL_CODE_INVALID' || code === 'AUTH_VERIFICATION_INVALID')
      return pick('Incorrect verification code', '验证码不正确');
    return err instanceof Error ? err.message : pick('Request failed', '请求失败');
  };

  const submitStep1 = async () => {
    if (modalBusy) return;
    setStep1Error('');
    let proof: EmailChangeVerifyProof;
    if (step1Mode === 'old_email') {
      if (!oldTicket || oldCodeExpired) {
        setStep1Error(pick('Verification code expired', '验证码已过期'));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      if (!/^\d{6}$/.test(oldEmailCode)) {
        setStep1Error(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      proof = {
        mode: 'email',
        verification_id: oldTicket,
        verification_code: oldEmailCode
      };
    } else if (step1Mode === 'totp') {
      if (!/^\d{6}$/.test(totpCode)) {
        setStep1Error(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      proof = { mode: 'totp', verification_code: totpCode };
    } else if (step1Mode === 'password') {
      if (!password.trim()) {
        setStep1Error(pick('Current password is required', '请输入当前密码'));
        return;
      }
      proof = { mode: 'password', password };
    } else {
      return;
    }

    setBusy(true);
    try {
      const verified = await verifyEmailChange(proof);
      if (!mounted.current) return;
      setChangeToken(verified.change_token);
      if (proof.mode === 'email' || proof.mode === 'totp') {
        setStep1CodeVerified(true);
        const controller = new AbortController();
        cueAbort.current = controller;
        await waitVerificationSuccessCue(controller.signal);
        if (!mounted.current || controller.signal.aborted) return;
      }
      setStep1CodeVerified(false);
      setPassword('');
      setOldEmailCode('');
      setTotpCode('');
      setStep(2);
    } catch (err) {
      if (!mounted.current) return;
      setStep1Error(mapStep1Error(err));
      if (step1Mode === 'old_email' || step1Mode === 'totp') {
        setStep1CodeFailures((n) => n + 1);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const sendNewCode = async () => {
    if (modalBusy || newRemaining > 0) return;
    if (!newEmailValid) {
      setNewEmailError(pick('Enter a valid email address', '请输入有效的邮箱地址'));
      return;
    }
    if (isSameAsCurrent) {
      setNewEmailError(
        pick('New email must differ from your current email', '新邮箱不能与当前已绑定邮箱相同')
      );
      return;
    }
    setSendingNew(true);
    setNewEmailError('');
    setNewCodeError('');
    try {
      const res = await sendChangeEmailCode(changeToken, trimmedNewEmail);
      if (!mounted.current) return;
      applyNewTicket(res);
      setNewCode('');
      setNewCodeFailures(0);
      setStep2Stage('code');
    } catch (err) {
      if (!mounted.current) return;
      const code = verificationErrorCode(err);
      if (code === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
        handleExpiredToken();
        return;
      }
      const failure = err as Error & {
        data?: { retry_at?: number; server_time?: number };
      };
      const current = Date.now();
      const deadline = failure.data ? emailRetryDeadline(failure.data, current) : undefined;
      if (deadline !== undefined) {
        setNow(current);
        setNewRetryAt(deadline);
      } else if (code === 'AUTH_EMAIL_SAME') {
        setNewEmailError(
          pick('New email must differ from your current email', '新邮箱不能与当前已绑定邮箱相同')
        );
      } else {
        setNewEmailError(failure.message || pick('Request failed', '请求失败'));
      }
    } finally {
      if (mounted.current) setSendingNew(false);
    }
  };

  const confirmChange = async () => {
    if (modalBusy) return;
    if (!newTicket || newCodeExpired) {
      setNewCodeError(pick('Verification code expired', '验证码已过期'));
      setNewCodeFailures((n) => n + 1);
      return;
    }
    if (!/^\d{6}$/.test(newCode)) {
      setNewCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
      setNewCodeFailures((n) => n + 1);
      return;
    }
    setBusy(true);
    setNewCodeError('');
    try {
      const result = await changeEmail({
        change_token: changeToken,
        email: trimmedNewEmail,
        verification_code: newCode,
        verification_id: newTicket
      });
      acceptSession(result);
      if (!mounted.current) return;
      setNewCodeVerified(true);
      const controller = new AbortController();
      cueAbort.current = controller;
      await waitVerificationSuccessCue(controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      await onComplete();
      if (!mounted.current) return;
      setOpen(false);
      resetState();
      toast.success(pick('Email updated', '邮箱已更换'));
    } catch (err) {
      if (!mounted.current) return;
      if (verificationErrorCode(err) === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
        handleExpiredToken();
        return;
      }
      setNewCodeError(
        verificationErrorCode(err) === 'AUTH_EMAIL_CODE_INVALID'
          ? pick('Incorrect verification code', '验证码不正确')
          : err instanceof Error
            ? err.message
            : pick('Request failed', '请求失败')
      );
      setNewCodeFailures((n) => n + 1);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const backFromStep1Detail = () => {
    setStep1Mode('choose');
    setStep1Error('');
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setPassword('');
    setOldEmailCode('');
    setTotpCode('');
    setOldTicket('');
    setOldRetryAt(0);
    setOldExpiresAt(0);
  };

  return (
    <>
      <Button
        variant='outline'
        data-testid='profile-change-email'
        disabled={disabled}
        onClick={start}
      >
        <Icons.arrowsExchange className='size-4' aria-hidden='true' />
        {pick('Change email', '换绑邮箱')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !modalBusy) close();
        }}
      >
        <DialogContent
          className='gap-0 overflow-hidden p-0 sm:max-w-[520px]'
          showCloseButton={!modalBusy}
        >
          <div className='px-6 pt-5 pb-4 pe-12'>
            <DialogTitle className='flex items-center gap-3 text-lg leading-snug font-semibold'>
              <span
                aria-hidden='true'
                className='grid size-[38px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'
              >
                <Icons.arrowsExchange className='size-5' aria-hidden='true' />
              </span>
              {pick('Change email', '换绑邮箱')}
            </DialogTitle>
          </div>

          <div className='px-6 pb-[22px]'>
            <div
              aria-label='rebind-progress'
              className='mb-4 flex items-center gap-2.5 rounded-lg border bg-muted/45 px-3.5 py-2.5'
            >
              <div
                className={cn(
                  'flex items-center gap-2 text-[13px]',
                  step === 1 ? 'font-semibold text-foreground' : 'font-medium text-primary'
                )}
              >
                <span
                  className={cn(
                    'grid size-[22px] shrink-0 place-items-center rounded-full border text-xs font-semibold',
                    step === 1
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-primary text-primary'
                  )}
                >
                  {step === 2 ? <Icons.check className='size-3' aria-hidden='true' /> : 1}
                </span>
                <span>{pick('Verify identity', '验证当前身份')}</span>
              </div>
              <div className={cn('h-px flex-1', step === 2 ? 'bg-primary' : 'bg-border')} />
              <div
                className={cn(
                  'flex items-center gap-2 text-[13px]',
                  step === 2 ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'
                )}
              >
                <span
                  className={cn(
                    'grid size-[22px] shrink-0 place-items-center rounded-full border text-xs font-semibold',
                    step === 2
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground'
                  )}
                >
                  2
                </span>
                <span>{pick('Verify new email', '验证新邮箱')}</span>
              </div>
            </div>

            {loading || !status ? (
              <div className='grid gap-2.5' data-testid='email-change-loading' aria-busy={loading}>
                <Skeleton className='h-16 w-full rounded-lg' />
                <Skeleton className='h-16 w-full rounded-lg' />
              </div>
            ) : step === 1 ? (
              <div className='grid gap-4'>
                {expiredNotice && (
                  <div
                    role='alert'
                    className='flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300'
                  >
                    <Icons.warning className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                    <span>{expiredNotice}</span>
                  </div>
                )}

                {step1Mode === 'choose' ? (
                  <div className='flex flex-col gap-2.5'>
                    <p className='text-[13px] text-muted-foreground'>
                      {pick('Choose how to verify your identity.', '选择验证当前身份的方式。')}
                    </p>
                    {status.email && (
                      <SecurityMethodCard
                        testId='rebind-method-old-email'
                        icon={Icons.mail}
                        title={pick('Verify with current email', '通过原邮箱验证码验证')}
                        description={pick(
                          `Send a 6-digit code to ${displayMasked || '—'}`,
                          `向 ${displayMasked || '—'} 发送 6 位验证码`
                        )}
                        disabled={modalBusy}
                        onClick={() => void selectStep1Mode('old_email')}
                      />
                    )}
                    <SecurityMethodCard
                      testId={
                        fallbackMode === 'totp' ? 'rebind-method-totp' : 'rebind-method-password'
                      }
                      icon={fallbackMode === 'totp' ? Icons.shieldCheck : Icons.lock}
                      title={pick('Can’t receive email?', '无法接收邮件？')}
                      description={
                        fallbackMode === 'totp'
                          ? pick(
                              'Use the six-digit code from your linked authenticator.',
                              '使用已绑定验证器的 6 位动态码换绑。'
                            )
                          : pick(
                              'Verify your current password when no authenticator is linked.',
                              '未绑定验证器时，可验证当前登录密码继续。'
                            )
                      }
                      disabled={modalBusy}
                      onClick={() => void selectStep1Mode(fallbackMode)}
                    />
                  </div>
                ) : step1Mode === 'old_email' && !hasOldTicket ? (
                  <div>
                    <SecurityMethodCard
                      icon={Icons.mail}
                      title={pick('Verify with current email', '通过原邮箱验证码验证')}
                      description={pick(
                        `Send a code to ${displayMasked || '—'}`,
                        `向 ${displayMasked || '—'} 发送验证码`
                      )}
                    />
                    <p className='mt-3.5 flex items-start gap-2 text-[13px] leading-[21px] text-muted-foreground'>
                      <Icons.info className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                      <span>
                        {pick(
                          'We’ll send a 6-digit code to your current email before linking the new one.',
                          '我们将向原邮箱发送 6 位验证码，验证通过后即可绑定新邮箱。'
                        )}
                      </span>
                    </p>
                    {step1Error && (
                      <p role='alert' className='mt-3 text-sm text-destructive'>
                        {step1Error}
                      </p>
                    )}
                  </div>
                ) : step1Mode === 'old_email' ? (
                  <form
                    id='email-change-step1'
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitStep1();
                    }}
                  >
                    <div className='code-label-row mb-2 flex items-baseline justify-between gap-4'>
                      <Label htmlFor='change-old-code' className='text-sm font-medium'>
                        {pick('Verification code', '验证码')}
                      </Label>
                      <span className='min-w-0 text-[13px] font-medium wrap-anywhere text-muted-foreground'>
                        {displayMasked || '—'}
                      </span>
                    </div>
                    <AuthCodeInput
                      id='change-old-code'
                      autoFocus
                      disabled={modalBusy || oldCodeExpired}
                      verified={step1CodeVerified}
                      feedback={
                        step1CodeVerified
                          ? 'success'
                          : step1Error || oldCodeExpired
                            ? 'failure'
                            : 'idle'
                      }
                      animation={
                        step1CodeVerified ? 'success' : step1CodeFailures ? 'failure' : 'idle'
                      }
                      animationAttempt={step1CodeFailures}
                      aria-describedby={
                        step1Error || oldCodeExpired ? 'change-old-code-error' : undefined
                      }
                      value={oldEmailCode}
                      onChange={(next) => {
                        setOldEmailCode(next);
                        setStep1Error('');
                        setStep1CodeFailures(0);
                        setStep1CodeVerified(false);
                      }}
                    />
                    {(step1Error || oldCodeExpired) && (
                      <p id='change-old-code-error' role='alert' className='sr-only'>
                        {oldCodeExpired
                          ? pick('Verification code expired', '验证码已过期')
                          : step1Error}
                      </p>
                    )}
                    <div className='mt-2 flex justify-end'>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        data-testid='rebind-resend-old-code'
                        className='h-auto px-0'
                        disabled={modalBusy || oldRemaining > 0}
                        onClick={() => void sendOldCode()}
                      >
                        {oldRemaining > 0
                          ? pick(`Resend in ${oldRemaining}s`, `${oldRemaining} 秒后重发`)
                          : pick('Resend', '重新发送')}
                      </Button>
                    </div>
                  </form>
                ) : step1Mode === 'totp' ? (
                  <form
                    id='email-change-step1'
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitStep1();
                    }}
                  >
                    <SecurityMethodCard
                      icon={Icons.shieldCheck}
                      title={pick('Use authenticator code', '使用验证器动态码')}
                      description={pick(
                        'Enter the 6-digit code from your authenticator',
                        '输入已绑定验证器的 6 位动态码'
                      )}
                    />
                    <Label htmlFor='change-totp-code' className='mt-4 mb-2 block text-sm font-medium'>
                      {pick('Verification code', '验证码')}
                    </Label>
                    <AuthCodeInput
                      id='change-totp-code'
                      autoFocus
                      disabled={modalBusy}
                      verified={step1CodeVerified}
                      feedback={step1CodeVerified ? 'success' : step1Error ? 'failure' : 'idle'}
                      animation={
                        step1CodeVerified ? 'success' : step1CodeFailures ? 'failure' : 'idle'
                      }
                      animationAttempt={step1CodeFailures}
                      aria-describedby={step1Error ? 'change-totp-code-error' : undefined}
                      value={totpCode}
                      onChange={(next) => {
                        setTotpCode(next);
                        setStep1Error('');
                        setStep1CodeFailures(0);
                        setStep1CodeVerified(false);
                      }}
                    />
                    {step1Error && (
                      <p id='change-totp-code-error' role='alert' className='sr-only'>
                        {step1Error}
                      </p>
                    )}
                  </form>
                ) : (
                  <form
                    id='email-change-step1'
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitStep1();
                    }}
                  >
                    <SecurityMethodCard
                      icon={Icons.lock}
                      title={pick('Verify your current password', '验证当前密码')}
                      description={pick(
                        'Verify your current password when no authenticator is linked.',
                        '未绑定验证器时，可验证当前登录密码继续。'
                      )}
                    />
                    <Label
                      htmlFor='change-password-proof'
                      className='mt-4 mb-2 block text-sm font-medium'
                    >
                      {pick('Current password', '当前密码')}
                    </Label>
                    <AuthPasswordInput
                      id='change-password-proof'
                      data-testid='rebind-password-input'
                      autoComplete='current-password'
                      autoFocus
                      disabled={modalBusy}
                      aria-invalid={Boolean(step1Error)}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setStep1Error('');
                      }}
                    />
                    {step1Error && (
                      <p role='alert' className='mt-2 text-xs text-destructive'>
                        {step1Error}
                      </p>
                    )}
                  </form>
                )}
              </div>
            ) : (
              <div className='grid gap-4'>
                <div className='flex items-center gap-2.5 rounded-lg border bg-muted/45 px-3 py-2.5'>
                  <div className='min-w-0 flex-1'>
                    <div className='text-[11px] text-muted-foreground'>
                      {pick('Current email', '当前邮箱')}
                    </div>
                    <div className='truncate text-[13px] font-semibold'>{displayMasked}</div>
                  </div>
                  <Icons.chevronRight
                    className='size-4 shrink-0 text-muted-foreground'
                    aria-hidden='true'
                  />
                  <div className='min-w-0 flex-1'>
                    <div className='text-[11px] text-muted-foreground'>
                      {pick('New email', '新邮箱')}
                    </div>
                    <div
                      className={cn(
                        'truncate text-[13px] font-semibold',
                        newEmailValid ? 'text-primary' : 'text-muted-foreground'
                      )}
                    >
                      {newMaskedPreview}
                    </div>
                  </div>
                </div>

                {step2Stage === 'address' ? (
                  <form
                    id='email-change-step2'
                    className='grid gap-2'
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendNewCode();
                    }}
                  >
                    <Label htmlFor='change-new-email'>
                      {pick('New email address', '新邮箱地址')}
                    </Label>
                    <Input
                      id='change-new-email'
                      data-testid='rebind-new-email-input'
                      type='email'
                      className='h-11'
                      autoComplete='email'
                      inputMode='email'
                      autoCapitalize='none'
                      autoFocus
                      spellCheck={false}
                      placeholder='name@example.com'
                      disabled={modalBusy}
                      aria-invalid={Boolean(newEmailError)}
                      value={newEmail}
                      onChange={(e) => {
                        setNewEmail(e.target.value);
                        setNewEmailError('');
                        setNewTicket('');
                        setNewExpiresAt(0);
                        setNewCode('');
                        setNewCodeError('');
                        setNewCodeFailures(0);
                        setNewCodeVerified(false);
                      }}
                      onBlur={() => {
                        const val = newEmail.trim().toLowerCase();
                        if (!val) return;
                        if (!EMAIL_PATTERN.test(val))
                          setNewEmailError(
                            pick('Enter a valid email address', '请输入有效的邮箱地址')
                          );
                        else if (val === email.trim().toLowerCase())
                          setNewEmailError(
                            pick(
                              'New email must differ from your current email',
                              '新邮箱不能与当前已绑定邮箱相同'
                            )
                          );
                      }}
                    />
                    {newEmailError && (
                      <p role='alert' className='text-xs text-destructive'>
                        {newEmailError}
                      </p>
                    )}
                  </form>
                ) : (
                  <form
                    id='email-change-step2'
                    className='grid gap-2'
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void confirmChange();
                    }}
                  >
                    <div className='code-label-row flex min-w-0 items-center justify-between gap-2'>
                      <Label htmlFor='change-new-code' className='font-normal'>
                        {pick('Verification code', '验证码')}
                      </Label>
                      <span className='flex min-w-0 items-baseline gap-1.5 text-[13px] text-muted-foreground'>
                        <span className='shrink-0'>{pick('Account', '账号')}</span>
                        <b className='min-w-0 font-medium break-all text-foreground'>
                          {trimmedNewEmail}
                        </b>
                        <Button
                          type='button'
                          size='sm'
                          variant='link'
                          className='h-auto px-0'
                          disabled={modalBusy}
                          onClick={() => {
                            setStep2Stage('address');
                            setNewTicket('');
                            setNewExpiresAt(0);
                            setNewCode('');
                            setNewCodeError('');
                            setNewCodeFailures(0);
                            setNewCodeVerified(false);
                          }}
                        >
                          {pick('Change', '更换')}
                        </Button>
                      </span>
                    </div>
                    <AuthCodeInput
                      id='change-new-code'
                      name='email_change_code'
                      autoFocus
                      disabled={!canEnterNewCode}
                      verified={newCodeVerified}
                      feedback={
                        newCodeVerified
                          ? 'success'
                          : newCodeError || newCodeExpired
                            ? 'failure'
                            : 'idle'
                      }
                      animation={
                        newCodeVerified ? 'success' : newCodeFailures ? 'failure' : 'idle'
                      }
                      animationAttempt={newCodeFailures}
                      aria-describedby={
                        newCodeError || newCodeExpired ? 'change-new-code-error' : undefined
                      }
                      value={newCode}
                      onChange={(next) => {
                        setNewCode(next);
                        setNewCodeError('');
                        setNewCodeFailures(0);
                        setNewCodeVerified(false);
                      }}
                    />
                    {(newCodeError || newCodeExpired) && (
                      <p id='change-new-code-error' role='alert' className='sr-only'>
                        {newCodeExpired
                          ? pick('Verification code expired', '验证码已过期')
                          : newCodeError}
                      </p>
                    )}
                    <div className='flex justify-end'>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        data-testid='rebind-resend-new-code'
                        className='h-auto px-0'
                        disabled={modalBusy || newRemaining > 0}
                        onClick={() => void sendNewCode()}
                      >
                        {newRemaining > 0
                          ? pick(`Resend in ${newRemaining}s`, `${newRemaining} 秒后重发`)
                          : pick('Resend', '重新发送')}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
            {step === 1 ? (
              <>
                <Button
                  type='button'
                  variant='outline'
                  className='h-9 px-4'
                  disabled={modalBusy}
                  onClick={step1Mode !== 'choose' && status ? backFromStep1Detail : close}
                >
                  {step1Mode !== 'choose' && status
                    ? pick('Back', '返回')
                    : pick('Cancel', '取消')}
                </Button>
                {!status ? (
                  <Button
                    type='button'
                    className='h-9 px-4'
                    disabled={loading}
                    onClick={() => void load()}
                  >
                    {pick('Retry', '重试')}
                  </Button>
                ) : step1Mode === 'old_email' && !hasOldTicket ? (
                  <Button
                    type='button'
                    className='h-9 px-4'
                    data-testid='rebind-send-old-code'
                    disabled={modalBusy || oldRemaining > 0}
                    onClick={() => void sendOldCode()}
                  >
                    {oldRemaining > 0
                      ? pick(`Resend in ${oldRemaining}s`, `${oldRemaining} 秒后重发`)
                      : pick('Send code', '发送验证码')}
                  </Button>
                ) : step1Mode !== 'choose' ? (
                  <Button
                    type='submit'
                    form='email-change-step1'
                    className='h-9 px-4'
                    data-testid='rebind-verify-submit'
                    disabled={
                      modalBusy ||
                      (step1Mode === 'old_email' &&
                        (oldCodeExpired || oldEmailCode.length !== 6)) ||
                      (step1Mode === 'totp' && totpCode.length !== 6) ||
                      (step1Mode === 'password' && !password.trim())
                    }
                  >
                    {pick('Verify and continue', '验证并继续')}
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <Button
                  type='button'
                  variant='outline'
                  className='h-9 px-4'
                  disabled={modalBusy}
                  onClick={close}
                >
                  {pick('Cancel', '取消')}
                </Button>
                {step2Stage === 'address' ? (
                  <Button
                    type='submit'
                    form='email-change-step2'
                    className='h-9 px-4'
                    data-testid='rebind-send-new-code'
                    disabled={
                      modalBusy || !newEmailValid || isSameAsCurrent || newRemaining > 0
                    }
                  >
                    {newRemaining > 0
                      ? pick(`Resend in ${newRemaining}s`, `${newRemaining} 秒后重发`)
                      : pick('Next', '下一步')}
                  </Button>
                ) : (
                  <Button
                    type='submit'
                    form='email-change-step2'
                    className='h-9 px-4'
                    data-testid='rebind-confirm-submit'
                    disabled={!canEnterNewCode || newCode.length !== 6}
                  >
                    {pick('Confirm change', '确认换绑')}
                  </Button>
                )}
              </>
            )}
          </footer>
        </DialogContent>
      </Dialog>
    </>
  );
}
