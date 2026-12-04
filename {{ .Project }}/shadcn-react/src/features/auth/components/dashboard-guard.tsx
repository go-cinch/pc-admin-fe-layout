'use client';

import { canVisit, stepPaths } from '../navigation';
import { SessionError } from './auth-step-guard';
import { useAuth } from '@/features/auth/auth-context';
import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { useLocale } from '@/features/i18n/locale-context';

export function DashboardGuard({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { pick } = useLocale();
  React.useEffect(() => {
    if (auth.loading || auth.sessionError) return;
    const redirect = encodeURIComponent(pathname + window.location.search + window.location.hash);
    if (auth.step) router.replace(stepPaths[auth.step] + '?redirect=' + redirect);
    else if (!auth.user) router.replace('/auth/login?redirect=' + redirect);
    else if(pathname!=='/forbidden' && !canVisit(auth.user.permission,pathname))router.replace('/forbidden');
  }, [auth.loading, auth.step, auth.user, auth.sessionError, pathname, router]);
  if (auth.sessionError) return <SessionError />;
  if (auth.loading || !auth.user || auth.step)
    return (
      <div className='flex min-h-screen items-center justify-center text-sm text-muted-foreground'>
        {pick('Loading session…', '正在加载会话…')}
      </div>
    );
  const allowed = pathname==='/forbidden' || canVisit(auth.user.permission, pathname);
  if (!allowed)
    return (
      <div
        role='status'
        className='flex min-h-screen items-center justify-center text-muted-foreground'
      >
        {pick('You do not have access to this page.', '你没有访问此页面的权限。')}
      </div>
    );
  return children;
}
