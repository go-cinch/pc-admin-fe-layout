'use client';
import ProfileCenter from './profile-center';
import { AccountSecurity } from './account-security';
export default function ProfileViewPage() {
  return (
    <div className='flex min-w-0 flex-1 flex-col p-4'>
      <ProfileCenter>
        <AccountSecurity />
      </ProfileCenter>
    </div>
  );
}
