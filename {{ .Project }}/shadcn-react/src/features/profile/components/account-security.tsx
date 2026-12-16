'use client';
import { emailRetryDeadline } from '@/features/auth/email-cooldown';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Icons, type Icon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '@/features/auth/auth-context';
import { acceptSession, encryptCredential, request, type LoginResult } from '@/features/auth/api';
import { usePublicOptions } from '@/features/auth/public-options';
import { browserID, type EmailTicket } from '@/features/auth/verification';
import { Onboarding } from '@/features/auth/components/onboarding';
import {
  AuthCodeInput,
  isVerificationCodeError,
  restartShakeAnimation,
  waitVerificationSuccessCue
} from '@/features/auth/components/auth-code-input';
import { AuthPasswordInput } from '@/features/auth/components/auth-password-input';
import { SecurityMethodCard } from '@/features/auth/components/security-method-card';
import { adminDate } from '@/features/admin/model';
import { EmailChangeDialog } from './email-change-dialog';
import PasswordSettings from './password-settings';

type DialogMode = 'unlink' | 'test' | 'recover';
type VerificationMethods = {
  email: boolean;
  totp: boolean;
  address?: string;
  fallback?: 'enroll' | 'verification' | 'totp' | 'password';
};
type UnlinkTicket = EmailTicket & { completed?: boolean };

export function AccountSecurity() {
  const auth = useAuth(),
    options = usePublicOptions(),
    router = useRouter(),
    pathname = usePathname(),
    pageParams = useSearchParams(),
    { pick, timezone } = useLocale();

  const [emailOpen, setEmailOpen] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailFormKey, setEmailFormKey] = useState(0);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFormKey, setPasswordFormKey] = useState(0);

  const [totpOpen, setTotpOpen] = useState(false);
  const [totpStarted, setTotpStarted] = useState(false);
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpCompleting, setTotpCompleting] = useState(false);
  const [totpStage, setTotpStage] = useState<'password' | 'scan' | 'recovery'>('password');

  const [dialog, setDialog] = useState<DialogMode | undefined>();

  const [bound, setBound] = useState<boolean>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  const can = useCallback(
    (key: string) => Boolean(auth.user?.permission.profile_actions?.includes(key)),
    [auth.user?.permission.profile_actions]
  );
  const userId = auth.user?.id;
  const email = auth.user?.email || '';
  const at = email.lastIndexOf('@');
  const masked = at > 0 ? email.slice(0, Math.min(2, at)) + '***' + email.slice(at) : '';

  const bindEmail = can('bind_email');
  const canChangeEmail = can('change_email');
  const canUnlink = can('unlink_by_email') || can('unlink_by_factor') || can('unlink_by_password');
  const frozenUntil =
    (auth.user?.securityFrozenUntil ?? 0) > Date.now() ? auth.user?.securityFrozenUntil ?? 0 : 0;
  const frozenUntilText = frozenUntil ? adminDate(frozenUntil, timezone) : '';
  const frozenTooltip = frozenUntilText
    ? pick(
        `Email changes are locked until ${frozenUntilText} following a recent recovery.`,
        `邮箱变更保护期至 ${frozenUntilText}，期间不可主动换绑或解绑。`
      )
    : '';
  const passwordAction =
    can('change_password') &&
    (auth.user?.permission.permission_scope === '*' ||
      auth.user?.permission.btns.includes('admin:btn:account:profile:change-password') ||
      auth.user?.permission.entries.some((entry) =>
        entry.btns.includes('admin:btn:account:profile:change-password')
      ));

  const savingRecovery = totpStarted && totpStage === 'recovery';

  useEffect(() => {
    if (email) {
      setEmailOpen(false);
    }
  }, [email]);

  useEffect(() => {
    if (!userId || options?.totp_enabled !== true) return;
    let active = true;
    request<{ totp: { bound: boolean } }>('/info?f=totp')
      .then((result) => {
        if (active) {
          setBound(result.totp.bound);
          setError('');
        }
      })
      .catch((err) => {
        if (active) {
          setBound(undefined);
          setError(err.message);
        }
      });
    return () => {
      active = false;
    };
  }, [options?.totp_enabled, userId, revision]);

  const refreshAfterEmailUnlink = useCallback(async () => {
    const info = await auth.reload(true);
    setRevision((v) => v + 1);
    if (info.email_binding_required) {
      await auth.synchronize();
    }
  }, [auth]);

  const focusParam = pageParams.get('focus');
  const recoverParam = pageParams.get('recover');

  useEffect(() => {
    if (focusParam !== 'email' || !options?.email_enabled || !userId) return;
    if (!email && bindEmail) setEmailOpen(true);
    const next = new URLSearchParams(pageParams.toString());
    next.delete('focus');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [focusParam, options?.email_enabled, userId, email, bindEmail, pageParams, pathname, router]);

  useEffect(() => {
    if (recoverParam !== 'totp' || bound === undefined) return;
    if (bound && can('recover_totp')) setDialog('recover');
    const next = new URLSearchParams(pageParams.toString());
    next.delete('recover');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [recoverParam, bound, can, pageParams, pathname, router]);

  const finishEmail = async () => {
    await auth.reload(true);
    setEmailOpen(false);
    setEmailFormKey((v) => v + 1);
    setRevision((v) => v + 1);
  };

  const finishTotp = async () => {
    if (totpCompleting) return;
    setTotpCompleting(true);
    try {
      await auth.reload(true);
      const next = await request<{ totp: { bound: boolean } }>('/info?f=totp');
      setBound(next.totp.bound);
      setTotpOpen(false);
      setTotpStarted(false);
      setTotpStage('password');
      setRevision((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : pick('Request failed', '请求失败'));
    } finally {
      setTotpCompleting(false);
    }
  };

  const emailContent = useId();
  const passwordContent = useId();
  const totpContent = useId();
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
          open={emailOpen && !email && bindEmail}
          summary={
            email && (
              <>
                <p className='font-medium'>{masked}</p>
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
            email ? (
              (canChangeEmail || canUnlink) &&
              (frozenUntil ? (
                <TooltipProvider>
                  {canChangeEmail && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span
                            className='inline-flex cursor-not-allowed'
                            data-testid='profile-change-email-frozen'
                          />
                        }
                      >
                        <Button variant='outline' disabled>
                          <Icons.arrowsExchange className='size-4' aria-hidden='true' />
                          {pick('Change email', '换绑邮箱')}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{frozenTooltip}</TooltipContent>
                    </Tooltip>
                  )}
                  {canUnlink && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span
                            className='inline-flex cursor-not-allowed'
                            data-testid='profile-unlink-email-frozen'
                          />
                        }
                      >
                        <Button variant='outline' disabled>
                          <Icons.unlink className='size-4' aria-hidden='true' />
                          {pick('Unlink email', '解绑邮箱')}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{frozenTooltip}</TooltipContent>
                    </Tooltip>
                  )}
                </TooltipProvider>
              ) : (
                <>
                  {canChangeEmail && (
                    <EmailChangeDialog
                      email={email}
                      masked={masked}
                      onComplete={async () => {
                        await auth.reload(true);
                        setRevision((v) => v + 1);
                      }}
                    />
                  )}
                  {canUnlink && (
                    <Button variant='outline' onClick={() => setDialog('unlink')}>
                      <Icons.unlink className='size-4' aria-hidden='true' />
                      {pick('Unlink email', '解绑邮箱')}
                    </Button>
                  )}
                </>
              ))
            ) : (
              bindEmail && (
                <Button
                  variant='outline'
                  disabled={emailBusy}
                  aria-controls={emailContent}
                  aria-expanded={emailOpen}
                  onClick={() => setEmailOpen((v) => !v)}
                >
                  {emailOpen ? collapse : pick('Bind email', '绑定邮箱')}
                </Button>
              )
            )
          }
        >
          {!email && bindEmail && (
            <Onboarding
              key={`${userId}:${emailFormKey}`}
              kind='email'
              onComplete={finishEmail}
              onBusy={setEmailBusy}
              onCancel={() => {
                setEmailOpen(false);
                setEmailFormKey((v) => v + 1);
              }}
            />
          )}
        </SecuritySection>
      )}
      {passwordAction && (
        <SecuritySection
          title={pick('Change Password', '修改密码')}
          Icon={Icons.lock}
          contentId={passwordContent}
          open={passwordOpen}
          actions={
            <Button
              variant='outline'
              disabled={passwordBusy}
              aria-controls={passwordContent}
              aria-expanded={passwordOpen}
              onClick={() => setPasswordOpen((v) => !v)}
            >
              {passwordOpen ? collapse : pick('Change Password', '修改密码')}
            </Button>
          }
        >
          <>
            <p className='mb-4 flex items-start gap-2 rounded-md border p-3 text-sm'>
              <Icons.warning className='size-4 shrink-0' aria-hidden='true' />
              {pick(
                'Changing your password signs you out on all devices, including this one.',
                '修改密码会退出所有设备上的登录，包括当前设备。'
              )}
            </p>
            <PasswordSettings
              key={passwordFormKey}
              onBusy={setPasswordBusy}
              onCancel={() => {
                setPasswordOpen(false);
                setPasswordFormKey((v) => v + 1);
              }}
            />
          </>
        </SecuritySection>
      )}
      {options?.totp_enabled && (
        <SecuritySection
          testId='profile-totp'
          title={pick('Authenticator', '验证器')}
          Icon={Icons.shieldCheck}
          contentId={totpContent}
          open={totpOpen && (bound === false || savingRecovery)}
          status={
            bound === undefined && !savingRecovery ? (
              !error ? (
                <Skeleton className='h-5 w-16 rounded-full' aria-hidden='true' />
              ) : undefined
            ) : (
              pick(bound || savingRecovery ? 'Bound' : 'Not bound', bound || savingRecovery ? '已绑定' : '未绑定')
            )
          }
          busy={bound === undefined && !error}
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
            ) : undefined
          }
          actions={
            bound === undefined && !error ? (
              <Skeleton className='h-8 w-28' aria-hidden='true' />
            ) : bound && !savingRecovery ? (
              <>
                {can('test_totp') && (
                  <Button
                    data-testid='totp-test'
                    variant='outline'
                    onClick={() => setDialog('test')}
                  >
                    {pick('Test authenticator', '测试验证器')}
                  </Button>
                )}
                {can('recover_totp') && (
                  <Button
                    data-testid='totp-restart-recovery'
                    variant='outline'
                    onClick={() => setDialog('recover')}
                  >
                    {pick('Recover authenticator', '恢复验证器')}
                  </Button>
                )}
              </>
            ) : (
              bound === false &&
              !savingRecovery &&
              can('enroll_totp') && (
                <Button
                  variant='outline'
                  disabled={totpBusy}
                  aria-controls={totpContent}
                  aria-expanded={totpOpen}
                  onClick={() => {
                    if (!totpOpen) setTotpStarted(true);
                    setTotpOpen((v) => !v);
                  }}
                >
                  {totpOpen ? collapse : pick('Bind authenticator', '绑定验证器')}
                </Button>
              )
            )
          }
        >
          {totpStarted && can('enroll_totp') && (
            <Onboarding
              kind='totp'
              completing={totpCompleting}
              onComplete={finishTotp}
              onBusy={setTotpBusy}
              onStage={setTotpStage}
              onCancel={() => {
                setTotpOpen(false);
                setTotpStarted(false);
                setTotpStage('password');
              }}
            />
          )}
        </SecuritySection>
      )}
      {options && !options.email_enabled && !options.totp_enabled && !passwordAction && (
        <p className='p-6 text-sm text-muted-foreground'>
          {pick('No security settings available', '没有可用的安全设置')}
        </p>
      )}
      {dialog && (
        <FactorDialog
          key={dialog}
          mode={dialog}
          masked={masked}
          allowRecoverEmail={can('recover_totp_by_email')}
          allowUnlinkEmail={can('unlink_by_email')}
          allowUnlinkFactor={can('unlink_by_factor')}
          allowUnlinkPassword={can('unlink_by_password')}
          close={() => setDialog(undefined)}
          onUnlinkMailSent={() => {
            setDialog(undefined);
            toast.success(
              pick(
                'Unlink confirmation email sent. Please check your current email.',
                '解绑确认邮件已发送，请查收原邮箱。'
              )
            );
          }}
          finish={async () => {
            if (dialog === 'recover') {
              setDialog(undefined);
              await auth.synchronize();
            } else if (dialog === 'unlink') {
              setDialog(undefined);
              toast.success(pick('Email unlinked', '邮箱已解绑'));
              await refreshAfterEmailUnlink();
            } else {
              setDialog(undefined);
            }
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
  open = false,
  children,
  testId,
  busy
}: {
  title: string;
  Icon: Icon;
  status?: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  contentId: string;
  open?: boolean;
  children?: ReactNode;
  testId?: string;
  busy?: boolean;
}) {
  return (
    <section
      className='px-5 py-5 min-[761px]:px-[26px] min-[761px]:py-6'
      data-testid={testId}
      aria-busy={busy || undefined}
    >
      <div className='flex flex-wrap items-start gap-3'>
        <span className='grid size-[34px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'>
          <Icon className='size-[18px]' aria-hidden='true' />
        </span>
        <div className='min-w-32 flex-1 pt-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h3 className='text-[15px] font-semibold'>{title}</h3>
            {typeof status === 'string' ? <Badge variant='outline'>{status}</Badge> : status}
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
        className={cn('max-w-[440px]', open && 'mt-5 min-[761px]:ms-[46px]')}
        hidden={!open}
      >
        {children}
      </div>
    </section>
  );
}

function FactorDialog({
  mode,
  masked,
  allowRecoverEmail,
  allowUnlinkEmail,
  allowUnlinkFactor,
  allowUnlinkPassword,
  close,
  onUnlinkMailSent,
  finish
}: {
  mode: DialogMode;
  masked: string;
  allowRecoverEmail: boolean;
  allowUnlinkEmail: boolean;
  allowUnlinkFactor: boolean;
  allowUnlinkPassword: boolean;
  close: () => void;
  onUnlinkMailSent: () => void;
  finish: () => Promise<void>;
}) {
  const { pick } = useLocale();
  const [methods, setMethods] = useState<VerificationMethods>();
  const [methodsLoading, setMethodsLoading] = useState(mode !== 'test');
  const [methodsFailed, setMethodsFailed] = useState(false);
  const [methodsRetry, setMethodsRetry] = useState(0);

  const [unlinkStep, setUnlinkStep] = useState<'method' | 'email' | 'identity'>('method');
  const [recoverStep, setRecoverStep] = useState<'choose' | 'recovery' | 'send' | 'code'>('choose');

  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeFailures, setCodeFailures] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);
  const recoveryControlRef = useRef<HTMLDivElement>(null);
  const cueAbort = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const purpose = mode === 'unlink' ? 'email_unbind' : 'totp_recovery';

  useEffect(() => () => cueAbort.current?.abort(), []);

  useEffect(() => {
    if (mode === 'recover' && recoverStep === 'recovery' && codeFailures >= 2) {
      restartShakeAnimation(recoveryControlRef.current);
    }
  }, [mode, recoverStep, codeFailures]);

  const updateTicket = useCallback((status: EmailTicket) => {
    const current = Date.now();
    setNow(current);
    setRetryAt(current + Math.max(0, (status.retry_at ?? 0) - status.server_time));
    if (status.verification_id && (!status.expired_at || status.expired_at > status.server_time)) {
      setTicket(status.verification_id);
      setExpiresAt(
        status.expired_at ? current + Math.max(0, status.expired_at - status.server_time) : 0
      );
    } else {
      setTicket('');
      setExpiresAt(0);
    }
  }, []);

  useEffect(() => {
    if (mode === 'test') return;
    let active = true;
    setMethodsLoading(true);
    setMethodsFailed(false);
    setError('');
    request<{
      methods: VerificationMethods;
      email_code?: Omit<EmailTicket, 'server_time'>;
      server_time?: number;
    }>(
      '/status?' +
        new URLSearchParams({
          purpose,
          f: mode === 'unlink' ? 'methods,email_code' : 'methods',
          ...(mode === 'unlink' ? { browser_uuid: browserID() } : {})
        })
    )
      .then((result) => {
        if (!active) return;
        setMethods(result.methods);
        if (mode === 'unlink' && result.email_code && result.server_time !== undefined) {
          updateTicket({ ...result.email_code, server_time: result.server_time });
        }
      })
      .catch((err) => {
        if (active) {
          setMethodsFailed(true);
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) setMethodsLoading(false);
      });
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [mode, purpose, methodsRetry, updateTicket]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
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

  const ticketExpired = Boolean(ticket && expiresAt > 0 && expiresAt <= now);
  const unlinkFallback =
    methods?.fallback === 'password'
      ? 'password'
      : methods?.fallback === 'enroll'
        ? 'enroll'
        : 'totp';
  const canUseFallback =
    unlinkFallback === 'password' ? allowUnlinkPassword : allowUnlinkFactor;

  const title =
    mode === 'test'
      ? pick('Test authenticator', '测试验证器')
      : mode === 'unlink'
        ? pick('Unlink email', '解绑邮箱')
        : recoverStep === 'recovery'
          ? pick('Use a recovery code', '使用恢复码')
          : recoverStep === 'send' || recoverStep === 'code'
            ? pick('Reset authenticator by email', '通过邮箱重置验证器')
            : pick('Recover authenticator', '恢复验证器');

  const openRecoverEmail = async () => {
    setError('');
    setCodeError('');
    setCodeFailures(0);
    setCode('');
    if (ticket && !ticketExpired) {
      setRecoverStep('code');
      return;
    }
    setRecoverStep('send');
    await run(async () => {
      const params = new URLSearchParams({
        purpose: 'totp_recovery',
        f: 'email_code',
        browser_uuid: browserID()
      });
      const value = await request<{ email_code: EmailTicket; server_time: number }>(
        '/status?' + params
      );
      updateTicket({ ...value.email_code, server_time: value.server_time });
    });
  };

  const unlinkFallbackHint =
    unlinkFallback === 'password'
      ? pick('Verify your current password to unlink.', '验证当前密码后解绑。')
      : unlinkFallback === 'enroll'
        ? pick(
            'Bind an authenticator before unlinking your email.',
            '请先绑定验证器后再解绑邮箱。'
          )
        : pick(
            'Use the six-digit code from your linked authenticator.',
            '使用已绑定验证器生成的 6 位验证码。'
          );

  const FallbackIcon = unlinkFallback === 'password' ? Icons.lock : Icons.shieldCheck;

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
    >
      <DialogContent
        className={cn(
          'gap-0 overflow-hidden p-0',
          mode === 'test' ? 'sm:max-w-[448px]' : 'sm:max-w-[492px]'
        )}
        showCloseButton={!busy}
      >
        <div className='px-6 pt-5 pb-4 pe-12'>
          <DialogTitle className='flex items-center gap-3 text-lg leading-snug font-semibold'>
            {mode === 'unlink' && (
              <span
                aria-hidden='true'
                className='grid size-[38px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'
              >
                <Icons.unlink className='size-5' aria-hidden='true' />
              </span>
            )}
            {mode === 'recover' && (
              <span
                aria-hidden='true'
                className='grid size-[34px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'
              >
                <Icons.shieldCheck className='size-5' aria-hidden='true' />
              </span>
            )}
            {title}
          </DialogTitle>
        </div>

        {mode === 'test' && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (success) {
                close();
                return;
              }
              if (!/^\d{6}$/.test(code)) {
                setError('');
                setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
                setCodeFailures((n) => n + 1);
                return;
              }
              setCodeError('');
              void run(async () => {
                try {
                  const result = await request<{ verified: boolean }>('/totp/test', {
                    method: 'POST',
                    body: JSON.stringify({ verification_code: code })
                  });
                  if (result?.verified !== true) {
                    setCodeError(pick('Invalid verification code', '验证码无效'));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                  setCodeFailures(0);
                  setSuccess(true);
                } catch (err) {
                  if (isVerificationCodeError(err)) {
                    setCodeError(err instanceof Error ? err.message : String(err));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                  throw err;
                }
              });
            }}
          >
            <div className='px-6 pb-[22px]'>
              <div
                aria-hidden='true'
                className={cn(
                  'mx-auto mt-2 mb-[30px] grid size-[76px] place-items-center rounded-full transition-colors',
                  success
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'bg-primary/10 text-primary'
                )}
              >
                <Icons.shieldCheck className='size-9' aria-hidden='true' />
              </div>
              <Label htmlFor='unlink-proof' className='mb-2.5 block text-sm font-medium'>
                {pick('Verification code', '验证码')}
              </Label>
              <AuthCodeInput
                id='unlink-proof'
                name='verification_code'
                autoFocus
                disabled={busy || success}
                verified={success}
                feedback={codeError ? 'failure' : success ? 'success' : 'idle'}
                animation={codeFailures ? 'failure' : success ? 'success' : 'idle'}
                animationAttempt={codeFailures}
                aria-describedby={codeError ? 'test-code-error' : undefined}
                value={code}
                onChange={(value) => {
                  setCode(value);
                  setError('');
                  setCodeError('');
                  setCodeFailures(0);
                  setSuccess(false);
                }}
              />
              {success && (
                <p role='status' className='sr-only'>
                  {pick('Verification successful', '验证成功')}
                </p>
              )}
              {codeError && (
                <p id='test-code-error' role='alert' className='sr-only'>
                  {codeError}
                </p>
              )}
              {error && (
                <p role='alert' className='mt-3 text-sm text-destructive'>
                  {error}
                </p>
              )}
            </div>
            <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-4'>
              {!success && (
                <Button
                  type='button'
                  variant='outline'
                  className='h-9 px-4'
                  disabled={busy}
                  onClick={close}
                >
                  {pick('Cancel', '取消')}
                </Button>
              )}
              <Button type='submit' className='h-9 min-w-[96px] px-4' disabled={busy}>
                {success ? pick('Done', '完成') : pick('Verify', '验证')}
              </Button>
            </footer>
          </form>
        )}

        {mode === 'unlink' &&
          (methodsLoading && !methods ? (
            <>
              <div className='px-6 pb-[22px]' aria-busy='true'>
                <div className='flex min-h-[68px] items-center gap-3 rounded-lg border px-3.5 py-3'>
                  <span
                    aria-hidden='true'
                    className='grid size-[38px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary'
                  >
                    <Icons.mail className='size-[18px]' aria-hidden='true' />
                  </span>
                  <div className='min-w-0 flex-1'>
                    <div className='text-sm font-semibold'>{pick('Send to', '收件邮箱')}</div>
                    {masked ? (
                      <div className='mt-0.5 text-[13px] text-muted-foreground'>{masked}</div>
                    ) : (
                      <Skeleton className='mt-1 h-3.5 w-32' aria-hidden='true' />
                    )}
                  </div>
                </div>
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button type='button' variant='outline' className='h-9 px-4' onClick={close}>
                  {pick('Cancel', '取消')}
                </Button>
              </footer>
            </>
          ) : !methods ? (
            <>
              <div className='px-6 pb-[22px]'>
                {error && (
                  <p role='alert' className='text-sm text-destructive'>
                    {error}
                  </p>
                )}
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button type='button' variant='outline' className='h-9 px-4' onClick={close}>
                  {pick('Cancel', '取消')}
                </Button>
                <Button
                  type='button'
                  className='h-9 px-4'
                  onClick={() => setMethodsRetry((v) => v + 1)}
                >
                  {pick('Retry', '重试')}
                </Button>
              </footer>
            </>
          ) : unlinkStep === 'method' ? (
            <>
              <div className='flex flex-col gap-2.5 px-6 pb-[22px]'>
                <p className='text-[13px] text-muted-foreground'>
                  {pick('Choose how to unlink your email.', '选择解绑邮箱的方式。')}
                </p>
                {allowUnlinkEmail && (
                  <SecurityMethodCard
                    icon={Icons.mail}
                    title={pick('Confirm via current email', '通过原邮箱确认解绑')}
                    description={
                      methods.email
                        ? pick(
                            `Send a confirmation link to ${masked || '—'}`,
                            `向 ${masked || '—'} 发送确认链接`
                          )
                        : pick('Email delivery is currently unavailable.', '当前无法发送邮件。')
                    }
                    disabled={busy || !methods.email}
                    onClick={() => {
                      setError('');
                      setUnlinkStep('email');
                    }}
                  />
                )}
                {canUseFallback && (
                  <SecurityMethodCard
                    icon={FallbackIcon}
                    title={pick('Can’t receive email?', '无法接收邮件？')}
                    description={unlinkFallbackHint}
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setCodeError('');
                      setCodeFailures(0);
                      setCode('');
                      setUnlinkStep('identity');
                    }}
                  />
                )}
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button type='button' variant='outline' className='h-9 px-4' onClick={close}>
                  {pick('Cancel', '取消')}
                </Button>
              </footer>
            </>
          ) : unlinkStep === 'email' ? (
            <>
              <div className='px-6 pb-[22px]'>
                <SecurityMethodCard
                  icon={Icons.mail}
                  title={pick('Verify by email', '通过邮箱确认')}
                  description={pick(
                    `Send a confirmation link to ${masked || '—'}`,
                    `向 ${masked || '—'} 发送确认链接`
                  )}
                />
                <p className='mt-4 flex items-start gap-2 text-[13px] leading-[21px] text-muted-foreground'>
                  <Icons.info className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                  <span>
                    {pick(
                      'Open the confirmation link in your email to finish unlinking.',
                      '请打开邮件中的确认链接完成解绑。'
                    )}
                  </span>
                </p>
                {error && (
                  <p role='alert' className='mt-3 text-sm text-destructive'>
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
                  onClick={() => {
                    setError('');
                    setUnlinkStep('method');
                  }}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button
                  type='button'
                  className='h-9 px-4'
                  disabled={busy || !methods.email || retryAt > now}
                  onClick={() =>
                    void run(async () => {
                      await request<UnlinkTicket>('/email/unbind/request', {
                        method: 'POST',
                        body: JSON.stringify({ browser_uuid: browserID() })
                      });
                      onUnlinkMailSent();
                    })
                  }
                >
                  {retryAt > now
                    ? pick(
                        `Resend in ${Math.ceil((retryAt - now) / 1000)}s`,
                        `${Math.ceil((retryAt - now) / 1000)} 秒后重发`
                      )
                    : pick('Send confirmation link', '发送确认链接')}
                </Button>
              </footer>
            </>
          ) : unlinkFallback === 'enroll' ? (
            <>
              <div className='px-6 pb-[22px]'>
                <div className='flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300'>
                  <Icons.warning className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                  <span>
                    {pick(
                      'Bind an authenticator before unlinking your email.',
                      '请先绑定验证器后再解绑邮箱。'
                    )}
                  </span>
                </div>
              </div>
              <footer className='flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5'>
                <Button
                  type='button'
                  variant='outline'
                  className='h-9 px-4'
                  onClick={() => setUnlinkStep('method')}
                >
                  {pick('Back', '返回')}
                </Button>
              </footer>
            </>
          ) : (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const value = code.trim();
                if (unlinkFallback !== 'password' && !/^\d{6}$/.test(value)) {
                  setError('');
                  setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
                  setCodeFailures((n) => n + 1);
                  return;
                }
                setCodeError('');
                void run(async () => {
                  if (unlinkFallback === 'password') {
                    if (!value) {
                      setError(pick('Current password is required', '请输入当前密码'));
                      return;
                    }
                    await request('/email/unbind', {
                      method: 'POST',
                      prepareBody: () => encryptCredential('email_unbind', { password: value })
                    });
                  } else {
                    try {
                      await request('/email/unbind', {
                        method: 'POST',
                        body: '{}',
                        headers: { 'X-TOTP-Code': value }
                      });
                      setCodeVerified(true);
                      const controller = new AbortController();
                      cueAbort.current = controller;
                      await waitVerificationSuccessCue(controller.signal);
                      if (controller.signal.aborted) return;
                      setCodeVerified(false);
                    } catch (err) {
                      setCodeVerified(false);
                      if (isVerificationCodeError(err)) {
                        setCodeError(err instanceof Error ? err.message : String(err));
                        setCodeFailures((n) => n + 1);
                        return;
                      }
                      throw err;
                    }
                  }
                  setCode('');
                  setCodeFailures(0);
                  await finish();
                });
              }}
            >
              <div className='px-6 pb-[22px]'>
                <SecurityMethodCard
                  icon={FallbackIcon}
                  title={
                    unlinkFallback === 'password'
                      ? pick('Verify your current password', '验证当前密码')
                      : pick('Verify with your authenticator', '验证已绑定的验证器')
                  }
                  description={pick(
                    `After unlinking, ${masked || '—'} can no longer be used to sign in to this account.`,
                    `解绑后，${masked || '—'} 将无法用于登录此账号。`
                  )}
                />
                <Label htmlFor='unlink-proof' className='mt-4 mb-2 block text-sm font-medium'>
                  {unlinkFallback === 'password'
                    ? pick('Current password', '当前密码')
                    : pick('Verification code', '验证码')}
                </Label>
                {unlinkFallback === 'password' ? (
                  <AuthPasswordInput
                    id='unlink-proof'
                    autoComplete='current-password'
                    disabled={busy}
                    aria-invalid={Boolean(error)}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setError('');
                    }}
                  />
                ) : (
                  <>
                    <AuthCodeInput
                      id='unlink-proof'
                      name='verification_code'
                      autoFocus
                      disabled={busy || codeVerified}
                      verified={codeVerified}
                      feedback={codeVerified ? 'success' : codeError ? 'failure' : 'idle'}
                      animation={codeVerified ? 'success' : codeFailures ? 'failure' : 'idle'}
                      animationAttempt={codeFailures}
                      aria-describedby={codeError ? 'unlink-code-error' : undefined}
                      value={code}
                      onChange={(value) => {
                        setCode(value);
                        setError('');
                        setCodeError('');
                        setCodeFailures(0);
                        setCodeVerified(false);
                      }}
                    />
                    {codeError && (
                      <p id='unlink-code-error' role='alert' className='sr-only'>
                        {codeError}
                      </p>
                    )}
                  </>
                )}
                {error && (
                  <p role='alert' className='mt-3 text-sm text-destructive'>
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
                  onClick={() => {
                    setCode('');
                    setError('');
                    setCodeError('');
                    setCodeFailures(0);
                    setCodeVerified(false);
                    setUnlinkStep('method');
                  }}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button type='submit' variant='destructive' className='h-9 px-4' disabled={busy}>
                  {pick('Confirm unlinking', '确认解绑')}
                </Button>
              </footer>
            </form>
          ))}

        {mode === 'recover' &&
          (recoverStep === 'choose' ? (
            <>
              <div className='grid gap-2.5 px-6 pb-[22px]'>
                <p className='text-[13px] text-muted-foreground'>
                  {pick('Choose a recovery method', '选择恢复方式')}
                </p>
                <SecurityMethodCard
                  icon={Icons.shieldCheck}
                  title={pick('Use a recovery code', '使用恢复码')}
                  description={pick('Use one of your saved recovery codes.', '使用已保存的恢复码。')}
                  onClick={() => {
                    setError('');
                    setCodeError('');
                    setCodeFailures(0);
                    setCode('');
                    setRecoverStep('recovery');
                  }}
                />
                {methodsLoading ? (
                  <Skeleton className='h-16 w-full rounded-lg' aria-hidden='true' />
                ) : (
                  allowRecoverEmail &&
                  methods?.email &&
                  methods.address && (
                    <SecurityMethodCard
                      icon={Icons.mail}
                      title={pick('Reset authenticator by email', '通过邮箱重置验证器')}
                      description={pick(
                        `Send a code to ${methods.address}`,
                        `向 ${methods.address} 发送验证码`
                      )}
                      onClick={() => void openRecoverEmail()}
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
                <Button type='button' variant='outline' className='h-9 px-4' onClick={close}>
                  {pick('Cancel', '取消')}
                </Button>
                {methodsFailed && (
                  <Button
                    type='button'
                    data-testid='recovery-retry-methods'
                    className='h-9 px-4'
                    onClick={() => setMethodsRetry((v) => v + 1)}
                  >
                    {pick('Retry', '重试')}
                  </Button>
                )}
              </footer>
            </>
          ) : recoverStep === 'send' ? (
            <>
              <div className='px-6 pb-[22px]'>
                <SecurityMethodCard
                  icon={Icons.mail}
                  title={pick('Linked email', '已绑定邮箱')}
                  description={methods?.address ?? ''}
                />
                {error && (
                  <p role='alert' className='mt-3 text-sm text-destructive'>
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
                  onClick={() => {
                    setError('');
                    setRecoverStep('choose');
                  }}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button
                  type='button'
                  className='h-9 px-4'
                  disabled={busy || retryAt > now}
                  onClick={() =>
                    void run(async () => {
                      const result = await request<EmailTicket>('/totp/recovery/email-code', {
                        method: 'POST',
                        body: JSON.stringify({ browser_uuid: browserID() })
                      });
                      updateTicket(result);
                      setCode('');
                      setRecoverStep('code');
                    })
                  }
                >
                  {retryAt > now
                    ? pick(
                        `Resend in ${Math.ceil((retryAt - now) / 1000)}s`,
                        `${Math.ceil((retryAt - now) / 1000)} 秒后重发`
                      )
                    : pick('Confirm and send code', '确认发送验证码')}
                </Button>
              </footer>
            </>
          ) : (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const value = code.trim();
                if (recoverStep === 'code') {
                  if (!ticket || ticketExpired) {
                    setError('');
                    setCodeError(pick('Verification code expired', '验证码已过期'));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                  if (!/^\d{6}$/.test(value)) {
                    setError('');
                    setCodeError(pick('Enter all 6 digits', '请输入完整的 6 位验证码'));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                } else if (!value) {
                  setError('');
                  setCodeError(pick('Recovery code is required', '请输入恢复码'));
                  setCodeFailures((n) => n + 1);
                  return;
                }
                setCodeError('');
                void run(async () => {
                  try {
                    const result = await request<LoginResult>('/totp/recovery/confirm', {
                      method: 'POST',
                      headers: recoverStep === 'recovery' ? { 'X-Recovery-Code': value } : {},
                      body: JSON.stringify(
                        recoverStep === 'code'
                          ? {
                              browser_uuid: browserID(),
                              verification_id: ticket,
                              verification_code: value
                            }
                          : {}
                      )
                    });
                    acceptSession(result);
                    if (recoverStep === 'code') {
                      setCodeVerified(true);
                      const controller = new AbortController();
                      cueAbort.current = controller;
                      await waitVerificationSuccessCue(controller.signal);
                      if (controller.signal.aborted) return;
                      setCodeVerified(false);
                    }
                    setCode('');
                    setCodeFailures(0);
                    await finish();
                  } catch (err) {
                    if (isVerificationCodeError(err) || recoverStep === 'recovery') {
                      setCodeError(err instanceof Error ? err.message : String(err));
                      setCodeFailures((n) => n + 1);
                      return;
                    }
                    throw err;
                  }
                });
              }}
            >
              <div className='grid gap-2 px-6 pb-[22px]'>
                {recoverStep === 'recovery' ? (
                  <Label htmlFor='recovery-proof' className='text-sm font-medium'>
                    {pick('Recovery code', '恢复码')}
                  </Label>
                ) : (
                  <div className='flex items-baseline justify-between gap-4'>
                    <Label htmlFor='recovery-proof' className='shrink-0 text-sm font-medium'>
                      {pick('Verification code', '验证码')}
                    </Label>
                    {methods?.address && (
                      <span className='min-w-0 text-[13px] font-medium wrap-anywhere text-muted-foreground'>
                        {methods.address}
                      </span>
                    )}
                  </div>
                )}
                {recoverStep === 'recovery' ? (
                  <>
                    <div
                      ref={recoveryControlRef}
                      className={cn(
                        'recovery-code-control',
                        codeFailures > 0 && 'is-shaking'
                      )}
                    >
                      <Input
                        id='recovery-proof'
                        name='recovery_code'
                        className='h-[49px] font-mono'
                        autoComplete='off'
                        autoFocus
                        maxLength={128}
                        aria-invalid={Boolean(codeError)}
                        aria-describedby={codeError ? 'recovery-proof-error' : undefined}
                        disabled={busy}
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value);
                          setError('');
                          setCodeError('');
                          setCodeFailures(0);
                        }}
                      />
                    </div>
                    {codeError && (
                      <p id='recovery-proof-error' role='alert' className='sr-only'>
                        {codeError}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <AuthCodeInput
                      id='recovery-proof'
                      name='verification_code'
                      autoFocus
                      disabled={busy || codeVerified || ticketExpired}
                      verified={codeVerified}
                      feedback={
                        codeVerified ? 'success' : codeError || ticketExpired ? 'failure' : 'idle'
                      }
                      animation={codeVerified ? 'success' : codeFailures ? 'failure' : 'idle'}
                      animationAttempt={codeFailures}
                      aria-describedby={
                        codeError || ticketExpired ? 'recovery-proof-error' : undefined
                      }
                      value={code}
                      onChange={(value) => {
                        setCode(value);
                        setError('');
                        setCodeError('');
                        setCodeFailures(0);
                        setCodeVerified(false);
                      }}
                    />
                    {(codeError || ticketExpired) && (
                      <p id='recovery-proof-error' role='alert' className='sr-only'>
                        {ticketExpired
                          ? pick('Verification code expired', '验证码已过期')
                          : codeError}
                      </p>
                    )}
                    <div className='flex justify-end text-[13px]'>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        className='h-auto shrink-0 px-0'
                        disabled={busy || retryAt > now}
                        onClick={() =>
                          void run(async () => {
                            const result = await request<EmailTicket>('/totp/recovery/email-code', {
                              method: 'POST',
                              body: JSON.stringify({ browser_uuid: browserID() })
                            });
                            updateTicket(result);
                            setCode('');
                            setCodeError('');
                            setCodeFailures(0);
                            setCodeVerified(false);
                          })
                        }
                      >
                        {retryAt > now
                          ? pick(
                              `Resend in ${Math.ceil((retryAt - now) / 1000)}s`,
                              `${Math.ceil((retryAt - now) / 1000)} 秒后重发`
                            )
                          : pick('Resend', '重新发送')}
                      </Button>
                    </div>
                    <p className='mt-1 text-[13px] text-muted-foreground'>
                      {pick(
                        'Confirming invalidates your old authenticator, recovery codes and sessions. You will need to enroll a new authenticator.',
                        '确认后，原验证器、恢复码及旧会话将失效。下一步需绑定新验证器。'
                      )}
                    </p>
                  </>
                )}
                {error && (
                  <p role='alert' className='mt-2 text-sm text-destructive'>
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
                  onClick={() => {
                    setCode('');
                    setError('');
                    setCodeError('');
                    setCodeFailures(0);
                    setRecoverStep('choose');
                  }}
                >
                  {pick('Back', '返回')}
                </Button>
                <Button
                  type='submit'
                  className='h-9 px-4'
                  disabled={busy || (recoverStep === 'code' && ticketExpired)}
                >
                  {pick('Reset', '重置')}
                </Button>
              </footer>
            </form>
          ))}
      </DialogContent>
    </Dialog>
  );
}
