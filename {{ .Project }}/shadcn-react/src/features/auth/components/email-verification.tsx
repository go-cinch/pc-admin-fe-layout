'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useLocale } from '@/features/i18n/locale-context';
import { AuthCodeInput } from './auth-code-input';
import { emailStatus, sendCode, type EmailTicket } from '../verification';
import { PointCaptchaChallenge } from './point-captcha';
import { request, type PointCaptcha } from '../api';
import { SliderCaptcha } from './slider-captcha';

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export function EmailVerification({
  kind,
  email,
  onConfirm,
  onCodeStageChange,
  onBusyChange,
  inlineBinding = false,
  onCancel,
  identifierInputId = 'username',
  disabled = false
}: {
  kind: 'login' | 'bind';
  email: string;
  disabled?: boolean;
  identifierInputId?: string;
  inlineBinding?: boolean;
  onCancel?: () => void;
  onConfirm: (ticket: string, code: string) => Promise<void>;
  onCodeStageChange?: (value: boolean) => void;
  onBusyChange?: (value: boolean) => void;
}) {
  const { pick } = useLocale();
  const [ticket, setTicket] = useState<EmailTicket>();
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [point, setPoint] = useState<PointCaptcha>();
  const [pointPassed, setPointPassed] = useState(false);
  const [pointFailed, setPointFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [codeStage, setCodeStage] = useState(false);
  const current = useRef(0);
  const received = useRef(0);
  const apply = useCallback(
    (value: EmailTicket) => {
      received.current = Date.now();
      setTicket(value);
      setRemaining(Math.max(0, Math.ceil(((value.retry_at ?? 0) - value.server_time) / 1000)));
      if (
        !inlineBinding &&
        validEmail(email) &&
        (value.verification_id || (kind === 'login' && (value.retry_at ?? 0) > value.server_time))
      ) {
        setCodeStage(true);
        onCodeStageChange?.(true);
      }
    },
    [email, inlineBinding, kind, onCodeStageChange]
  );
  useEffect(() => {
    const version = ++current.current;
    const address = validEmail(email) ? email.trim() : '';
    if (email.trim() && !address) return;
    const lookup = window.setTimeout(
      () => {
        if (version !== current.current) return;
        void emailStatus(kind, address)
          .then((value) => {
            if (version === current.current) apply(value);
          })
          .catch((error) => {
            if (version === current.current) setError(error.message);
          });
      },
      address ? 300 : 0
    );
    return () => {
      window.clearTimeout(lookup);
      ++current.current;
    };
  }, [apply, email, kind]);
  useEffect(() => {
    if (!ticket) return;
    const timer = window.setInterval(() => {
      const now = ticket.server_time + Date.now() - received.current;
      setRemaining(Math.max(0, Math.ceil(((ticket.retry_at ?? 0) - now) / 1000)));
      if (ticket.verification_id && ticket.expired_at && now >= ticket.expired_at) {
        setTicket({ ...ticket, verification_id: undefined });
        setCode('');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [ticket]);
  const run = async (action: (version: number) => Promise<void>) => {
    if (busy || disabled) return;
    if (!validEmail(email)) {
      setError(pick('Enter a valid email address', '请输入有效的邮箱地址'));
      return;
    }
    const version = ++current.current;
    setBusy(true);
    onBusyChange?.(true);
    setError('');
    setPointFailed(false);
    try {
      await action(version);
    } catch (error) {
      if (version !== current.current) return;
      const failure = error as Error & { data?: { captcha?: PointCaptcha; error_code?: string } };
      setPointPassed(false);
      setVerifying(Boolean(failure.data?.captcha));
      setPoint(failure.data?.captcha);
      if (failure.data?.error_code === 'AUTH_EMAIL_COOLDOWN') {
        try {
          const status = await emailStatus(kind, email.trim());
          if (version === current.current) apply(status);
        } catch (err) {
          if (version === current.current) setError((err as Error).message);
        }
      } else setError(failure.message);
    } finally {
      if (version === current.current) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };
  async function deliver(version: number, proof?: Record<string, unknown>) {
    const result = await sendCode(kind, email.trim(), proof);
    if (version !== current.current) return;
    apply(result);
    setCode('');
    setPoint(undefined);
    setPointPassed(false);
    setVerifying(false);
    if (inlineBinding)
      window.requestAnimationFrame(() => document.getElementById('email-code')?.focus());
  }
  const verifyCode = (value: string) => {
    if (!ticket?.verification_id) return;
    return run(async () => onConfirm(ticket.verification_id!, value));
  };
  async function send() {
    await run(async (version) => {
      if (kind === 'bind') return deliver(version);
      const response = await request<{ requirements: { captcha_required: boolean } }>(
        '/pub/status?' +
          new URLSearchParams({
            purpose: 'login',
            f: 'requirements',
            username: email.trim()
          }),
        {},
        false
      );
      if (version !== current.current) return;
      if (response.requirements.captcha_required) {
        const data = await request<{ captcha: PointCaptcha }>(
          '/pub/captcha',
          { method: 'POST', body: JSON.stringify({ username: email.trim() }) },
          false
        );
        if (version !== current.current) return;
        setPoint(data.captcha);
      } else setPoint(undefined);
      setVerifying(true);
    });
  }
  const sendButton = (
    <Button
      type='button'
      variant={inlineBinding ? 'outline' : codeStage ? 'link' : 'default'}
      className={
        inlineBinding
          ? 'h-11 self-end justify-self-start'
          : codeStage
            ? 'justify-self-end px-0'
            : 'h-11'
      }
      disabled={
        busy ||
        disabled ||
        (inlineBinding && !validEmail(email)) ||
        (remaining > 0 && (kind === 'bind' || codeStage))
      }
      onClick={() => {
        if (kind === 'login' && !codeStage && remaining > 0 && ticket) {
          setCodeStage(true);
          onCodeStageChange?.(true);
        } else void send();
      }}
    >
      {kind === 'login' && !codeStage
        ? pick('Send code', '发送验证码')
        : remaining > 0
          ? pick('Resend in ' + remaining + 's', remaining + ' 秒后重发')
          : codeStage || ticket?.verification_id
            ? pick('Resend code', '重新发送')
            : pick('Send code', '发送验证码')}
    </Button>
  );
  const changeCode = (value: string) => {
    setCode(value);
    setError('');
    if (kind === 'login' && /^\d{6}$/.test(value)) void verifyCode(value);
  };
  if (inlineBinding) {
    return (
      <>
        {sendButton}
        <div className='col-span-full grid gap-2'>
          <Label htmlFor='email-code' className='font-normal'>
            {pick('Verification code', '验证码')}
          </Label>
          <AuthCodeInput
            compact
            id='email-code'
            name='verification_code'
            disabled={disabled || busy || !ticket?.verification_id}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'profile-email-error' : undefined}
            value={code}
            onChange={changeCode}
          />
        </div>
        {error && (
          <p
            id='profile-email-error'
            role='alert'
            className='col-span-full text-sm text-destructive'
          >
            {error}
          </p>
        )}
        <div className='col-span-full flex flex-wrap gap-3'>
          <Button
            type='button'
            disabled={disabled || busy || !ticket?.verification_id || !/^\d{6}$/.test(code)}
            onClick={() => void verifyCode(code)}
          >
            {pick('Confirm binding', '确认绑定')}
          </Button>
          <Button type='button' variant='ghost' disabled={disabled || busy} onClick={onCancel}>
            {pick('Cancel', '取消')}
          </Button>
        </div>
      </>
    );
  }
  const challenge = verifying ? (
    point ? (
      <PointCaptchaChallenge
        captcha={point}
        busy={busy}
        passed={pointPassed}
        failed={pointFailed}
        onRefresh={() =>
          void run(async (version) => {
            const fresh = await request<PointCaptcha>(
              '/pub/captcha',
              { method: 'POST', body: JSON.stringify({ captcha_id: point.captcha_id }) },
              false
            );
            if (version === current.current) setPoint(fresh);
          })
        }
        onChange={(points) => {
          if (points.length !== point.target_count) return;
          void run(async (version) => {
            const proof = { captcha_id: point.captcha_id, captcha_points: points };
            const result = await request<{ verified: boolean; captcha?: PointCaptcha }>(
              '/pub/captcha/verify',
              { method: 'POST', body: JSON.stringify({ username: email.trim(), ...proof }) },
              false
            );
            if (version !== current.current) return;
            if (result.verified) {
              setPointPassed(true);
              await deliver(version, proof);
            } else {
              if (result.captcha) setPoint(result.captcha);
              setPointFailed(true);
            }
          });
        }}
      />
    ) : (
      <SliderCaptcha
        purpose='email_login'
        username={email.trim()}
        onVerified={(proof) => void run((version) => deliver(version, { slider_proof: proof }))}
      />
    )
  ) : null;
  return (
    <div className='grid gap-4'>
      {!codeStage && (challenge ?? sendButton)}
      {codeStage ? (
        <>
          <div className='flex min-w-0 items-center justify-between gap-2'>
            <Label htmlFor='email-code' className='font-normal'>
              {pick('Verification code', '验证码')}
            </Label>
            <span className='flex min-w-0 items-baseline gap-1.5 text-[13px] text-muted-foreground'>
              <span className='shrink-0'>{pick('Account', '账号')}</span>
              <b className='min-w-0 font-medium break-all text-foreground'>{email.trim()}</b>
              <Button
                type='button'
                size='sm'
                variant='link'
                className='h-auto px-0'
                aria-label={pick('Change email address', '更换邮箱')}
                disabled={busy || verifying}
                onClick={() => {
                  setCodeStage(false);
                  onCodeStageChange?.(false);
                  setCode('');
                  setError('');
                  window.requestAnimationFrame(() =>
                    document.getElementById(identifierInputId)?.focus()
                  );
                }}
              >
                {pick('Change', '更换')}
              </Button>
            </span>
          </div>
          <AuthCodeInput
            id='email-code'
            name='verification_code'
            autoFocus
            disabled={disabled || busy || verifying || !ticket?.verification_id}
            aria-invalid={Boolean(error)}
            value={code}
            onChange={changeCode}
          />
          {challenge ?? (
            <>
              {sendButton}
              <Button
                type='button'
                className='h-11'
                disabled={disabled || busy || (kind === 'login' && !ticket?.verification_id)}
                onClick={() => {
                  if (!ticket?.verification_id)
                    setError(pick('Verification code expired', '验证码已过期'));
                  else if (/^\d{6}$/.test(code)) void verifyCode(code);
                  else setError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
                }}
              >
                {kind === 'login' ? pick('Continue', '继续') : pick('Link email', '绑定邮箱')}
              </Button>
            </>
          )}
        </>
      ) : null}
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </div>
  );
}
