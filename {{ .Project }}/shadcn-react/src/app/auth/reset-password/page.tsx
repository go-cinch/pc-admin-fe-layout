'use client';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { resetRequiredPassword } from '@/features/auth/api';
import { AuthStepGuard } from '@/features/auth/components/auth-step-guard';
import { skipStep } from '@/features/auth/verification';
import { useAuth } from '@/features/auth/auth-context';
import { AuthShell } from '@/features/auth/components/sign-in-view';
import {
  AuthPasswordInput,
  PasswordStrength
} from '@/features/auth/components/auth-password-input';
import { useLocale } from '@/features/i18n/locale-context';
import * as React from 'react';
import { toast } from 'sonner';
import { isValidPassword } from '@/features/auth/validation';

export default function ResetPasswordPage() {
  return (
    <AuthStepGuard step='password'>
      <ResetForm />
    </AuthStepGuard>
  );
}

function ResetForm() {
  const auth = useAuth();
  const { pick } = useLocale();
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!isValidPassword(password))
      nextErrors.password = pick('Password is required', '请输入密码');
    if (!confirm.trim() || password.trim() !== confirm.trim())
      nextErrors.confirm = pick('Passwords do not match', '两次输入的密码不一致');
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      requestAnimationFrame(() => document.getElementById(Object.keys(nextErrors)[0])?.focus());
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await resetRequiredPassword(password);
      await auth.synchronize();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : pick('Reset failed', '重置失败'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={pick('Reset password', '重置密码')}
      description={
        auth.requirements?.password_reset_reason === 'admin_reset'
          ? auth.requirements.password_reset_skip_allowed
            ? pick(
                'Your administrator reset your password. You can change it now or skip this step to keep using it.',
                '管理员已重置你的密码。你可以现在修改，也可以跳过并继续使用当前密码。'
              )
            : pick(
                'Your administrator reset your password. Choose a new password to continue.',
                '管理员已重置你的密码。请设置新密码后继续。'
              )
          : auth.requirements?.password_reset_skip_allowed
            ? pick(
                'You can change your password or skip this step and continue.',
                '你可以修改密码，也可以跳过并继续。'
              )
            : pick(
                'Before continuing, choose a new password different from your current one.',
                '请设置一个与当前密码不同的新密码，再开始使用。'
              )
      }
    >
      <form className='space-y-6' noValidate onSubmit={submit}>
        {[
          {
            id: 'password',
            label: pick('New password', '新密码'),
            value: password,
            set: setPassword
          },
          {
            id: 'confirm',
            label: pick('Confirm password', '确认密码'),
            value: confirm,
            set: setConfirm
          }
        ].map((field) => (
          <div className='space-y-2' key={field.id}>
            <Label htmlFor={field.id} className='font-normal'>
              {field.label}
            </Label>
            <AuthPasswordInput
              id={field.id}
              autoComplete='new-password'
              disabled={busy}
              value={field.value}
              aria-invalid={Boolean(errors[field.id])}
              aria-describedby={errors[field.id] ? `${field.id}-error` : undefined}
              onChange={(event) => {
                field.set(event.target.value);
                setErrors((old) => ({ ...old, [field.id]: '' }));
              }}
            />
            {field.id === 'password' && <PasswordStrength password={password} />}
            {errors[field.id] && (
              <p id={`${field.id}-error`} role='alert' className='text-xs text-destructive'>
                {errors[field.id]}
              </p>
            )}
          </div>
        ))}
        <Button type='submit' className='h-11 w-full' disabled={busy}>
          {busy ? pick('Saving…', '保存中…') : pick('Reset and continue', '重置并继续')}
        </Button>
        {auth.requirements?.password_reset_skip_allowed && (
          <Button
            className='-mt-3 h-11 w-full'
            type='button'
            variant='link'
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await skipStep('password');
                await auth.synchronize();
              } catch (error) {
                toast.error(String(error));
              } finally {
                setBusy(false);
              }
            }}
          >
            {pick('Skip', '跳过')}
          </Button>
        )}
        <Button
          type='button'
          variant='ghost'
          className='mx-auto flex text-xs text-muted-foreground'
          disabled={busy}
          onClick={() => void auth.signOut(false)}
        >
          {pick('Sign out and return to login', '退出并返回登录')}
        </Button>
      </form>
    </AuthShell>
  );
}
