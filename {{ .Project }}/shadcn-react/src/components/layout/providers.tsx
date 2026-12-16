'use client';
import { AuthProvider } from '@/features/auth/auth-context';
import { LocaleProvider } from '@/features/i18n/locale-context';
import React from 'react';
import { ActiveThemeProvider } from '../themes/active-theme';
import QueryProvider from './query-provider';
import { PreferenceProvider } from '@/features/preferences/context';
import { SensitiveDialog } from '@/features/auth/components/sensitive-dialog';
import { ApplyTheme } from '@/features/preferences/theme';
import { loadCatalog } from '@/features/permissions/catalog-context';
import { initAutoHideScrollbars } from '@/lib/scrollbar';

export default function Providers({
  activeThemeValue,
  children
}: {
  activeThemeValue: string;
  children: React.ReactNode;
}) {
  React.useEffect(loadCatalog, []);
  React.useEffect(() => initAutoHideScrollbars(), []);
  return (
    <>
      <ActiveThemeProvider initialTheme={activeThemeValue}>
        <AuthProvider>
          <LocaleProvider>
            <PreferenceProvider>
              <ApplyTheme />
              <SensitiveDialog />
              <QueryProvider>{children}</QueryProvider>
            </PreferenceProvider>
          </LocaleProvider>
        </AuthProvider>
      </ActiveThemeProvider>
    </>
  );
}
