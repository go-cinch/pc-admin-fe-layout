'use client';

import { usePublicOptions } from '../public-options';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { register, request } from '@/features/auth/api';
import { stageRegistrationLogin } from '@/features/auth/registration-login';
import { useLocale } from '@/features/i18n/locale-context';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { AuthShell } from './sign-in-view';
import { SliderCaptcha } from './slider-captcha';
import { isValidPassword, isValidUsername } from '../validation';
import { AuthPasswordInput, PasswordStrength } from './auth-password-input';

export default function SignUpViewPage() {
  const router = useRouter();
  const options = usePublicOptions();
  React.useEffect(() => {
    if (options !== undefined && options?.registration_enabled !== true)
      router.replace('/auth/login' + window.location.search);
  }, [options, router]);
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const { pick } = useLocale();
  const [pendingVerification, setPendingVerification] = React.useState(false);
  const [available, setAvailable] = React.useState<boolean>();
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!isValidUsername(username.trim())) return;
    let active = true;
    const timer = setTimeout(
      () =>
        request<{ available: boolean }>(
          `/pub/register/username?username=${encodeURIComponent(username.trim())}`,
          {},
          false
        )
          .then((value) => {
            if (active) setAvailable(value.available);
          })
          .catch(() => {
            if (active) setAvailable(undefined);
          }),
      350
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || pendingVerification) return;
    const nextErrors: Record<string, string> = {};
    if (!isValidUsername(username.trim()))
      nextErrors.username = pick('Username is required', '请输入用户名');
    if (!isValidPassword(password))
      nextErrors.password = pick('Password is required', '请输入密码');
    if (password.trim() !== confirm.trim() || !confirm.trim())
      nextErrors.confirm = pick('Passwords do not match', '两次输入的密码不一致');
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      requestAnimationFrame(() => document.getElementById(Object.keys(nextErrors)[0])?.focus());
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const availability = await request<{ available: boolean }>(
        `/pub/register/username?username=${encodeURIComponent(username.trim())}`,
        {},
        false
      );
      if (!availability.available) {
        setAvailable(false);
        return;
      }
      setPendingVerification(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : pick('Registration failed', '注册失败'));
    } finally {
      setBusy(false);
    }
  }
  async function complete(proof: string) {
    if (busy || !pendingVerification) return;
    setBusy(true);
    try {
      await register({ username: username.trim(), password, slider_proof: proof });
      stageRegistrationLogin({ username, password });
      toast.success(pick('Registration submitted', '注册申请已提交'));
      router.push('/auth/login' + window.location.search);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : pick('Registration failed', '注册失败'));
    } finally {
      setPendingVerification(false);
      setBusy(false);
    }
  }
  if (options?.registration_enabled !== true) return null;
  return (
    <AuthShell title={pick('Create an account 🚀', '创建账号 🚀')}>
      <form noValidate onSubmit={submit} className='space-y-6'>
        <div className='space-y-2'>
          <Label htmlFor='username' className='sr-only'>
            {pick('Username', '用户名')}
          </Label>
          <Input
            id='username'
            name='username'
            className='h-11'
            placeholder={pick('Username', '用户名')}
            autoComplete='username'
            disabled={busy}
            value={username}
            aria-invalid={Boolean(errors.username)}
            onChange={(e) => {
              setUsername(e.target.value);
              setErrors((old) => ({ ...old, username: '' }));
              setPendingVerification(false);
              setAvailable(undefined);
            }}
          />
          {errors.username && (
            <p role='alert' className='text-xs text-destructive'>
              {errors.username}
            </p>
          )}
          {available !== undefined && (
            <p className={cn('text-xs', available ? 'text-emerald-600' : 'text-destructive')}>
              {available
                ? pick('Username is available', '用户名可用')
                : pick('Username already exists', '用户名已存在')}
            </p>
          )}
        </div>
        <div className='space-y-2'>
          <Label htmlFor='password' className='sr-only'>
            {pick('Password', '密码')}
          </Label>
          <AuthPasswordInput
            id='password'
            name='password'
            placeholder={pick('Password', '密码')}
            autoComplete='new-password'
            disabled={busy}
            value={password}
            aria-invalid={Boolean(errors.password)}
            onChange={(e) => {
              setPassword(e.target.value);
              setPendingVerification(false);
              setErrors((old) => ({ ...old, password: '' }));
            }}
          />
          <PasswordStrength password={password} />
          {errors.password && (
            <p role='alert' className='text-xs text-destructive'>
              {errors.password}
            </p>
          )}
        </div>
        <div className='space-y-2'>
          <Label htmlFor='confirm' className='sr-only'>
            {pick('Confirm password', '确认密码')}
          </Label>
          <AuthPasswordInput
            id='confirm'
            name='confirmPassword'
            placeholder={pick('Confirm password', '确认密码')}
            autoComplete='new-password'
            disabled={busy}
            value={confirm}
            aria-invalid={Boolean(errors.confirm)}
            onChange={(e) => {
              setConfirm(e.target.value);
              setPendingVerification(false);
              setErrors((old) => ({ ...old, confirm: '' }));
            }}
          />
          {errors.confirm && (
            <p role='alert' className='text-xs text-destructive'>
              {errors.confirm}
            </p>
          )}
        </div>
        {pendingVerification ? (
          <SliderCaptcha
            purpose='register'
            username={username}
            onVerified={(proof) => void complete(proof)}
          />
        ) : (
          <Button type='submit' aria-label='register' className='h-11 w-full' disabled={busy}>
            {pick('Sign up', '注册')}
          </Button>
        )}
        <p className='text-center text-sm text-muted-foreground'>
          {pick('Already registered?', '已有账号？')}{' '}
          <Link className='text-primary hover:underline' href='/auth/login'>
            {pick('Sign in', '登录')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
