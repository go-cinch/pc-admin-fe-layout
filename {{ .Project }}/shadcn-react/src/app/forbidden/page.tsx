'use client';

import {useEffect} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useAuth,resolveHomePath} from '@/features/auth/auth-context';
import {useLocale} from '@/features/i18n/locale-context';
import {stepPaths} from '@/features/auth/navigation';

export default function Forbidden(){
  const auth=useAuth(),router=useRouter(),{pick}=useLocale();
  useEffect(()=>{
    if(auth.loading)return;
    if(auth.step)router.replace(stepPaths[auth.step]);
    else if(!auth.user)router.replace('/auth/login');
  },[auth.loading,auth.step,auth.user,router]);
  if(!auth.user||auth.step)return null;
  return <div className='grid flex-1 place-items-center'><section className='grid gap-4 p-8 text-center'>
    <span className='text-sm text-muted-foreground'>403</span><h1 className='text-2xl font-semibold'>{pick('Access denied','无权访问此页面')}</h1>
    <Link className='text-primary underline' href={resolveHomePath(auth.user)}>{pick('Back to home','返回首页')}</Link>
  </section></div>;
}
