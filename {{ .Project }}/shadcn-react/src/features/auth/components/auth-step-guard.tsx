'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { GlobalLoading } from '@/components/layout/global-loading';
import { GoCinchLogo } from '@/components/go-cinch-logo';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '../auth-context';
import { accountDestination, stepPaths, type Step } from '../navigation';

export function SessionError() {
  const auth = useAuth();
  const { pick } = useLocale();
  const message =
    auth.sessionError === 'restore'
      ? pick('Unable to restore your session', '暂时无法恢复登录状态')
      : auth.sessionError;
  return (
    <main
      data-testid='session-recovery'
      className='flex min-h-screen w-full items-center justify-center bg-muted/40 px-6 py-10'
    >
      <div
        role='alert'
        className='w-full max-w-sm rounded-xl border bg-card p-6 text-center shadow-sm'
      >
        <div className='mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400'>
          <GoCinchLogo size={28} />
        </div>
        <h1 className='text-lg font-semibold tracking-tight'>
          {pick('Unable to restore your session', '暂时无法恢复登录状态')}
        </h1>
        {message && message !== pick('Unable to restore your session', '暂时无法恢复登录状态') && (
          <p className='mt-2 text-sm text-muted-foreground'>{message}</p>
        )}
        <div className='mt-6 grid gap-2.5'>
          <Button
            type='button'
            data-testid='session-retry'
            className='h-10 w-full'
            onClick={() =>
              void (auth.sessionError === 'restore' ? auth.retrySession() : auth.synchronize())
            }
          >
            <Icons.refresh className='size-4' aria-hidden='true' />
            {pick('Retry', '重试')}
          </Button>
          <Button
            type='button'
            variant='outline'
            data-testid='session-logout'
            className='h-10 w-full'
            onClick={() => void auth.signOut(false)}
          >
            {pick('Sign out', '退出登录')}
          </Button>
        </div>
      </div>
    </main>
  );
}

export function AuthStepGuard({ step, children }: { step?: Step; children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const matched = !auth.loading && !auth.synchronizing && auth.step === step && (Boolean(step) || !auth.user);
  const [rendered, setRendered] = useState(matched);
  if (matched && !rendered) setRendered(true);
  useEffect(() => {
    if (auth.loading || auth.synchronizing || auth.sessionError) return;
    const redirect = new URLSearchParams(location.search).get('redirect');
    if (auth.step && auth.step !== step) {
      router.replace(
        stepPaths[auth.step] + (redirect ? '?redirect=' + encodeURIComponent(redirect) : '')
      );
    } else if (!auth.step && auth.user) {
      const target = accountDestination(
        auth.user.permission,
        auth.user.id,
        sessionStorage,
        redirect
      );
      if (target.includes('#')) window.location.replace(target);
      else router.replace(target);
    } else if (step && !auth.step) router.replace('/auth/login');
  }, [auth.loading, auth.synchronizing, auth.sessionError, auth.step, auth.user, step, router]);
  if (auth.sessionError) return <SessionError />;
  // Once this auth page has mounted, keep it visible with button loading instead of flashing a global overlay during transitions.
  if (!rendered) return <GlobalLoading />;
  return children;
}
