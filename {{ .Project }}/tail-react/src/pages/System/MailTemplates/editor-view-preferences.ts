import type { MailLocale } from "@/api/mailTemplates";
import { enabledMailLocales } from "./content.ts";

const STORAGE_PREFIX = "mail-template-editor-view/";

export type PreviewViewport = "desktop" | "narrow";

export interface StoredMailTemplateEditorViewPreferences {
  locale?: MailLocale;
  systemLocale?: MailLocale;
  viewport?: PreviewViewport;
}

export interface MailTemplateEditorViewPreferences {
  locale: MailLocale;
  viewport: PreviewViewport;
}

function storageKey(owner: string | number | undefined) {
  return `${STORAGE_PREFIX}${owner ? String(owner) : "default"}`;
}

function readRaw(
  owner: string | number | undefined,
): StoredMailTemplateEditorViewPreferences | undefined {
  if (typeof localStorage === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(storageKey(owner));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as StoredMailTemplateEditorViewPreferences)
      : undefined;
  } catch {
    return undefined;
  }
}

function writeRaw(
  owner: string | number | undefined,
  value: StoredMailTemplateEditorViewPreferences,
) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(storageKey(owner), JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

export function normalizeSystemMailLocale(
  language: string | undefined,
  defaultLocale = "zh-CN",
): MailLocale {
  if (!language) return defaultLocale;
  if (language.startsWith("zh")) return "zh-CN";
  if (language.startsWith("en")) return "en-US";
  return language;
}

export function readMailTemplateEditorViewPreferences(
  availableLocales = enabledMailLocales(),
  preferredLocale?: MailLocale,
  owner?: string | number,
  defaultLocale = "zh-CN",
): MailTemplateEditorViewPreferences {
  const saved = readRaw(owner);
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
          : (availableLocales[0] ?? "zh-CN");
  return {
    locale,
    viewport: saved?.viewport === "narrow" ? "narrow" : "desktop",
  };
}

export function writeMailTemplateEditorViewPreferences(
  patch: Partial<StoredMailTemplateEditorViewPreferences>,
  owner?: string | number,
): StoredMailTemplateEditorViewPreferences {
  const saved = readRaw(owner) ?? {};
  const next: StoredMailTemplateEditorViewPreferences = {
    ...saved,
    ...patch,
  };
  writeRaw(owner, next);
  return next;
}

export function clearMailTemplateEditorLocalePreference(
  owner?: string | number,
): void {
  const saved = readRaw(owner);
  if (!saved || (saved.locale === undefined && saved.systemLocale === undefined))
    return;
  const next: StoredMailTemplateEditorViewPreferences = {
    viewport: saved.viewport,
  };
  writeRaw(owner, next);
}
