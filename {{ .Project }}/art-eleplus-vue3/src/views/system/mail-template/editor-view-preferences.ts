import type { MailLocale } from '@/api/mail-template'
import { defaultLanguage } from '@/locales/choices'
import { enabledMailLocales } from './content'

const STORAGE_KEY = 'go-cinch:art:mail-template-editor-view'

export type PreviewViewport = 'desktop' | 'narrow'

export interface StoredMailTemplateEditorViewPreferences {
  locale?: MailLocale
  systemLocale?: MailLocale
  viewport?: PreviewViewport
}

export interface MailTemplateEditorViewPreferences {
  locale: MailLocale
  viewport: PreviewViewport
}

type ViewStorage = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): ViewStorage | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage
}

function readRaw(storage = defaultStorage()): StoredMailTemplateEditorViewPreferences | undefined {
  if (!storage) return undefined
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    return parsed as StoredMailTemplateEditorViewPreferences
  } catch {
    return undefined
  }
}

function writeRaw(
  value: StoredMailTemplateEditorViewPreferences,
  storage = defaultStorage()
): void {
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* ignore storage quota/security errors */
  }
}

export function readMailTemplateEditorViewPreferences(
  availableLocales = enabledMailLocales(),
  preferredLocale?: MailLocale,
  storage = defaultStorage()
): MailTemplateEditorViewPreferences {
  const saved = readRaw(storage)
  const defaultLocale = defaultLanguage.value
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
          : (availableLocales[0] ?? 'zh-CN')
  return {
    locale,
    viewport: saved?.viewport === 'narrow' ? 'narrow' : 'desktop'
  }
}

export function writeMailTemplateEditorViewPreferences(
  patch: Partial<StoredMailTemplateEditorViewPreferences>,
  storage = defaultStorage()
): StoredMailTemplateEditorViewPreferences {
  const saved = readRaw(storage) ?? {}
  const next: StoredMailTemplateEditorViewPreferences = {
    ...saved,
    ...patch
  }
  writeRaw(next, storage)
  return next
}

export function clearMailTemplateEditorLocalePreference(storage = defaultStorage()): void {
  const saved = readRaw(storage)
  if (!saved || (saved.locale === undefined && saved.systemLocale === undefined)) return
  writeRaw({ viewport: saved.viewport }, storage)
}
