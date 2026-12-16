'use client';

import { useEffect, useState } from 'react';
import { request } from './api';

import type { Settings } from '@/features/preferences/model';

export interface PublicLanguage {
  tag: string;
  name: string;
  enabled: boolean;
}

export interface PublicOptions {
  default_locale?: string;
  locales?: PublicLanguage[];
  ui_preferences?: Record<string, Settings>;
  registration_enabled: boolean;
  email_enabled: boolean;
  totp_enabled: boolean;
  msg_broadcast_expiry_days?: number;
}

let pending: Promise<PublicOptions> | undefined;

export function loadOptions() {
  pending ??= request<PublicOptions>('/pub/opt?ui=shadcn_pc', { cache: 'no-store' }, false)
    .catch((error) => {
      if (error.status !== 400) throw error;
      return request<PublicOptions>('/pub/opt', { cache: 'no-store' }, false);
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export function msgBroadcastExpiryDays(options?: PublicOptions | null): number {
  const days = options?.msg_broadcast_expiry_days;
  return typeof days === 'number' && Number.isInteger(days) && days > 0 ? days : 90;
}

export function usePublicOptions() {
  const [options, setOptions] = useState<PublicOptions | null>();
  useEffect(() => {
    let current = true;
    loadOptions()
      .then((value) => {
        if (current) setOptions(value);
      })
      .catch(() => {
        if (current) setOptions(null);
      });
    return () => {
      current = false;
    };
  }, []);
  return options;
}
