'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { AuthShell } from '@/features/auth/components/sign-in-view';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';

export default function ConfirmUnlink() {
  const { pick } = useLocale();
  const router = useRouter();
  const token = useRef('');
  const started = useRef(false);
  const [state, setState] = useState<'checking' | 'done' | 'used' | 'invalid' | 'retry'>(
    'checking'
  );
  const [error, setError] = useState('');
  const confirm = useCallback(async () => {
    setState('checking');
    try {
      const result = await request<{ already_confirmed: boolean }>(
        '/pub/email/unbind',
        { method: 'POST', body: JSON.stringify({ token: token.current }) },
        false
      );
      const receipt = result.already_confirmed ? 'used' : 'done';
      window.history.replaceState(
        { ...window.history.state, emailUnlinkResult: receipt },
        '',
        window.location.pathname
      );
      token.current = '';
      setState(receipt);
    } catch (err) {
      if ((err as { data?: { error_code?: string } }).data?.error_code === 'AUTH_UNLINK_INVALID') {
        token.current = '';
        window.history.replaceState(window.history.state, '', window.location.pathname);
        setState('invalid');
      } else {
        setError((err as Error).message);
        setState('retry');
      }
    }
  }, []);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    token.current = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';
    if (token.current) void confirm();
    else {
      const receipt = window.history.state?.emailUnlinkResult;
      setState(receipt === 'done' || receipt === 'used' ? receipt : 'invalid');
    }
  }, [confirm]);
  const title = {
    checking: pick('Checking link…', '正在验证链接…'),
    done: pick('Email unbound', '邮箱已解绑'),
    used: pick('This link was already used', '链接已使用'),
    invalid: pick('Invalid confirmation link', '确认链接无效'),
    retry: error
  }[state];
  const description =
    state === 'done'
      ? pick(
          'A confirmation will be sent to the previous email address.',
          '解绑成功通知将发送到原邮箱。'
        )
      : state === 'invalid'
        ? pick(
            'Use the latest confirmation email or restart from your profile.',
            '请使用最新一封确认邮件，或回到个人中心重新发起解绑。'
          )
        : undefined;
  return (
    <AuthShell
      title={title}
      description={description}
      contentClassName='text-center'
      beforeTitle={
        state === 'checking' ? (
          <Icons.spinner
            className='mx-auto mb-4 size-14 animate-spin text-primary'
            aria-hidden='true'
          />
        ) : state === 'done' || state === 'used' ? (
          <Icons.circleCheck className='mx-auto mb-4 size-14 text-emerald-500' aria-hidden='true' />
        ) : (
          <Icons.warning className='mx-auto mb-4 size-14 text-amber-500' aria-hidden='true' />
        )
      }
    >
      <div className='sr-only' role={state === 'invalid' || state === 'retry' ? 'alert' : 'status'}>
        {title}
      </div>
      {state !== 'checking' && (
        <div className='flex flex-wrap justify-center gap-3'>
          {state === 'retry' && (
            <Button type='button' variant='outline' onClick={() => void confirm()}>
              {pick('Retry', '重试')}
            </Button>
          )}
          <Button type='button' onClick={() => router.replace('/profile?tab=security')}>
            {pick('Back to profile', '返回个人中心')}
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
