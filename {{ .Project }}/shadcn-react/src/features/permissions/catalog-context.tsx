'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import type { Catalog } from '@/features/developer/catalog-model';

type PublicCatalog = Pick<
  Catalog,
  'schema_version' | 'default_locale' | 'locales' | 'group_order' | 'messages'
>;
let cached: PublicCatalog | undefined;
let lastSnapshot: string | undefined;
let pending: Promise<void> | undefined;

function fetchCatalog() {
  pending ??= request<PublicCatalog>(
    '/pub/i18n?f=default_locale,locales,group_order,frontend_messages',
    {},
    false
  )
    .then((value) => {
      if (value.schema_version !== 2 || !Array.isArray(value.locales) || !value.messages) return;
      const snapshot = JSON.stringify(value);
      if (snapshot === lastSnapshot) return;
      lastSnapshot = snapshot;
      cached = value;
      window.dispatchEvent(new Event('go-cinch-catalog'));
    })
    .catch(() => {
      // Keep the last good labels or the bundled fallback when offline.
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export function loadCatalog() {
  if (!cached) void fetchCatalog();
}

export function refreshCatalog() {
  // A committed write must not reuse a request that started before the write.
  return pending ? pending.then(fetchCatalog) : fetchCatalog();
}

function subscribe(listener: () => void) {
  window.addEventListener('go-cinch-catalog', listener);
  return () => window.removeEventListener('go-cinch-catalog', listener);
}

const getCatalog = () => cached;
const getServerCatalog = () => undefined;

export function useCatalogLabels() {
  const { locale } = useLocale();
  const catalog = useSyncExternalStore(subscribe, getCatalog, getServerCatalog);
  const label = useCallback(
    (kind: string, key: string) => {
      const read = (tag: string) =>
        (
          catalog?.messages?.[tag]?.frontend as Record<string, Record<string, unknown>> | undefined
        )?.[kind]?.[key];
      const value = read(locale) ?? read(catalog?.default_locale ?? 'en-US');
      return typeof value === 'string' && value ? value : key;
    },
    [catalog, locale]
  );
  return { catalog, label };
}
