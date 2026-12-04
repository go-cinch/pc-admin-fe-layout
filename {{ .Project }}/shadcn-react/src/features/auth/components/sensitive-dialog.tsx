'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '../auth-context';
import {
  emailHeaders,
  registerPrompt,
  sendSensitiveCode,
  sensitiveEmailStatus,
  type VerifiedRequest,
  type Methods
} from '../sensitive';

export function SensitiveDialog() {
  const { user, step } = useAuth(),
    { pick } = useLocale();
  const [methods, setMethods] = useState<Methods>(),
    [mode, setMode] = useState<'totp' | 'email'>('totp');
  const [code, setCode] = useState(''),
    [ticket, setTicket] = useState(''),
    [retry, setRetry] = useState(0),
    [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const pending = useRef<{
    send: VerifiedRequest;
    resolve: (response: Response) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const cancel = useCallback(() => {
    pending.current?.reject(new Error(pick('Verification cancelled', '已取消验证')));
    pending.current = null;
    setMethods(undefined);
    setCode('');
    setTicket('');
  }, [pick]);
  useEffect(() => {
    const remove = registerPrompt((next, send) => {
      if (pending.current)
        return Promise.reject(new Error(pick('Verification in progress', '验证进行中')));
      setError('');
      setCode('');
      setTicket('');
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
    sensitiveEmailStatus()
      .then((value) => {
        if (active) {
          setTicket(value.verification_id ?? '');
          setRetry(Date.now() + Math.max(0, (value.retry_at ?? 0) - value.server_time));
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [methods, mode]);
  return (
    <Dialog
      open={!!methods}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <DialogContent>
        <DialogTitle>{pick('Verify sensitive operation', '敏感操作验证')}</DialogTitle>
        <form
          className='grid gap-4'
          onSubmit={async (e) => {
            e.preventDefault();
            const request = pending.current;
            if (!request || busy) return;
            setBusy(true);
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
                  request.reject(err instanceof Error ? err : new Error(String(err)));
                }
                return;
              }
              if (pending.current !== request) return;
              if (!response.ok && (response.status === 400 || response.status === 403)) {
                const result = await response
                  .clone()
                  .json()
                  .catch(() => ({}));
                if (
                  ['AUTH_VERIFICATION_INVALID', 'AUTH_EMAIL_CODE_INVALID'].includes(
                    result.error_code
                  )
                ) {
                  setError(
                    result.msg || result.message || pick('Invalid verification code', '验证码无效')
                  );
                  setCode('');
                  return;
                }
              }
              pending.current = null;
              setMethods(undefined);
              setCode('');
              setTicket('');
              request.resolve(response);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {methods?.email && methods.totp && (
            <div className='flex gap-2'>
              {(['totp', 'email'] as const).map((m) => (
                <Button
                  key={m}
                  type='button'
                  variant={mode === m ? 'default' : 'outline'}
                  onClick={() => {
                    setMode(m);
                    setCode('');
                  }}
                >
                  {m === 'totp' ? pick('Authenticator', '验证器') : pick('Email', '邮箱')}
                </Button>
              ))}
            </div>
          )}
          {mode === 'email' && (
            <>
              <span>{methods?.address}</span>
              <Button
                type='button'
                variant='outline'
                disabled={busy || retry > now}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  const owner = pending.current;
                  try {
                    const result = await sendSensitiveCode();
                    if (owner === pending.current) {
                      setTicket(result.verification_id ?? '');
                      setRetry(
                        Date.now() + Math.max(0, (result.retry_at ?? 0) - result.server_time)
                      );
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
                            ? detail
                            : await sensitiveEmailStatus();
                        if (owner === pending.current) {
                          setNow(Date.now());
                          setRetry(
                            Date.now() +
                              Math.max(0, (value.retry_at ?? 0) - (value.server_time ?? 0))
                          );
                        }
                      } catch (statusError) {
                        setError((statusError as Error).message);
                      }
                    } else setError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {retry > now
                  ? Math.ceil((retry - now) / 1000) + 's'
                  : pick('Confirm and send code', '确认发送验证码')}
              </Button>
            </>
          )}
          <Label htmlFor='sensitive-otp'>{pick('Verification code', '验证码')}</Label>
          <Input
            id='sensitive-otp'
            name='verification_code'
            autoComplete='one-time-code'
            inputMode='numeric'
            required
            pattern='[0-9]{6}'
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          {error && (
            <p role='alert' className='text-destructive'>
              {error}
            </p>
          )}
          <Button
            data-testid='sensitive-cancel'
            type='button'
            disabled={busy}
            variant='outline'
            onClick={cancel}
          >
            {pick('Cancel', '取消')}
          </Button>
          <Button
            type='submit'
            disabled={busy || code.length !== 6 || (mode === 'email' && !ticket)}
          >
            {pick('Verify and continue', '验证并继续')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
