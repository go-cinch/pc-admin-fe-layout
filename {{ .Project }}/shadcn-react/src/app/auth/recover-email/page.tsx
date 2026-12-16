'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { AuthShell } from '@/features/auth/components/sign-in-view';
import {
  AuthPasswordInput,
  PasswordStrength
} from '@/features/auth/components/auth-password-input';
import { loadOptions } from '@/features/auth/public-options';
import { isValidPassword } from '@/features/auth/validation';
import {
  confirmEmailRecoveryApi,
  inspectEmailRecoveryApi,
  type EmailRecoveryInspectResult
} from '@/features/auth/verification';
import { useLocale } from '@/features/i18n/locale-context';
import { usePreferences } from '@/features/preferences/context';
import { cn } from '@/lib/utils';

type PageState = 'active' | 'done' | 'loading' | 'retry' | 'unavailable';

interface RecoveryReceipt {
  account?: string;
  restoredEmail?: string;
  status: 'done' | 'unavailable';
}

function readReceipt(): RecoveryReceipt | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = window.history.state?.emailRecoveryResult;
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<RecoveryReceipt>;
  if (candidate.status === 'done' || candidate.status === 'unavailable') {
    return candidate as RecoveryReceipt;
  }
  return undefined;
}

function errorCode(cause: unknown): string {
  return (cause as { data?: { error_code?: string } })?.data?.error_code ?? '';
}

export default function RecoverEmailPage() {
  const { pick, applyRemoteLocale } = useLocale();
  const { applyRemoteUI } = usePreferences();
  const router = useRouter();
  const errorId = useId();

  const [state, setState] = useState<PageState>('loading');
  const [details, setDetails] = useState<EmailRecoveryInspectResult>();
  const [doneInfo, setDoneInfo] = useState<{ account: string; restoredEmail: string }>();
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');

  const tokenRef = useRef('');
  const aliveRef = useRef(true);
  const startedRef = useRef(false);

  const recordReceipt = useCallback((receipt: RecoveryReceipt) => {
    tokenRef.current = '';
    setState(receipt.status);
    if (receipt.status === 'done' && receipt.account && receipt.restoredEmail) {
      setDoneInfo({ account: receipt.account, restoredEmail: receipt.restoredEmail });
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        { ...window.history.state, emailRecoveryResult: receipt },
        '',
        window.location.pathname + window.location.search
      );
    }
  }, []);

  const syncRemoteAppearance = useCallback(
    (result: EmailRecoveryInspectResult) => {
      const remoteUI = result.ui_preferences?.shadcn_pc;
      if (remoteUI) applyRemoteUI(remoteUI);
      if (result.language) applyRemoteLocale(result.language);
    },
    [applyRemoteLocale, applyRemoteUI]
  );

  const inspect = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) {
      const receipt = readReceipt();
      if (receipt?.status === 'done') {
        if (receipt.account && receipt.restoredEmail) {
          setDoneInfo({ account: receipt.account, restoredEmail: receipt.restoredEmail });
        }
        setState('done');
        return;
      }
      setState('unavailable');
      return;
    }
    setLoadError('');
    setState('loading');
    try {
      const result = await inspectEmailRecoveryApi(token);
      if (!aliveRef.current) return;
      syncRemoteAppearance(result);
      setDetails(result);
      if (result.status === 'active') {
        setState('active');
        return;
      }
      recordReceipt({ status: 'unavailable' });
    } catch (err) {
      if (!aliveRef.current) return;
      setLoadError(err instanceof Error ? err.message : pick('Request failed', '请求失败'));
      setState('retry');
    }
  }, [pick, recordReceipt, syncRemoteAppearance]);

  useEffect(() => {
    aliveRef.current = true;
    if (startedRef.current) {
      return () => {
        aliveRef.current = false;
      };
    }
    startedRef.current = true;

    const hashToken =
      typeof window !== 'undefined'
        ? (new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '')
        : '';
    if (hashToken) {
      tokenRef.current = hashToken;
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search
      );
    }

    void (async () => {
      const options = await loadOptions().catch(() => null);
      if (!aliveRef.current) return;
      if (options && options.email_enabled !== true) {
        router.replace('/auth/login');
        return;
      }
      await inspect();
    })();

    return () => {
      aliveRef.current = false;
      setNewPassword('');
      setConfirmPassword('');
    };
  }, [inspect, router]);

  const validateNewPassword = (value: string) => {
    if (!isValidPassword(value)) {
      const message = pick('Password is required', '请输入密码');
      setNewPasswordError(message);
      return false;
    }
    setNewPasswordError('');
    return true;
  };

  const validateConfirmPassword = (value: string, target: string) => {
    if (!value || value !== target) {
      const message = pick('The passwords do not match', '两次输入的密码不一致');
      setConfirmPasswordError(message);
      return false;
    }
    setConfirmPasswordError('');
    return true;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || !tokenRef.current) return;
    const okNew = validateNewPassword(newPassword);
    const okConfirm = validateConfirmPassword(confirmPassword, newPassword);
    if (!okNew || !okConfirm) return;

    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await confirmEmailRecoveryApi({
        new_password: newPassword,
        token: tokenRef.current
      });
      if (!aliveRef.current) return;
      setNewPassword('');
      setConfirmPassword('');
      recordReceipt({
        account: res.account,
        restoredEmail: res.restored_email,
        status: 'done'
      });
    } catch (err) {
      if (!aliveRef.current) return;
      const code = errorCode(err);
      if (code === 'AUTH_EMAIL_RECOVERY_INVALID') {
        recordReceipt({ status: 'unavailable' });
        return;
      }
      if (code === 'AUTH_EMAIL_RECOVERY_CONFLICT') {
        setSubmitError(
          pick(
            'This email is currently in use by another account. Contact an administrator.',
            '原邮箱已被其他账号占用，请联系管理员。'
          )
        );
        return;
      }
      if (code === 'AUTH_EMAIL_RECOVERY_ACCOUNT_UNAVAILABLE') {
        setSubmitError(
          pick(
            'This account is currently unavailable for email recovery. Contact an administrator.',
            '当前账号状态暂不可执行恢复，请联系管理员。'
          )
        );
        return;
      }
      setSubmitError(err instanceof Error ? err.message : pick('Request failed', '请求失败'));
    } finally {
      if (aliveRef.current) setSubmitting(false);
    }
  };

  const accountInitial = (details?.account?.trim().charAt(0) || '?').toUpperCase();
  const actionLabel =
    details?.action === 'unbind'
      ? pick('Email unlink', '解绑回滚')
      : pick('Email change', '换绑回滚');
  const isUnbind = details?.action === 'unbind' || !details?.current_email;

  return (
    <AuthShell contentClassName='max-w-[400px]'>
      <section className='w-full' aria-busy={state === 'loading'}>
        {state === 'loading' ? (
          <div className='space-y-4' data-testid='recover-loading'>
            <div className='space-y-2'>
              <Skeleton className='h-8 w-1/2' />
              <Skeleton className='h-4 w-3/4' />
            </div>
            <div className='space-y-3 rounded-xl border bg-card p-4'>
              <div className='flex items-center gap-3'>
                <Skeleton className='size-8 rounded-full' />
                <Skeleton className='h-4 w-28' />
              </div>
              <Skeleton className='h-9 w-full rounded-lg' />
              <Skeleton className='h-9 w-full rounded-lg' />
            </div>
            <Skeleton className='h-11 w-full rounded-lg' />
          </div>
        ) : state === 'active' && details ? (
          <div>
            <h1 className='mb-2 text-[28px] leading-[1.3] font-semibold tracking-[-0.02em]'>
              {pick('Restore email', '恢复邮箱')}
            </h1>
            <p className='mb-6 text-sm text-muted-foreground'>
              {pick('Set a new password to complete email recovery', '设置新密码以完成邮箱恢复')}
            </p>

            <div
              className='mb-6 rounded-[10px] border bg-card p-4'
              data-testid='recover-summary'
            >
              <div className='mb-3.5 flex items-center justify-between gap-3 border-b pb-3'>
                <div className='flex min-w-0 items-center gap-2.5'>
                  <span
                    aria-hidden='true'
                    className='grid size-[30px] shrink-0 place-items-center rounded-full bg-primary/15 text-[13px] font-semibold text-primary'
                  >
                    {accountInitial}
                  </span>
                  <div className='flex min-w-0 flex-col'>
                    <span className='text-[11px] leading-[1.3] text-muted-foreground'>
                      {pick('Account', '账号')}
                    </span>
                    <span className='text-sm font-semibold wrap-anywhere'>{details.account}</span>
                  </div>
                </div>
                <span className='shrink-0 rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground'>
                  {actionLabel}
                </span>
              </div>

              <div className='flex flex-col gap-2'>
                <div className='flex items-center justify-between gap-3 rounded-lg bg-muted/45 px-2.5 py-2 text-[13px] text-muted-foreground'>
                  <span className='shrink-0 text-xs'>{pick('Current email', '当前邮箱')}</span>
                  <span
                    className={cn(
                      'text-right font-mono text-[13px] font-medium wrap-anywhere',
                      isUnbind ? 'italic' : 'line-through decoration-muted-foreground/45'
                    )}
                  >
                    {isUnbind ? pick('Unlinked', '已解绑') : details.current_email}
                  </span>
                </div>
                <div className='-my-1 text-center text-xs text-muted-foreground' aria-hidden='true'>
                  ↓
                </div>
                <div className='flex items-center justify-between gap-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 text-[13px]'>
                  <span className='shrink-0 text-xs font-medium text-emerald-600 dark:text-emerald-400'>
                    {pick('Restore to', '恢复为')}
                  </span>
                  <span className='text-right font-mono text-[13px] font-semibold text-foreground wrap-anywhere'>
                    {details.restore_email}
                  </span>
                </div>
              </div>
            </div>

            {submitError && (
              <div
                role='alert'
                className='mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive'
              >
                <Icons.warning className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                <span>{submitError}</span>
              </div>
            )}

            <form className='recover-form space-y-4' noValidate onSubmit={handleSubmit}>
              <div className='space-y-2'>
                <Label htmlFor='recover-new-password' className='font-normal'>
                  {pick('New password', '新密码')}
                </Label>
                <AuthPasswordInput
                  id='recover-new-password'
                  name='newPassword'
                  className='h-11'
                  autoComplete='new-password'
                  placeholder={pick('New password', '新密码')}
                  disabled={submitting}
                  aria-invalid={Boolean(newPasswordError)}
                  aria-describedby={newPasswordError ? `${errorId}-newPassword` : undefined}
                  value={newPassword}
                  onChange={(e) => {
                    const next = e.target.value;
                    setNewPassword(next);
                    if (newPasswordError) validateNewPassword(next);
                    if (confirmPasswordError && confirmPassword) {
                      validateConfirmPassword(confirmPassword, next);
                    }
                  }}
                  onBlur={() => validateNewPassword(newPassword)}
                />
                {newPasswordError && (
                  <p
                    id={`${errorId}-newPassword`}
                    role='alert'
                    className='text-xs text-destructive'
                  >
                    {newPasswordError}
                  </p>
                )}
                {newPassword && <PasswordStrength password={newPassword} />}
              </div>

              <div className='space-y-2'>
                <Label htmlFor='recover-confirm-password' className='font-normal'>
                  {pick('Confirm password', '确认密码')}
                </Label>
                <AuthPasswordInput
                  id='recover-confirm-password'
                  name='confirmPassword'
                  className='h-11'
                  autoComplete='new-password'
                  placeholder={pick('Confirm password', '确认密码')}
                  disabled={submitting}
                  aria-invalid={Boolean(confirmPasswordError)}
                  aria-describedby={confirmPasswordError ? `${errorId}-confirmPassword` : undefined}
                  value={confirmPassword}
                  onChange={(e) => {
                    const next = e.target.value;
                    setConfirmPassword(next);
                    if (confirmPasswordError) validateConfirmPassword(next, newPassword);
                  }}
                  onBlur={() => validateConfirmPassword(confirmPassword, newPassword)}
                />
                {confirmPasswordError && (
                  <p
                    id={`${errorId}-confirmPassword`}
                    role='alert'
                    className='text-xs text-destructive'
                  >
                    {confirmPasswordError}
                  </p>
                )}
              </div>

              <Button
                type='submit'
                data-testid='recover-confirm'
                className='mt-1 h-11 w-full rounded-lg'
                disabled={submitting}
              >
                {submitting && (
                  <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
                )}
                {pick('Confirm recovery', '确认恢复')}
              </Button>

              <p className='mt-3.5 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground'>
                <Icons.info className='mt-0.5 size-3.5 shrink-0 opacity-85' aria-hidden='true' />
                <span>
                  {pick(
                    'All sessions will be signed out and authenticators will be cleared.',
                    '确认后将下线全部设备、清除验证器。'
                  )}
                </span>
              </p>
            </form>
          </div>
        ) : state === 'done' ? (
          <div className='py-3 text-center' data-testid='recover-done'>
            <div
              aria-hidden='true'
              className='mx-auto mb-4 grid size-14 place-items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-500'
            >
              <Icons.check className='size-6' />
            </div>
            <h1 className='mb-2 text-xl font-semibold'>{pick('Email restored', '邮箱已恢复')}</h1>
            <p className='mb-5 text-sm leading-relaxed text-muted-foreground'>
              {pick(
                'Password reset and all previous sessions signed out. Sign in with your new password.',
                '密码已重置，所有旧登录会话已下线，请使用新密码登录。'
              )}
            </p>
            {doneInfo && (
              <div className='mb-5 flex flex-col gap-2 rounded-[10px] border bg-card px-3.5 py-3 text-left text-[13px]'>
                <div className='flex justify-between gap-3'>
                  <span className='text-muted-foreground'>{pick('Account', '账号')}</span>
                  <span className='font-mono font-medium wrap-anywhere'>{doneInfo.account}</span>
                </div>
                <div className='flex justify-between gap-3'>
                  <span className='text-muted-foreground'>
                    {pick('Restored email', '已恢复邮箱')}
                  </span>
                  <span className='font-mono font-medium wrap-anywhere'>
                    {doneInfo.restoredEmail}
                  </span>
                </div>
              </div>
            )}
            <Button
              type='button'
              className='h-11 w-full rounded-lg'
              onClick={() => router.replace('/auth/login')}
            >
              {pick('Sign in', '前往登录')}
            </Button>
          </div>
        ) : (
          <div className='py-3 text-center' data-testid='recover-unavailable'>
            <div
              aria-hidden='true'
              className='mx-auto mb-4 grid size-14 place-items-center rounded-full border border-amber-500/25 bg-amber-500/10 text-amber-500'
            >
              <Icons.warning className='size-6' />
            </div>
            <h1 className='mb-2 text-xl font-semibold'>
              {state === 'retry'
                ? loadError || pick('Request failed', '请求失败')
                : pick(
                    'This recovery link has already been used or expired',
                    '该链接已使用或已过期'
                  )}
            </h1>
            <div className='mt-5 flex flex-col gap-2.5'>
              {state === 'retry' && (
                <Button
                  type='button'
                  variant='outline'
                  data-testid='recover-retry'
                  className='h-11 w-full rounded-lg'
                  onClick={() => void inspect()}
                >
                  {pick('Retry', '重试')}
                </Button>
              )}
              <Button
                type='button'
                className='h-11 w-full rounded-lg'
                onClick={() => router.replace('/auth/login')}
              >
                {pick('Sign in', '前往登录')}
              </Button>
            </div>
          </div>
        )}
      </section>
    </AuthShell>
  );
}
