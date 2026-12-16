'use client';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { AppFooter } from '@/components/layout/app-footer';
import { ThemeModeToggle } from '@/components/themes/theme-mode-toggle';
import { ThemeSelector } from '@/components/themes/theme-selector';
import { login, request, type CaptchaPoint, type PointCaptcha } from '@/features/auth/api';
import { TimezonePicker } from '@/features/preferences/timezone';
import { usePreferences } from '@/features/preferences/context';
import { EmailVerification } from './email-verification';
import { MfaStep } from './mfa-step';
import { browserID } from '../verification';
import { usePublicOptions } from '../public-options';
import { useAuth } from '@/features/auth/auth-context';
import { consumeRegistrationLogin } from '@/features/auth/registration-login';
import { isValidPassword, isValidUsername } from '@/features/auth/validation';
import { useLocale } from '@/features/i18n/locale-context';
import { LanguageMenu } from '@/features/i18n/language-menu';
import { Icons } from '@/components/icons';
import { GoCinchLogo } from '@/components/go-cinch-logo';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import * as React from 'react';
import { toast } from 'sonner';
import { InteractiveGridPattern } from './interactive-grid';
import { PointCaptchaChallenge } from './point-captcha';
import { SliderCaptcha } from './slider-captcha';
import { LoginAccountInput } from './login-account-input';
import { AuthPasswordInput } from './auth-password-input';

export default function SignInViewPage() {
  const options = usePublicOptions();
  const auth = useAuth();
  const { pick } = useLocale();
  const [username, setUsername] = React.useState('');
  const [emailMode, setEmailMode] = React.useState(false);
  const [emailCodeStage, setEmailCodeStage] = React.useState(false);
  const [ticket, setTicket] = React.useState('');
  const [mfaBusy, setMfaBusy] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [challenge, setChallenge] = React.useState<'slider' | 'point'>();
  const [pointPassed, setPointPassed] = React.useState(false);
  const [pointFailed, setPointFailed] = React.useState(false);
  const [captcha, setCaptcha] = React.useState<PointCaptcha>();
  const [busy, setBusy] = React.useState(false);
  const [passwordRejected, setPasswordRejected] = React.useState(false);
  const attempt = React.useRef(0);
  const submitting = React.useRef(false);
  function cancelChallenge() {
    attempt.current++;
    setChallenge(undefined);
    setPointPassed(false);
    setPointFailed(false);
    setCaptcha(undefined);
    setBusy(false);
    submitting.current = false;
  }
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const registrationApplied = React.useRef(false);
  React.useEffect(() => {
    if (registrationApplied.current) return;
    registrationApplied.current = true;
    const credentials = consumeRegistrationLogin();
    if (credentials) {
      // oxlint-disable-next-line react/set-state-in-effect -- consume the in-memory registration redirect once after mount
      setUsername(credentials.username);
      setPassword(credentials.password);
    }
  }, []);
  const draftApplied = React.useRef(false);
  React.useEffect(() => {
    if (draftApplied.current || options === undefined) return;
    draftApplied.current = true;
    const raw = sessionStorage.getItem('shadcn_pc:email-login');
    if (!raw || options?.email_enabled !== true || username) return;
    try {
      const value = JSON.parse(raw);
      if (value.method === 'email_code' && typeof value.identifier === 'string') {
        // oxlint-disable-next-line react/set-state-in-effect -- Restore only the validated anonymous form selection after deployment options load.
        setEmailMode(true);
        setUsername(value.identifier);
      }
    } catch {
      sessionStorage.removeItem('shadcn_pc:email-login');
    }
  }, [options, username]);
  function emailDraft(identifier: string) {
    sessionStorage.setItem(
      'shadcn_pc:email-login',
      JSON.stringify({ method: 'email_code', identifier })
    );
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || submitting.current || emailMode || ticket || challenge) return;
    const validation: Record<string, string> = {};
    if (!isValidUsername(username))
      validation.username = pick('Username is required', '请输入用户名');
    if (!isValidPassword(password))
      validation.password = pick('Password is required', '请输入密码');
    setErrors(validation);
    setPasswordRejected(false);
    if (Object.keys(validation).length) {
      document.getElementById(Object.keys(validation)[0])?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    const version = ++attempt.current;
    try {
      const status = await request<{ requirements: { captcha_required: boolean } }>(
        '/pub/status?' +
          new URLSearchParams({ purpose: 'login', f: 'requirements', username: username.trim() }),
        {},
        false
      );
      if (version !== attempt.current) return;
      if (status.requirements.captcha_required) {
        const result = await request<{ captcha: PointCaptcha }>(
          '/pub/captcha',
          { method: 'POST', body: JSON.stringify({ username: username.trim() }) },
          false
        );
        if (version !== attempt.current) return;
        setCaptcha(result.captcha);
        setChallenge('point');
      } else setChallenge('slider');
    } catch (error) {
      if (version === attempt.current) setErrors({ verification: (error as Error).message });
    } finally {
      if (version === attempt.current) {
        submitting.current = false;
        setBusy(false);
      }
    }
  }
  async function complete(
    proof: { slider_proof: string } | { captcha_id: string; captcha_points: CaptchaPoint[] },
    version = attempt.current
  ) {
    if (version !== attempt.current || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    let navigated = false;
    try {
      await login({ username: username.trim(), password, ...proof });
      if (version !== attempt.current) return;
      const next = await auth.synchronize();
      navigated = next !== 'error';
    } catch (error) {
      if (version !== attempt.current) return;
      const failure = error as Error & {
        status?: number;
        mfaTicket?: string;
        data?: { error_code?: string };
      };
      if (failure.mfaTicket && failure.data?.error_code === 'AUTH_LOGIN_MFA_REQUIRED') {
        setTicket(failure.mfaTicket);
      } else if (failure.status !== 502) {
        if (failure.data?.error_code === 'AUTH_LOGIN_FAILED') {
          setPassword('');
          setPasswordRejected(true);
        }
        setErrors({ verification: failure.message });
      }
    } finally {
      if (version === attempt.current && !navigated) cancelChallenge();
    }
  }
  async function checkPoints(points: CaptchaPoint[]) {
    if (!captcha || points.length !== captcha.target_count || busy) return;
    const version = attempt.current;
    setBusy(true);
    setPointFailed(false);
    try {
      const result = await request<{ verified: boolean; captcha?: PointCaptcha }>(
        '/pub/captcha/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            username: username.trim(),
            captcha_id: captcha.captcha_id,
            captcha_points: points
          })
        },
        false
      );
      if (version !== attempt.current) return;
      if (result.verified) {
        setPointPassed(true);
        await complete({ captcha_id: captcha.captcha_id, captcha_points: points }, version);
      } else {
        if (result.captcha) setCaptcha(result.captcha);
        setPointFailed(true);
      }
    } catch (err) {
      if (version === attempt.current) toast.error((err as Error).message);
    } finally {
      if (version === attempt.current) setBusy(false);
    }
  }
  async function refreshPointCaptcha() {
    if (!captcha || busy) return;
    const version = attempt.current;
    setBusy(true);
    setPointFailed(false);
    try {
      const next = await request<PointCaptcha>(
        '/pub/captcha',
        { method: 'POST', body: JSON.stringify({ captcha_id: captcha.captcha_id }) },
        false
      );
      if (version === attempt.current) setCaptcha(next);
    } catch (error) {
      if (version === attempt.current) toast.error((error as Error).message);
    } finally {
      if (version === attempt.current) setBusy(false);
    }
  }
  if (ticket)
    return (
      <AuthShell
        title={pick('Two-step login verification', '登录两步验证')}
        contentClassName='max-w-sm'
        titleClassName='mb-[30px] text-[26px] tracking-[-0.4px]'
        beforeTitle={
          <Button
            type='button'
            variant='ghost'
            className='mb-[22px] px-0 text-muted-foreground'
            disabled={mfaBusy}
            onClick={() => {
              setTicket('');
              setPassword('');
              cancelChallenge();
            }}
          >
            <Icons.chevronLeft aria-hidden='true' />
            {pick('Back to login', '返回登录')}
          </Button>
        }
      >
        <MfaStep
          ticket={ticket}
          username={username}
          initialPassword={password}
          emailLogin={emailMode}
          onBusyChange={setMfaBusy}
        />
      </AuthShell>
    );
  const showEmailCode = emailMode && emailCodeStage;
  return (
    <AuthShell title={pick('Welcome ashore 👋🏻', '欢迎归航 👋🏻')}>
      <form noValidate onSubmit={submit} className='flex flex-col gap-6'>
        <div className='space-y-2' hidden={showEmailCode}>
          <Label htmlFor='username' className='leading-[22px] font-normal'>
            {emailMode
              ? pick('Email', '邮箱')
              : options?.email_enabled
                ? pick('Username or email', '用户名或邮箱')
                : pick('Username', '用户名')}
          </Label>
          <LoginAccountInput
            disabled={busy}
            placeholder={
              emailMode
                ? 'name@example.com'
                : options?.email_enabled
                  ? pick('Username or linked email', '用户名或已绑定邮箱')
                  : undefined
            }
            value={username}
            error={errors.username}
            onChange={(value) => {
              setUsername(value);
              setPassword('');
              setPasswordRejected(false);
              if (emailMode) {
                emailDraft(value);
                setEmailCodeStage(false);
              }
              setErrors((old) => ({ ...old, username: '', verification: '' }));
              cancelChallenge();
            }}
          />
          {errors.username && (
            <p id='username-error' role='alert' className='text-xs text-destructive'>
              {errors.username}
            </p>
          )}
        </div>
        {emailMode ? (
          <EmailVerification
            key={username}
            kind='login'
            email={username}
            onCodeStageChange={setEmailCodeStage}
            onConfirm={async (verification_id, verification_code, onVerified) => {
              try {
                await login({
                  username,
                  method: 'email_code',
                  verification_id,
                  verification_code,
                  browser_uuid: browserID()
                });
              } catch (error) {
                const e = error as { mfaTicket?: string; data?: { error_code?: string } };
                if (e.mfaTicket && e.data?.error_code === 'AUTH_LOGIN_MFA_REQUIRED') {
                  setTicket(e.mfaTicket);
                  return;
                }
                throw error;
              }
              await onVerified();
              await auth.synchronize();
            }}
          />
        ) : (
          <>
            <div className='space-y-2'>
              <Label htmlFor='password' className='leading-[22px] font-normal'>
                {pick('Password', '密码')}
              </Label>
              <AuthPasswordInput
                id='password'
                name='password'
                value={password}
                disabled={busy}
                placeholder={pick('Password', '密码')}
                aria-invalid={Boolean(errors.password) || passwordRejected}
                aria-describedby={errors.password ? 'password-error' : undefined}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordRejected(false);
                  setErrors((old) => ({ ...old, password: '' }));
                }}
                autoComplete='current-password'
              />
              {errors.password && (
                <p id='password-error' role='alert' className='text-xs text-destructive'>
                  {errors.password}
                </p>
              )}
            </div>
            {challenge === 'point' && captcha ? (
              <PointCaptchaChallenge
                captcha={captcha}
                busy={busy}
                passed={pointPassed}
                failed={pointFailed}
                onChange={(points) => void checkPoints(points)}
                onRefresh={() => void refreshPointCaptcha()}
              />
            ) : challenge === 'slider' ? (
              <SliderCaptcha
                purpose='login'
                username={username}
                onVerified={(proof) => void complete({ slider_proof: proof })}
              />
            ) : (
              <Button
                className='h-11 w-full'
                aria-expanded={!!challenge}
                disabled={busy}
                type='submit'
              >
                {busy && <Icons.spinner className='size-4 animate-spin' aria-hidden='true' />}
                {busy ? pick('Signing in…', '登录中…') : pick('Login', '登录')}
              </Button>
            )}
            {errors.verification && (
              <p id='verification-error' role='alert' className='-mt-3 text-xs text-destructive'>
                {errors.verification}
              </p>
            )}
          </>
        )}
        {options?.email_enabled === true && (
          <Button
            type='button'
            variant='link'
            className='-mt-2 w-full text-[13px]'
            disabled={busy}
            onClick={() => {
              setEmailMode(!emailMode);
              setEmailCodeStage(false);
              if (emailMode) sessionStorage.removeItem('shadcn_pc:email-login');
              else emailDraft(username);
              setPassword('');
              setPasswordRejected(false);
              cancelChallenge();
              setErrors({});
            }}
          >
            {emailMode
              ? pick('Sign in with a password', '使用密码登录')
              : pick('Sign in with an email code', '使用邮箱验证码登录')}
          </Button>
        )}
        {options?.registration_enabled === true && !showEmailCode && (
          <p className='text-center text-sm text-muted-foreground'>
            {pick('No account?', '还没有账号？')}{' '}
            <Link className='text-primary hover:underline' href='/auth/register'>
              {pick('Create Account', '创建账号')}
            </Link>
          </p>
        )}
      </form>
    </AuthShell>
  );
}

const panelLayouts = [
  { value: 'panel-left', en: 'Align left', zh: '左侧布局', Icon: Icons.panelLeft },
  { value: 'panel-center', en: 'Center', zh: '居中布局', Icon: Icons.panelCenter },
  { value: 'panel-right', en: 'Align right', zh: '右侧布局', Icon: Icons.panelRight }
] as const;

export function AuthShell({
  title,
  description,
  beforeTitle,
  contentClassName,
  titleClassName,
  children
}: {
  title?: string;
  description?: string;
  beforeTitle?: React.ReactNode;
  contentClassName?: string;
  titleClassName?: string;
  children: React.ReactNode;
}) {
  const { pick } = useLocale();
  const { settings, change } = usePreferences();
  const panelSide = settings.app?.auth_page_layout ?? 'panel-right';
  const PanelIcon = (panelLayouts.find((layout) => layout.value === panelSide) ?? panelLayouts[2])
    .Icon;

  return (
    <main
      className={cn(
        'auth-surface relative flex min-h-screen justify-center overflow-x-clip bg-muted/40',
        panelSide === 'panel-left' && 'lg:justify-start',
        panelSide === 'panel-right' && 'lg:justify-end'
      )}
    >
      <div className='absolute top-4 left-4 z-20 flex items-center gap-2 font-medium whitespace-nowrap'>
        <GoCinchLogo size={42} />
        <span className='text-base min-[360px]:hidden'>Go Cinch</span>
        <span className='hidden text-lg min-[360px]:inline lg:hidden'>Go Cinch Admin</span>
        <span className='hidden text-xl lg:inline'>Go Cinch Admin by shadcn/ui</span>
      </div>
      {panelSide !== 'panel-center' && (
        <div
          aria-hidden='true'
          className={cn(
            'absolute inset-y-0 hidden w-3/5 overflow-hidden bg-sidebar lg:block',
            panelSide === 'panel-left' ? 'right-0' : 'left-0'
          )}
        >
          <InteractiveGridPattern
            className='inset-auto top-1/2 left-1/2 size-[960px] -translate-x-1/2 -translate-y-1/2 skew-y-12 border-0 mask-[radial-gradient(400px_circle_at_center,white,transparent)]'
            squaresClassName='motion-reduce:transition-none'
          />
        </div>
      )}
      <div className='absolute top-4 right-2 z-20 flex items-center rounded-lg border bg-background/85 px-1 py-1 shadow-sm backdrop-blur md:px-3'>
        <ThemeSelector compact />
        <div className='hidden items-center md:flex'>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button type='button' variant='ghost' size='icon' />}
              aria-label={pick('Switch login panel position', '切换登录面板位置')}
            >
              <PanelIcon aria-hidden='true' />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {panelLayouts.map(({ value, en, zh, Icon }) => (
                <DropdownMenuItem
                  key={value}
                  onClick={() => change({ app: { auth_page_layout: value } })}
                >
                  <Icon aria-hidden='true' />
                  {pick(en, zh)}
                  {value === panelSide && (
                    <Icons.check className='ml-auto size-4' aria-hidden='true' />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <LanguageMenu />
        <TimezonePicker compact />
        <ThemeModeToggle compact />
      </div>
      <section
        className={cn(
          'relative z-10 flex min-h-screen w-full flex-col items-center justify-center px-6 pt-20 pb-14 lg:px-8',
          panelSide === 'panel-center' ? 'md:w-2/3 lg:w-1/2 xl:w-[36%]' : 'lg:w-2/5'
        )}
      >
        <div className={cn('w-full max-w-md', contentClassName)}>
          {beforeTitle}
          {title && (
            <h1
              className={cn(
                'text-[30px] leading-[1.4] font-semibold tracking-[-0.5px]',
                description ? 'mb-3' : 'mb-[34px]',
                titleClassName
              )}
            >
              {title}
            </h1>
          )}
          {description && <p className='mb-6 text-sm text-muted-foreground'>{description}</p>}
          {children}
        </div>
        <AppFooter className='absolute inset-x-0 bottom-0' />
      </section>
    </main>
  );
}
