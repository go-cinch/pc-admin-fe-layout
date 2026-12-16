'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AuthShell } from '@/features/auth/components/sign-in-view';
import { loadOptions } from '@/features/auth/public-options';
import {
  confirmEmailUnlinkApi,
  inspectEmailUnlinkApi,
  type EmailUnlinkInspectResult
} from '@/features/auth/verification';
import { useLocale } from '@/features/i18n/locale-context';
import { usePreferences } from '@/features/preferences/context';

type PageState = 'active' | 'done' | 'loading' | 'retry' | 'unavailable';

interface UnlinkReceipt {
  account?: string;
  email?: string;
  status: 'done' | 'unavailable';
}

function readReceipt(): UnlinkReceipt | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = window.history.state?.emailUnlinkResult;
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<UnlinkReceipt>;
  if (candidate.status === 'done' || candidate.status === 'unavailable') {
    return candidate as UnlinkReceipt;
  }
  return undefined;
}

function errorCode(cause: unknown): string {
  return (cause as { data?: { error_code?: string } })?.data?.error_code ?? '';
}

export default function ConfirmUnlinkPage() {
  const { pick, applyRemoteLocale } = useLocale();
  const { applyRemoteUI } = usePreferences();
  const router = useRouter();

  const [state, setState] = useState<PageState>('loading');
  const [details, setDetails] = useState<EmailUnlinkInspectResult>();
  const [doneInfo, setDoneInfo] = useState<{ account: string; email: string }>();
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const tokenRef = useRef('');
  const aliveRef = useRef(true);
  const startedRef = useRef(false);

  const recordReceipt = useCallback((receipt: UnlinkReceipt) => {
    tokenRef.current = '';
    setState(receipt.status);
    if (receipt.status === 'done' && receipt.account && receipt.email) {
      setDoneInfo({ account: receipt.account, email: receipt.email });
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        { ...window.history.state, emailUnlinkResult: receipt },
        '',
        window.location.pathname + window.location.search
      );
    }
  }, []);

  const syncRemoteAppearance = useCallback(
    (result: EmailUnlinkInspectResult) => {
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
        if (receipt.account && receipt.email) {
          setDoneInfo({ account: receipt.account, email: receipt.email });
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
      const result = await inspectEmailUnlinkApi(token);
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
    };
  }, [inspect, router]);

  const submit = async () => {
    if (submitting || !tokenRef.current) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await confirmEmailUnlinkApi(tokenRef.current);
      if (!aliveRef.current) return;
      if (res.already_confirmed) {
        recordReceipt({ status: 'unavailable' });
        return;
      }
      recordReceipt({
        account: details?.account,
        email: details?.email,
        status: 'done'
      });
    } catch (err) {
      if (!aliveRef.current) return;
      if (errorCode(err) === 'AUTH_UNLINK_INVALID') {
        recordReceipt({ status: 'unavailable' });
        return;
      }
      setSubmitError(err instanceof Error ? err.message : pick('Request failed', '请求失败'));
    } finally {
      if (aliveRef.current) setSubmitting(false);
    }
  };

  const accountInitial = (details?.account?.trim().charAt(0) || '?').toUpperCase();

  return (
    <AuthShell contentClassName='max-w-[400px]'>
      <section className='w-full' aria-busy={state === 'loading'}>
        {state === 'loading' ? (
          <div className='space-y-4' data-testid='unbind-loading'>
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
              {pick('Unlink email', '解绑邮箱')}
            </h1>
            <p className='mb-6 text-sm text-muted-foreground'>
              {pick(
                'Review the account details below and confirm to unlink this email',
                '请核对以下账号信息，确认后将解除邮箱绑定'
              )}
            </p>

            <div className='mb-6 rounded-[10px] border bg-card p-4' data-testid='unbind-summary'>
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
                  {pick('Unlink confirmation', '解绑确认')}
                </span>
              </div>

              <div className='flex flex-col gap-2'>
                <div className='flex items-center justify-between gap-3 rounded-lg bg-muted/45 px-2.5 py-2 text-[13px]'>
                  <span className='shrink-0 text-xs text-muted-foreground'>
                    {pick('Current email', '当前邮箱')}
                  </span>
                  <span className='text-right font-mono text-[13px] font-medium text-foreground wrap-anywhere'>
                    {details.email}
                  </span>
                </div>
                <div className='-my-1 text-center text-xs text-muted-foreground' aria-hidden='true'>
                  ↓
                </div>
                <div className='flex items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[13px]'>
                  <span className='shrink-0 text-xs font-medium text-amber-600 dark:text-amber-400'>
                    {pick('After unlinking', '解绑后')}
                  </span>
                  <span className='text-right text-[13px] font-semibold text-foreground'>
                    {pick('No linked email', '未绑定邮箱')}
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

            <Button
              type='button'
              data-testid='unbind-confirm'
              className='mt-1 h-11 w-full rounded-lg'
              disabled={submitting}
              onClick={() => void submit()}
            >
              {submitting && (
                <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />
              )}
              {pick('Confirm unlinking', '确认解绑')}
            </Button>

            <p className='mt-3.5 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground'>
              <Icons.info className='mt-0.5 size-3.5 shrink-0 opacity-85' aria-hidden='true' />
              <span>
                {pick(
                  'After confirming, this email can no longer be used to sign in or verify your identity.',
                  '确认后，此邮箱将无法用于登录或身份验证。'
                )}
              </span>
            </p>
          </div>
        ) : state === 'done' ? (
          <div className='py-3 text-center' data-testid='unbind-done'>
            <div
              aria-hidden='true'
              className='mx-auto mb-4 grid size-14 place-items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-500'
            >
              <Icons.check className='size-6' />
            </div>
            <h1 className='mb-2 text-xl font-semibold'>{pick('Email unlinked', '邮箱已解绑')}</h1>
            <p className='mb-5 text-sm leading-relaxed text-muted-foreground'>
              {pick(
                'This email can no longer be used to sign in or verify your identity.',
                '此邮箱无法再用于登录或身份验证。'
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
                    {pick('Unlinked email', '已解绑邮箱')}
                  </span>
                  <span className='font-mono font-medium wrap-anywhere'>{doneInfo.email}</span>
                </div>
              </div>
            )}
            <Button
              type='button'
              data-testid='unbind-sign-in'
              className='h-11 w-full rounded-lg'
              onClick={() => router.replace('/auth/login')}
            >
              {pick('Sign in', '前往登录')}
            </Button>
          </div>
        ) : (
          <div className='py-3 text-center' data-testid='unbind-unavailable'>
            <div
              aria-hidden='true'
              className='mx-auto mb-4 grid size-14 place-items-center rounded-full border border-amber-500/25 bg-amber-500/10 text-amber-500'
            >
              <Icons.warning className='size-6' />
            </div>
            <h1 className='mb-2 text-xl font-semibold'>
              {state === 'retry'
                ? loadError || pick('Request failed', '请求失败')
                : pick('This link has already been used or expired', '该链接已使用或已过期')}
            </h1>
            <div className='mt-5 flex flex-col gap-2.5'>
              {state === 'retry' && (
                <Button
                  type='button'
                  variant='outline'
                  data-testid='unbind-retry'
                  className='h-11 w-full rounded-lg'
                  onClick={() => void inspect()}
                >
                  {pick('Retry', '重试')}
                </Button>
              )}
              <Button
                type='button'
                data-testid='unbind-sign-in'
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
