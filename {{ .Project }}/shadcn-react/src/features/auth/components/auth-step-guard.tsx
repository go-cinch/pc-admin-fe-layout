'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '../auth-context';
import { accountDestination, stepPaths, type Step } from '../navigation';

export function SessionError() {
  const auth = useAuth();
  const { pick } = useLocale();
  return (
    <div className='mx-auto my-8 grid max-w-md gap-4 rounded-lg border p-6'>
      <p role='alert'>
        {auth.sessionError === 'restore'
          ? pick('Unable to restore your session', '暂时无法恢复登录状态')
          : auth.sessionError}
      </p>
      <Button
        onClick={() =>
          void (auth.sessionError === 'restore' ? auth.retrySession() : auth.synchronize())
        }
      >
        {pick('Retry', '重试')}
      </Button>
      <Button variant='outline' onClick={() => void auth.signOut(false)}>
        {pick('Sign out', '退出登录')}
      </Button>
    </div>
  );
}

export function AuthStepGuard({ step, children }: { step?: Step; children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const { pick } = useLocale();
  useEffect(() => {
    if (auth.loading || auth.sessionError) return;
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
  }, [auth.loading, auth.sessionError, auth.step, auth.user, step, router]);
  if (auth.sessionError) return <SessionError />;
  if (auth.loading || auth.step !== step || (!step && auth.user))
    return (
      <p role='status' className='m-auto p-4 text-muted-foreground'>
        {pick('Loading session…', '正在加载会话…')}
      </p>
    );
  return children;
}
