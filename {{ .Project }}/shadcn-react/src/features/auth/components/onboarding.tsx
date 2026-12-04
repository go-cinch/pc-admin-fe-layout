'use client';

import { useEffect, useState } from 'react';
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
import { AuthCodeInput } from './auth-code-input';
import { cn } from '@/lib/utils';

export function Onboarding({
  kind,
  onComplete,
  onCancel
}: {
  kind: 'totp' | 'email';
  onComplete?: () => Promise<void>;
  onCancel?: () => void;
}) {
  const auth = useAuth();
  const { pick } = useLocale();
  const [email, setEmail] = useState('');
  const [emailCodeStage, setEmailCodeStage] = useState(false);
  const [bindingBusy, setBindingBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordRequired, setPasswordRequired] = useState<boolean>();
  const [uri, setUri] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState<string[]>([]);
  const [copied, setCopied] = useState<'secret' | 'recovery'>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(kind === 'totp');
  const [retry, setRetry] = useState(0);
  const autoEnroll = !onComplete;
  const inlineBinding = kind === 'email' && Boolean(onCancel);
  useEffect(() => {
    if (kind !== 'totp') return;
    let active = true;
    request<{ requirements: { password_required: boolean } }>(
      '/status?purpose=totp_enrollment&f=requirements'
    )
      .then(async ({ requirements }) => {
        if (!active) return;
        setPasswordRequired(requirements.password_required);
        if (autoEnroll && !requirements.password_required) {
          const next = await request<{ uri: string; secret: string }>('/totp/setup', {
            method: 'POST',
            body: '{}'
          });
          if (!active) return;
          setUri(next.uri);
          setSecret(next.secret);
        }
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, [kind, retry, autoEnroll]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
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
      className={cn(
        'grid gap-4',
        inlineBinding && 'min-[481px]:grid-cols-[minmax(0,1fr)_auto] min-[481px]:gap-x-2.5'
      )}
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
              disabled={busy || bindingBusy}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setEmailCodeStage(false);
              }}
            />
          </div>
          <EmailVerification
            key={email}
            kind='bind'
            email={email}
            disabled={busy}
            inlineBinding={inlineBinding}
            onCancel={onCancel}
            identifierInputId='bind-email'
            onCodeStageChange={setEmailCodeStage}
            onBusyChange={setBindingBusy}
            onConfirm={async (verification_id, verification_code) => {
              const body = await encryptCredential('email_bind', {
                email: email.trim(),
                browser_uuid: browserID(),
                verification_id,
                verification_code
              });
              acceptSession(
                await request<LoginResult>('/email/bind', {
                  method: 'POST',
                  body: JSON.stringify(body)
                })
              );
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
          <Button
            type='button'
            variant='outline'
            className='h-10'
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
          <Button
            className='h-11'
            data-testid='totp-save-recovery'
            onClick={() => void (onComplete ? onComplete() : auth.synchronize())}
          >
            {pick('Saved', '已保存')}
          </Button>
        </>
      ) : (
        <form
          data-testid='totp-enrollment'
          aria-busy={busy || initializing}
          className='grid gap-4'
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || initializing || passwordRequired === undefined) return;
            void run(async () => {
              if (!secret) {
                const credential = passwordRequired
                  ? await encryptCredential('totp_setup', { password })
                  : {};
                const result = await request<{ secret: string; uri: string }>('/totp/setup', {
                  method: 'POST',
                  body: JSON.stringify(credential)
                });
                setSecret(result.secret);
                setUri(result.uri);
                setPassword('');
              } else {
                const result = await request<LoginResult & { recovery_codes: string[] }>(
                  '/totp/confirm',
                  { method: 'POST', body: JSON.stringify({ verification_code: code }) }
                );
                acceptSession(result);
                setRecovery(result.recovery_codes);
                setSecret('');
                setUri('');
                setCode('');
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
                onChange={(e) => setPassword(e.target.value)}
              />
            </>
          )}
          {secret && (
            <>
              <div className='totp-qr-frame mx-auto rounded-md border bg-white p-3'>
                <QRCodeSVG
                  value={uri}
                  size={184}
                  title={pick('Authenticator setup QR code', '验证器绑定二维码')}
                />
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
                required
                disabled={busy}
                value={code}
                onChange={setCode}
              />
            </>
          )}
          <Button
            type='submit'
            className='h-11'
            disabled={
              busy ||
              initializing ||
              passwordRequired === undefined ||
              Boolean(secret && code.length !== 6)
            }
          >
            {secret
              ? pick('Confirm binding', '确认绑定')
              : error && !passwordRequired
                ? pick('Retry', '重试')
                : pick('Set up authenticator', '设置验证器')}
          </Button>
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
          disabled={busy || bindingBusy || initializing}
          onClick={() =>
            void run(async () => {
              await skipStep(kind);
              await auth.synchronize(kind !== 'email');
            })
          }
        >
          {pick('Skip', '跳过')}
        </Button>
      )}
      {!onComplete && (
        <Button
          variant='ghost'
          className='justify-self-center text-xs text-muted-foreground'
          disabled={busy || bindingBusy}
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
