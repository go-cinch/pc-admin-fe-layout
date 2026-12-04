'use client';

import { usePreferences } from './context';

export interface CopyrightPreferences {
  enabled: boolean;
  date: string;
  company: string;
  companyLink: string;
  icp: string;
  icpLink: string;
}

const defaults: CopyrightPreferences = {
  enabled: true,
  date: String(new Date().getFullYear()),
  company: 'go-cinch',
  companyLink: 'https://github.com/go-cinch/demos',
  icp: '',
  icpLink: ''
};

const keys = {
  enabled: 'enable',
  date: 'date',
  company: 'company_name',
  companyLink: 'company_site_link',
  icp: 'icp',
  icpLink: 'icp_link'
} as const;

export function useCopyright() {
  const { settings, change } = usePreferences();
  const raw = settings.copyright;
  const preferences = { ...defaults };
  for (const item of ['date', 'company', 'companyLink', 'icp', 'icpLink'] as const) {
    const value = raw?.[keys[item]];
    if (typeof value === 'string') preferences[item] = value;
  }
  preferences.enabled = raw?.enable !== false;
  return {
    preferences,
    footerEnabled: settings.footer?.enable !== false,
    update(patch: Partial<CopyrightPreferences>) {
      const fields = Object.fromEntries(
        Object.entries(patch).map(([key, value]) => [
          keys[key as keyof CopyrightPreferences],
          value
        ])
      );
      change({ copyright: fields });
    }
  };
}
