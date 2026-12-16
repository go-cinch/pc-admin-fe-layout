import type { MailLocale } from './types';

const STORAGE_KEY = 'mail-template-editor-view';
const defaultMailLocales: MailLocale[] = ['zh-CN', 'en-US'];

export type PreviewViewport = 'desktop' | 'narrow';

export interface StoredMailTemplateEditorViewPreferences {
  locale?: MailLocale;
  systemLocale?: MailLocale;
  viewport?: PreviewViewport;
}

export interface MailTemplateEditorViewPreferences {
  locale: MailLocale;
  viewport: PreviewViewport;
}

export interface EditorViewStorageOptions {
  owner?: string | number;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

function keyFor(owner?: string | number): string {
  return owner !== undefined && owner !== '' ? `${STORAGE_KEY}:${owner}` : STORAGE_KEY;
}

function resolveStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  if (storage) return storage;
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function readStored(
  options?: EditorViewStorageOptions
): StoredMailTemplateEditorViewPreferences | undefined {
  const store = resolveStorage(options?.storage);
  if (!store) return undefined;
  try {
    const raw = store.getItem(keyFor(options?.owner));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoredMailTemplateEditorViewPreferences;
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function writeStored(
  value: StoredMailTemplateEditorViewPreferences,
  options?: EditorViewStorageOptions
): void {
  const store = resolveStorage(options?.storage);
  if (!store) return;
  try {
    store.setItem(keyFor(options?.owner), JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function readMailTemplateEditorViewPreferences(
  availableLocales: MailLocale[] = defaultMailLocales,
  preferredLocale?: MailLocale,
  defaultLocale = 'zh-CN',
  options?: EditorViewStorageOptions
): MailTemplateEditorViewPreferences {
  const saved = readStored(options);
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
    viewport: saved?.viewport === 'narrow' ? 'narrow' : 'desktop'
  };
}

export function writeMailTemplateEditorViewPreferences(
  patch: Partial<StoredMailTemplateEditorViewPreferences>,
  options?: EditorViewStorageOptions
): StoredMailTemplateEditorViewPreferences {
  const saved = readStored(options) ?? {};
  const next: StoredMailTemplateEditorViewPreferences = {
    ...saved,
    ...patch
  };
  writeStored(next, options);
  return next;
}

export function clearMailTemplateEditorLocalePreference(options?: EditorViewStorageOptions): void {
  const saved = readStored(options);
  if (!saved || (saved.locale === undefined && saved.systemLocale === undefined)) return;
  const next: StoredMailTemplateEditorViewPreferences = {
    viewport: saved.viewport
  };
  writeStored(next, options);
}
