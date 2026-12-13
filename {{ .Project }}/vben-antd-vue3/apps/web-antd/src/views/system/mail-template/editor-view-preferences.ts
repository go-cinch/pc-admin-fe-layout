import type { MailLocale } from '#/api/mail-template';

import { userCache } from '@vben/utils/cache';

import { catalogDefaultLocale } from '#/locales/catalog';

import { enabledMailLocales } from './content';

const STORAGE_KEY = 'mail-template-editor-view';

export type PreviewViewport = 'desktop' | 'narrow';

interface StoredMailTemplateEditorViewPreferences {
  locale?: MailLocale;
  systemLocale?: MailLocale;
  viewport?: PreviewViewport;
}

export interface MailTemplateEditorViewPreferences {
  locale: MailLocale;
  viewport: PreviewViewport;
}

export function readMailTemplateEditorViewPreferences(
  availableLocales = enabledMailLocales(),
  preferredLocale?: MailLocale,
): MailTemplateEditorViewPreferences {
  const saved = userCache
    .current()
    .get<StoredMailTemplateEditorViewPreferences>(STORAGE_KEY);
  const defaultLocale = catalogDefaultLocale();
  const locale =
    saved?.locale &&
    preferredLocale &&
    saved.systemLocale === preferredLocale &&
    availableLocales.includes(saved.locale)
      ? saved.locale
      : preferredLocale && availableLocales.includes(preferredLocale)
        ? preferredLocale
        : availableLocales.includes(defaultLocale)
          ? defaultLocale
          : (availableLocales[0] ?? 'zh-CN');
  return {
    locale,
    viewport: saved?.viewport === 'narrow' ? 'narrow' : 'desktop',
  };
}

export function writeMailTemplateEditorViewPreferences(
  patch: Partial<StoredMailTemplateEditorViewPreferences>,
): StoredMailTemplateEditorViewPreferences {
  const saved =
    userCache
      .current()
      .get<StoredMailTemplateEditorViewPreferences>(STORAGE_KEY) ?? {};
  const next: StoredMailTemplateEditorViewPreferences = {
    ...saved,
    ...patch,
  };
  userCache.current().set(STORAGE_KEY, next);
  return next;
}

export function clearMailTemplateEditorLocalePreference(): void {
  const saved = userCache
    .current()
    .get<StoredMailTemplateEditorViewPreferences>(STORAGE_KEY);
  if (!saved || (saved.locale === undefined && saved.systemLocale === undefined))
    return;
  const next: StoredMailTemplateEditorViewPreferences = {
    viewport: saved.viewport,
  };
  userCache.current().set(STORAGE_KEY, next);
}
