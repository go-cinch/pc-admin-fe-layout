'use client';

import { footerLink } from '@/features/preferences/model';
import { useCopyright } from '@/features/preferences/copyright-context';

export function AppFooter({ className = '' }: { className?: string }) {
  const { preferences, footerEnabled } = useCopyright();
  if (!footerEnabled || !preferences.enabled) return null;
  return (
    <footer
      data-layout-region='footer'
      className={`py-4 text-center text-xs text-muted-foreground ${className}`}
    >
      Copyright © {preferences.date || new Date().getFullYear()}{' '}
      <a
        className='underline-offset-4 hover:text-foreground hover:underline'
        href={footerLink(preferences.companyLink)}
        rel='noreferrer'
        target='_blank'
      >
        {preferences.company}
      </a>
      {preferences.icp && (
        <>
          {' '}
          ·{' '}
          <a
            className='underline-offset-4 hover:text-foreground hover:underline'
            href={footerLink(preferences.icpLink)}
            rel='noreferrer'
            target={preferences.icpLink ? '_blank' : undefined}
          >
            {preferences.icp}
          </a>
        </>
      )}
    </footer>
  );
}
