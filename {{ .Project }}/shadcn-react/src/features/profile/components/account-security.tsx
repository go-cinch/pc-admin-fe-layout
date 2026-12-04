'use client';
import { emailRetryDeadline } from '@/features/auth/email-cooldown';

import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Icons, type Icon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '@/features/auth/auth-context';
import { acceptSession, encryptCredential, request, type LoginResult } from '@/features/auth/api';
import { usePublicOptions } from '@/features/auth/public-options';
import { browserID, type EmailTicket } from '@/features/auth/verification';
import { Onboarding } from '@/features/auth/components/onboarding';
import { adminDate } from '@/features/admin/model';
import PasswordSettings from './password-settings';

type Action = 'email' | 'totp' | 'unlink' | 'test' | 'recover' | 'password';
type VerificationMethods = {
  email: boolean;
  totp: boolean;
  address?: string;
  fallback?: 'enroll' | 'verification' | 'password';
};

export function AccountSecurity() {
  const auth = useAuth(),
    options = usePublicOptions(),
    { pick, timezone } = useLocale();
  const pageParams = useSearchParams();
  const [opened, setOpened] = useState<Action | undefined>(
      pageParams.get('action') === 'bind-email' ? 'email' : undefined
    ),
    [bound, setBound] = useState<boolean>(),
    [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const can = (key: string) => auth.user?.permission.profile_actions?.includes(key);
  const userId = auth.user?.id;
  useEffect(() => {
    if (!userId || options?.totp_enabled !== true) return;
    let active = true;
    request<{ totp: { bound: boolean } }>('/info?f=totp')
      .then((result) => {
        if (active) setBound(result.totp.bound);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [options?.totp_enabled, userId, revision]);
  const finish = async () => {
    await auth.reload(true);
    setOpened((current) => (current === opened ? undefined : current));
    setRevision((v) => v + 1);
  };
  const bindEmail = can('bind_email');
  const canUnlink = can('unlink_by_email') || can('unlink_by_factor') || can('unlink_by_password');
  const passwordAction =
    can('change_password') &&
    (auth.user?.permission.permission_scope === '*' ||
      auth.user?.permission.btns.includes('admin:btn:account:profile:change-password') ||
      auth.user?.permission.entries.some((entry) =>
        entry.btns.includes('admin:btn:account:profile:change-password')
      ));
  const email = auth.user?.email;
  const emailExpanded = opened === 'email' && !email && !!bindEmail;
  const passwordExpanded = opened === 'password';
  const totpExpanded = opened === 'totp' && bound === false;
  const emailContent = useId();
  const passwordContent = useId();
  const totpContent = useId();
  const toggle = (action: Action) =>
    setOpened((current) => (current === action ? undefined : action));
  const collapse = pick('Collapse', '收起');
  return (
    <div className='divide-y'>
      {options?.email_enabled && (
        <SecuritySection
          testId='profile-email'
          title={pick('Email binding', '邮箱绑定')}
          Icon={Icons.mail}
          status={pick(email ? 'Verified' : 'Not linked', email ? '已验证' : '未绑定')}
          contentId={emailContent}
          summary={
            email && (
              <>
                <p className='font-medium'>
                  {email.slice(0, Math.min(2, email.indexOf('@'))) +
                    '***' +
                    email.slice(email.indexOf('@'))}
                </p>
                {!!auth.user?.email_verified_at && (
                  <p>
                    {pick('Linked on ', '绑定于 ') +
                      adminDate(auth.user.email_verified_at, timezone)}
                  </p>
                )}
              </>
            )
          }
          actions={
            email
              ? canUnlink && (
                  <Button variant='outline' onClick={() => setOpened('unlink')}>
                    {pick('Unlink email', '解绑邮箱')}
                  </Button>
                )
              : bindEmail && (
                  <Button
                    variant='outline'
                    aria-controls={emailContent}
                    aria-expanded={emailExpanded}
                    onClick={() => toggle('email')}
                  >
                    {emailExpanded ? collapse : pick('Bind email', '绑定邮箱')}
                  </Button>
                )
          }
        >
          {emailExpanded && (
            <Onboarding kind='email' onComplete={finish} onCancel={() => setOpened(undefined)} />
          )}
        </SecuritySection>
      )}
      {passwordAction && (
        <SecuritySection
          title={pick('Change Password', '修改密码')}
          Icon={Icons.lock}
          contentId={passwordContent}
          actions={
            <Button
              variant='outline'
              aria-controls={passwordContent}
              aria-expanded={passwordExpanded}
              onClick={() => toggle('password')}
            >
              {passwordExpanded ? collapse : pick('Change Password', '修改密码')}
            </Button>
          }
        >
          {passwordExpanded && (
            <>
              <p className='mb-4 flex items-start gap-2 rounded-md border p-3 text-sm'>
                <Icons.warning className='size-4 shrink-0' aria-hidden='true' />
                {pick(
                  'Changing your password signs you out on all devices, including this one.',
                  '修改密码会退出所有设备上的登录，包括当前设备。'
                )}
              </p>
              <PasswordSettings onCancel={() => setOpened(undefined)} />
            </>
          )}
        </SecuritySection>
      )}
      {options?.totp_enabled && (
        <SecuritySection
          testId='profile-totp'
          title={pick('Authenticator', '验证器')}
          Icon={Icons.shieldCheck}
          contentId={totpContent}
          status={
            bound === undefined
              ? undefined
              : pick(bound ? 'Bound' : 'Not bound', bound ? '已绑定' : '未绑定')
          }
          summary={
            error ? (
              <div className='flex items-center gap-2' role='alert'>
                <span className='text-destructive'>{error}</span>
                <Button
                  size='sm'
                  variant='outline'
                  onClick={() => {
                    setError('');
                    setRevision((value) => value + 1);
                  }}
                >
                  {pick('Retry', '重试')}
                </Button>
              </div>
            ) : bound === undefined ? (
              <div className='h-4 w-40 animate-pulse rounded bg-muted' aria-busy='true' />
            ) : undefined
          }
          actions={
            bound ? (
              <>
                {can('test_totp') && (
                  <Button
                    data-testid='totp-test'
                    variant='outline'
                    onClick={() => setOpened('test')}
                  >
                    {pick('Test authenticator', '测试验证器')}
                  </Button>
                )}
                {can('recover_totp') && (
                  <Button
                    data-testid='totp-restart-recovery'
                    variant='outline'
                    onClick={() => setOpened('recover')}
                  >
                    {pick('Recover authenticator', '恢复验证器')}
                  </Button>
                )}
              </>
            ) : (
              bound === false &&
              can('enroll_totp') && (
                <Button
                  variant='outline'
                  aria-controls={totpContent}
                  aria-expanded={totpExpanded}
                  onClick={() => toggle('totp')}
                >
                  {totpExpanded ? collapse : pick('Bind authenticator', '绑定验证器')}
                </Button>
              )
            )
          }
        >
          {totpExpanded && <Onboarding kind='totp' onComplete={finish} />}
        </SecuritySection>
      )}
      {options && !options.email_enabled && !options.totp_enabled && !passwordAction && (
        <p className='p-6 text-sm text-muted-foreground'>
          {pick('No security settings available', '没有可用的安全设置')}
        </p>
      )}
      {(opened === 'unlink' || opened === 'test' || opened === 'recover') && (
        <FactorDialog
          key={opened}
          mode={opened}
          close={() => setOpened(undefined)}
          finish={async () => {
            if (opened === 'recover') await auth.synchronize();
            else await finish();
          }}
        />
      )}
    </div>
  );
}

function SecuritySection({
  title,
  Icon,
  status,
  summary,
  actions,
  contentId,
  children,
  testId
}: {
  title: string;
  Icon: Icon;
  status?: string;
  summary?: ReactNode;
  actions?: ReactNode;
  contentId: string;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <section className='px-5 py-5 min-[761px]:px-[26px] min-[761px]:py-6' data-testid={testId}>
      <div className='flex flex-wrap items-start gap-3'>
        <span className='grid size-[34px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'>
          <Icon className='size-[18px]' aria-hidden='true' />
        </span>
        <div className='min-w-32 flex-1 pt-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h3 className='text-[15px] font-semibold'>{title}</h3>
            {status && <Badge variant='outline'>{status}</Badge>}
          </div>
          {summary && (
            <div className='mt-1.5 space-y-1 text-sm text-muted-foreground wrap-anywhere'>
              {summary}
            </div>
          )}
        </div>
        {actions && <div className='ms-auto flex flex-wrap justify-end gap-2'>{actions}</div>}
      </div>
      <div
        id={contentId}
        className={cn('max-w-[440px]', children && 'mt-5 min-[761px]:ms-[46px]')}
        hidden={!children}
      >
        {children}
      </div>
    </section>
  );
}

function FactorDialog({
  mode,
  close,
  finish
}: {
  mode: 'unlink' | 'test' | 'recover';
  close: () => void;
  finish: () => Promise<void>;
}) {
  const { pick } = useLocale();
  const [recoverySelected, setRecoverySelected] = useState(false);
  const [methods, setMethods] = useState<VerificationMethods>(),
    [fallback, setFallback] = useState(false),
    [code, setCode] = useState('');
  const [ticket, setTicket] = useState(''),
    [retryAt, setRetryAt] = useState(0),
    [now, setNow] = useState(Date.now);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [success, setSuccess] = useState(false);
  const purpose = mode === 'unlink' ? 'email_unbind' : 'totp_recovery';
  const updateTicket = useCallback((status: EmailTicket) => {
    setTicket(status.verification_id ?? '');
    setNow(Date.now());
    setRetryAt(Date.now() + Math.max(0, (status.retry_at ?? 0) - status.server_time));
  }, []);
  useEffect(() => {
    if (mode === 'test') return;
    let active = true;
    request<{ methods: VerificationMethods }>(
      '/status?' + new URLSearchParams({ purpose, f: 'methods' })
    )
      .then(async ({ methods }) => {
        if (!active) return;
        setMethods(methods);
        if (!methods.email) return;
        const params = new URLSearchParams({ purpose, f: 'email_code', browser_uuid: browserID() });
        const value = await request<{ email_code: EmailTicket; server_time: number }>(
          '/status?' + params
        );
        if (active) updateTicket({ ...value.email_code, server_time: value.server_time });
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [mode, purpose, updateTicket]);
  const run = async (action: () => Promise<void>) => {
    setError('');
    setBusy(true);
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
      setBusy(false);
    }
  };
  const title =
    mode === 'test'
      ? pick('Test authenticator', '测试验证器')
      : mode === 'unlink'
        ? pick('Unlink email', '解绑邮箱')
        : pick('Recover authenticator', '恢复验证器');
  const sending = !!methods?.email && !fallback;
  const password = mode === 'unlink' && methods?.fallback === 'password';
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
    >
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {mode === 'recover' && !recoverySelected && (
          <Button
            variant='outline'
            onClick={() => {
              setFallback(true);
              setRecoverySelected(true);
              setCode('');
            }}
          >
            {pick('Use a recovery code', '使用恢复码')}
          </Button>
        )}
        {sending && (
          <>
            <span className='text-sm'>{methods.address}</span>
            <Button
              disabled={busy || retryAt > now}
              onClick={() =>
                void run(async () => {
                  const result = await request<EmailTicket>(
                    mode === 'unlink' ? '/email/unbind/request' : '/totp/recovery/email-code',
                    { method: 'POST', body: JSON.stringify({ browser_uuid: browserID() }) }
                  );
                  updateTicket(result);
                  setSent(true);
                })
              }
            >
              {retryAt > now
                ? Math.ceil((retryAt - now) / 1000) + 's'
                : pick('Send email', '发送邮件')}
            </Button>
            {mode === 'unlink' && sent && (
              <p role='status'>
                {pick('Open the confirmation link in your email.', '请打开邮件中的确认链接。')}
              </p>
            )}
            <Button
              variant='ghost'
              onClick={() => {
                setFallback(true);
                setCode('');
              }}
            >
              {pick('Can’t receive email?', '无法接收邮件？')}
            </Button>
          </>
        )}
        {mode === 'unlink' && !sending && methods?.fallback === 'enroll' ? (
          <p>{pick('Bind an authenticator to continue.', '请先绑定验证器。')}</p>
        ) : (
          (mode === 'test' || (methods && (!sending || mode === 'recover'))) && (
            <form
              className='grid gap-3'
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  if (mode === 'test') {
                    await request('/totp/test', {
                      method: 'POST',
                      body: JSON.stringify({ verification_code: code })
                    });
                    setCode('');
                    setSuccess(true);
                    return;
                  }
                  if (mode === 'unlink') {
                    const body = password
                      ? await encryptCredential('email_unbind', { password: code })
                      : {};
                    await request('/email/unbind', {
                      method: 'POST',
                      body: JSON.stringify(body),
                      headers: password ? {} : { 'X-TOTP-Code': code }
                    });
                  } else {
                    const result = await request<LoginResult>('/totp/recovery/confirm', {
                      method: 'POST',
                      headers: sending ? {} : { 'X-Recovery-Code': code },
                      body: JSON.stringify(
                        sending
                          ? {
                              browser_uuid: browserID(),
                              verification_id: ticket,
                              verification_code: code
                            }
                          : {}
                      )
                    });
                    acceptSession(result);
                  }
                  setCode('');
                  await finish();
                });
              }}
            >
              <Label htmlFor='unlink-proof'>
                {password
                  ? pick('Current password', '当前密码')
                  : mode === 'recover' && !sending
                    ? pick('Recovery code', '恢复码')
                    : pick('Verification code', '验证码')}
              </Label>
              <Input
                id='unlink-proof'
                name='verification_code'
                autoComplete={password ? 'current-password' : 'one-time-code'}
                type={password ? 'password' : 'text'}
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setSuccess(false);
                }}
              />
              <Button type='submit' disabled={busy || (mode === 'recover' && sending && !ticket)}>
                {mode === 'unlink'
                  ? pick('Confirm unlinking', '确认解绑')
                  : mode === 'recover'
                    ? pick('Reset', '重置')
                    : pick('Verify', '验证')}
              </Button>
              {success && <span role='status'>{pick('Verified', '验证成功')}</span>}
            </form>
          )
        )}
        {error && (
          <p role='alert' className='text-destructive'>
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
