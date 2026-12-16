'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { Label } from '@/components/ui/label';
import { useLocale } from '@/features/i18n/locale-context';
import {
  AuthCodeInput,
  isVerificationCodeError,
  waitVerificationSuccessCue
} from './auth-code-input';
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
  disabled = false,
  sendTrigger = 0
}: {
  kind: 'login' | 'bind';
  email: string;
  disabled?: boolean;
  identifierInputId?: string;
  inlineBinding?: boolean;
  onCancel?: () => void;
  onConfirm: (ticket: string, code: string, onVerified: () => Promise<void>) => Promise<void>;
  onCodeStageChange?: (value: boolean) => void;
  onBusyChange?: (value: boolean) => void;
  sendTrigger?: number;
}) {
  const { pick } = useLocale();
  const [ticket, setTicket] = useState<EmailTicket>();
  const [expired, setExpired] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeFailures, setCodeFailures] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);
  const [point, setPoint] = useState<PointCaptcha>();
  const [pointPassed, setPointPassed] = useState(false);
  const [pointFailed, setPointFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeAction, setActiveAction] = useState<'send' | 'verify' | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [codeStage, setCodeStage] = useState(false);
  const current = useRef(0);
  const received = useRef(0);
  const apply = useCallback(
    (value: EmailTicket) => {
      received.current = Date.now();
      const isExpired = Boolean(
        value.verification_id && value.expired_at && value.expired_at <= value.server_time
      );
      setTicket(isExpired ? { ...value, verification_id: undefined } : value);
      setExpired(false);
      setRemaining(Math.max(0, Math.ceil(((value.retry_at ?? 0) - value.server_time) / 1000)));
      if (
        validEmail(email) &&
        ((value.verification_id && !isExpired) ||
          (kind === 'login' && (value.retry_at ?? 0) > value.server_time))
      ) {
        setCodeStage(true);
        onCodeStageChange?.(true);
      }
    },
    [email, kind, onCodeStageChange]
  );
  useEffect(() => {
    const version = ++current.current;
    setTicket(undefined);
    setExpired(false);
    setCode('');
    setCodeError('');
    setCodeFailures(0);
    setCodeVerified(false);
    setError('');
    setRemaining(0);
    setCodeStage(false);
    onCodeStageChange?.(false);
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
            if (version === current.current && !inlineBinding) setError(error.message);
          });
      },
      address ? 300 : 0
    );
    return () => {
      window.clearTimeout(lookup);
      ++current.current;
    };
  }, [apply, email, inlineBinding, kind, onCodeStageChange]);
  useEffect(() => {
    if (!ticket) return;
    const timer = window.setInterval(() => {
      const now = ticket.server_time + Date.now() - received.current;
      setRemaining(Math.max(0, Math.ceil(((ticket.retry_at ?? 0) - now) / 1000)));
      if (ticket.verification_id && ticket.expired_at && now >= ticket.expired_at) {
        setExpired(true);
        setCode('');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [ticket]);
  const run = async (
    action: (version: number) => Promise<void>,
    mode: 'send' | 'verify' = 'send'
  ) => {
    if (busy || disabled) return;
    if (!validEmail(email)) {
      setError(pick('Enter a valid email address', '请输入有效的邮箱地址'));
      return;
    }
    const version = ++current.current;
    setBusy(true);
    setActiveAction(mode);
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
        setActiveAction(null);
        onBusyChange?.(false);
      }
    }
  };
  async function deliver(version: number, proof?: Record<string, unknown>) {
    const previousId = ticket?.verification_id;
    let result: EmailTicket;
    try {
      result = await sendCode(kind, email.trim(), proof);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (kind !== 'bind' || (status && status !== 502 && status !== 504)) throw err;
      const recovered = await emailStatus('bind', email.trim()).catch(() => undefined);
      if (
        recovered?.verification_id &&
        recovered.verification_id !== previousId &&
        (!recovered.expired_at || recovered.expired_at > recovered.server_time)
      ) {
        result = recovered;
      } else {
        throw err;
      }
    }
    if (version !== current.current) return;
    apply(result);
    setCode('');
    setCodeError('');
    setCodeFailures(0);
    setCodeVerified(false);
    setPoint(undefined);
    setPointPassed(false);
    setVerifying(false);
    window.requestAnimationFrame(() => document.getElementById('email-code')?.focus());
  }
  const verifyCode = (value: string) => {
    if (!ticket?.verification_id || expired) {
      setCodeError(pick('Verification code expired', '验证码已过期'));
      setCodeFailures((n) => n + 1);
      return;
    }
    if (!/^\d{6}$/.test(value)) {
      setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
      setCodeFailures((n) => n + 1);
      return;
    }
    setCodeError('');
    return run(async () => {
      try {
        await onConfirm(ticket.verification_id!, value, async () => {
          setCodeVerified(true);
          const controller = new AbortController();
          cueAbort.current = controller;
          await waitVerificationSuccessCue(controller.signal);
        });
      } catch (err) {
        setCodeVerified(false);
        if (isVerificationCodeError(err)) {
          setCodeError(err instanceof Error ? err.message : String(err));
          setCodeFailures((n) => n + 1);
          return;
        }
        throw err;
      }
    }, 'verify');
  };
  const sendRef = useRef<() => void>(() => {});
  async function send() {
    if (remaining > 0 && kind === 'bind') return;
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
  sendRef.current = () => {
    void send();
  };
  const lastTrigger = useRef(sendTrigger);
  useEffect(() => {
    if (sendTrigger !== lastTrigger.current) {
      lastTrigger.current = sendTrigger;
      sendRef.current();
    }
  }, [sendTrigger]);
  const sendButton = (
    <Button
      type='button'
      variant={codeStage ? 'link' : 'default'}
      className={codeStage ? 'h-auto justify-self-end px-0' : inlineBinding ? 'h-10' : 'h-11'}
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
      {busy && activeAction === 'send' && (
        <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
      )}
      {kind === 'login' && !codeStage
        ? pick('Send code', '发送验证码')
        : remaining > 0
          ? pick('Resend in ' + remaining + 's', remaining + ' 秒后重发')
          : codeStage
            ? pick('Resend code', '重新发送')
            : kind === 'bind'
              ? pick('Next', '下一步')
              : pick('Send code', '发送验证码')}
    </Button>
  );
  const changeCode = (value: string) => {
    setCode(value);
    setCodeError('');
    setCodeFailures(0);
    setCodeVerified(false);
    setError('');
    if (kind === 'login' && /^\d{6}$/.test(value)) void verifyCode(value);
  };
  const activeCodeError = expired
    ? pick('Verification code expired', '验证码已过期')
    : codeError;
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
      {!codeStage &&
        (challenge ??
          (inlineBinding ? (
            <div className='flex flex-wrap items-center gap-3'>
              {sendButton}
              <Button
                type='button'
                variant='ghost'
                className='h-10'
                disabled={disabled || busy}
                onClick={onCancel}
              >
                {pick('Cancel', '取消')}
              </Button>
            </div>
          ) : (
            sendButton
          )))}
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
                disabled={busy || verifying || codeVerified}
                onClick={() => {
                  setCodeStage(false);
                  onCodeStageChange?.(false);
                  setCode('');
                  setCodeError('');
                  setCodeFailures(0);
                  setCodeVerified(false);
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
            disabled={
              disabled || busy || verifying || codeVerified || !ticket?.verification_id || expired
            }
            verified={codeVerified}
            feedback={codeVerified ? 'success' : activeCodeError ? 'failure' : 'idle'}
            animation={codeVerified ? 'success' : codeFailures ? 'failure' : 'idle'}
            animationAttempt={codeFailures}
            aria-describedby={activeCodeError ? 'email-code-error' : undefined}
            value={code}
            onChange={changeCode}
          />
          {activeCodeError && (
            <p id='email-code-error' role='alert' className='sr-only'>
              {activeCodeError}
            </p>
          )}
          {challenge ?? (
            <>
              {sendButton}
              {inlineBinding ? (
                <div className='flex flex-wrap items-center gap-3'>
                  <Button
                    type='button'
                    className='h-10'
                    disabled={
                      disabled ||
                      busy ||
                      codeVerified ||
                      !ticket?.verification_id ||
                      expired ||
                      !/^\d{6}$/.test(code)
                    }
                    onClick={() => void verifyCode(code)}
                  >
                    {busy && activeAction === 'verify' && (
                      <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
                    )}
                    {pick('Confirm binding', '确认绑定')}
                  </Button>
                  <Button
                    type='button'
                    variant='ghost'
                    className='h-10'
                    disabled={disabled || busy || codeVerified}
                    onClick={onCancel}
                  >
                    {pick('Cancel', '取消')}
                  </Button>
                </div>
              ) : (
                <Button
                  type='button'
                  className='h-11'
                  disabled={
                    disabled || busy || codeVerified || (kind === 'login' && !ticket?.verification_id)
                  }
                  onClick={() => void verifyCode(code)}
                >
                  {busy && activeAction === 'verify' && (
                    <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
                  )}
                  {kind === 'login' ? pick('Continue', '继续') : pick('Link email', '绑定邮箱')}
                </Button>
              )}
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
