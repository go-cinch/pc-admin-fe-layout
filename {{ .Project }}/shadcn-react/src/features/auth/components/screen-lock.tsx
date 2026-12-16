'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { GlobalLoading } from '@/components/layout/global-loading';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { Label } from '@/components/ui/label';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '../auth-context';
import { AuthPasswordInput } from './auth-password-input';
import { useAdminNow } from '@/features/admin/clock';

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
async function verifier(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 210000, salt: new TextEncoder().encode(salt) },
    key,
    256
  );
  return hex(new Uint8Array(hash));
}
export function ScreenLock({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth(),
    { pick } = useLocale();
  const key = 'shadcn_pc:lock:' + user?.id;
  const [saved, setSaved] = useState<string | null | undefined>(() =>
      typeof window === 'undefined' ? undefined : sessionStorage.getItem(key)
    ),
    [setting, setSetting] = useState(false),
    [unlock, setUnlock] = useState(false);
  const [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Restore this tab’s account-specific lock before rendering its contents.
    setSaved(sessionStorage.getItem(key));
    setPassword('');
    setError('');
  }, [key]);
  useEffect(() => {
    const open = () => {
      setPassword('');
      setError('');
      setSetting(true);
    };
    window.addEventListener('shadcn-open-lock', open);
    return () => window.removeEventListener('shadcn-open-lock', open);
  }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      if (saved) {
        const [salt, expected] = saved.split('.');
        if (expected !== (await verifier(password, salt))) {
          setError(pick('Password is incorrect', '密码错误'));
          setPassword('');
          return;
        }
        sessionStorage.removeItem(key);
        setSaved(null);
        setUnlock(false);
      } else {
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        const value = salt + '.' + (await verifier(password, salt));
        sessionStorage.setItem(key, value);
        setSaved(value);
        setSetting(false);
      }
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (saved === undefined) return <GlobalLoading />;
  const avatar = (
    <Avatar className='mx-auto size-20' aria-hidden='true'>
      <AvatarFallback className='text-2xl'>
        {user?.username.trim().slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
  const form = (
    <form className='grid w-full gap-2' onSubmit={submit}>
      <Label htmlFor='lock-password' className='sr-only'>
        {pick('Lock screen password', '锁屏密码')}
      </Label>
      <AuthPasswordInput
        id='lock-password'
        name='password'
        autoFocus
        autoComplete='off'
        placeholder={pick('Lock screen password', '锁屏密码')}
        aria-invalid={!!error}
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && (
        <p role='alert' className='text-destructive'>
          {error}
        </p>
      )}
      <Button type='submit' size='lg' disabled={busy}>
        {saved ? pick('Enter the system', '进入系统') : pick('Lock', '锁定')}
      </Button>
    </form>
  );
  if (saved)
    return (
      <main className='relative grid min-h-svh place-items-center bg-background px-4'>
        <h1 className='sr-only'>{pick('Screen locked', '屏幕已锁定')}</h1>
        {unlock ? (
          <section className='grid w-full max-w-75 gap-2 pb-20'>
            <div className='mb-4'>{avatar}</div>
            {form}
            <Button
              variant='ghost'
              onClick={async () => {
                try {
                  await signOut(false);
                  sessionStorage.removeItem(key);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            >
              {pick('Back to login', '返回登录')}
            </Button>
            <Button
              variant='ghost'
              onClick={() => {
                setPassword('');
                setError('');
                setUnlock(false);
              }}
            >
              {pick('Back', '返回')}
            </Button>
          </section>
        ) : (
          <Button
            variant='ghost'
            className='absolute top-6 h-auto flex-col gap-1 px-4 py-2 text-xl'
            onClick={() => setUnlock(true)}
          >
            <Icons.lock className='size-5' aria-hidden='true' />
            {pick('Click to unlock', '点击解锁')}
          </Button>
        )}
        <LockClock compact={unlock} />
      </main>
    );
  return (
    <>
      {children}
      <Dialog
        open={setting}
        onOpenChange={(value) => {
          setSetting(value);
          if (!value) setPassword('');
        }}
      >
        <DialogContent className='sm:max-w-md'>
          <DialogTitle>{pick('Lock Screen', '锁定屏幕')}</DialogTitle>
          <div className='mt-2 grid gap-5 px-6 pb-8'>
            {avatar}
            <span className='text-center font-medium'>{user?.username}</span>
            {form}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LockClock({ compact }: { compact: boolean }) {
  const now = useAdminNow();
  const { locale } = useLocale();
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const hour = time.find((part) => part.type === 'hour')?.value;
  const minute = time.find((part) => part.type === 'minute')?.value;
  const dayPeriod = new Intl.DateTimeFormat(locale, { hour: 'numeric', hour12: true })
    .formatToParts(now)
    .find((part) => part.type === 'dayPeriod')?.value;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(now);
  return (
    <>
      {!compact && (
        <div className='flex gap-4 sm:gap-6 md:gap-8' aria-hidden='true'>
          <div className='relative grid size-35 place-items-center rounded-xl bg-muted text-4xl tabular-nums sm:size-40 md:size-50 md:text-7xl'>
            <span className='absolute start-3 top-3 text-xs font-semibold md:text-xl'>
              {dayPeriod}
            </span>
            {hour}
          </div>
          <div className='grid size-35 place-items-center rounded-xl bg-muted text-4xl tabular-nums sm:size-40 md:size-50 md:text-7xl'>
            {minute}
          </div>
        </div>
      )}
      <div className='absolute inset-x-0 bottom-5 text-center text-xl md:text-3xl'>
        {compact && (
          <div className='mb-2 tabular-nums'>
            {hour}:{minute} <span className='text-base'>{dayPeriod}</span>
          </div>
        )}
        <div>{date}</div>
      </div>
    </>
  );
}
