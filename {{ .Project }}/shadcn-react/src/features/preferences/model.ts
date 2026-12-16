export type Value = string | number | boolean | string[];
export type Settings = Record<string, Record<string, Value>>;
export type Edits = Record<string, { at: number; value: Value }>;
export const client = 'shadcn_pc';
export const loginPreferencesKey = client + ':login-page-preferences';

export interface LoginPagePreferences {
  language?: string;
  timezone?: string;
  app?: {
    auth_page_layout?: string;
  };
  theme?: {
    mode?: string;
    builtin_type?: string;
  };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function cleanNonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function sameValue(left: Value | undefined, right: Value | undefined): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => item === right[index]);
  }
  return false;
}

export function resolveBrowserLocaleTag(
  enabledTags: string[],
  fallback: string,
  browserLanguages?: readonly string[]
): string {
  const candidates = (
    browserLanguages ??
    (typeof navigator === 'undefined'
      ? []
      : [...(Array.isArray(navigator.languages) ? navigator.languages : []), navigator.language])
  ).filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0);

  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase();
    const exact = enabledTags.find((tag) => tag.toLowerCase() === normalized);
    if (exact) return exact;
    const base = normalized.split('-')[0];
    const prefix = enabledTags.find((tag) => tag.toLowerCase().split('-')[0] === base);
    if (prefix) return prefix;
  }
  return fallback;
}

export function readLoginPagePreferences(
  store: Pick<StorageLike, 'getItem'> | undefined = typeof localStorage === 'undefined'
    ? undefined
    : localStorage
): LoginPagePreferences {
  if (!store) return {};
  try {
    const raw = store.getItem(loginPreferencesKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const appObj =
      parsed.app && typeof parsed.app === 'object' ? (parsed.app as Record<string, unknown>) : {};
    const themeObj =
      parsed.theme && typeof parsed.theme === 'object'
        ? (parsed.theme as Record<string, unknown>)
        : {};
    const authLayout = cleanNonEmpty(appObj.auth_page_layout);
    const mode = cleanNonEmpty(themeObj.mode);
    const builtinType = cleanNonEmpty(themeObj.builtin_type);
    const language = cleanNonEmpty(parsed.language);
    const timezone = cleanNonEmpty(parsed.timezone);
    return {
      ...(language ? { language } : {}),
      ...(timezone ? { timezone } : {}),
      ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
      ...(mode || builtinType
        ? {
            theme: {
              ...(mode ? { mode } : {}),
              ...(builtinType ? { builtin_type: builtinType } : {})
            }
          }
        : {})
    };
  } catch {
    return {};
  }
}

export function writeLoginPagePreferences(
  updates: LoginPagePreferences,
  store: StorageLike | undefined = typeof localStorage === 'undefined' ? undefined : localStorage
) {
  if (!store) return;
  const previous = readLoginPagePreferences(store);
  const language = cleanNonEmpty(updates.language ?? previous.language);
  const timezone = cleanNonEmpty(updates.timezone ?? previous.timezone);
  const authLayout = cleanNonEmpty(
    updates.app?.auth_page_layout ?? previous.app?.auth_page_layout
  );
  const mode = cleanNonEmpty(updates.theme?.mode ?? previous.theme?.mode);
  const builtinType = cleanNonEmpty(updates.theme?.builtin_type ?? previous.theme?.builtin_type);
  const next: LoginPagePreferences = {
    ...(language ? { language } : {}),
    ...(timezone ? { timezone } : {}),
    ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
    ...(mode || builtinType
      ? {
          theme: {
            ...(mode ? { mode } : {}),
            ...(builtinType ? { builtin_type: builtinType } : {})
          }
        }
      : {})
  };
  try {
    if (Object.keys(next).length === 0) store.removeItem(loginPreferencesKey);
    else store.setItem(loginPreferencesKey, JSON.stringify(next));
  } catch {
    /* Optional storage access. */
  }
}

export function clearLoginPageUIPreferences(
  store: StorageLike | undefined = typeof localStorage === 'undefined' ? undefined : localStorage
) {
  if (!store) return;
  const previous = readLoginPagePreferences(store);
  const next: LoginPagePreferences = {
    ...(previous.language ? { language: previous.language } : {}),
    ...(previous.timezone ? { timezone: previous.timezone } : {})
  };
  try {
    if (Object.keys(next).length === 0) store.removeItem(loginPreferencesKey);
    else store.setItem(loginPreferencesKey, JSON.stringify(next));
  } catch {
    /* Optional storage access. */
  }
}

export function extractLoginPageUI(
  settings?: Settings
): Pick<LoginPagePreferences, 'app' | 'theme'> {
  if (!settings) return {};
  const authLayout = cleanNonEmpty(settings.app?.auth_page_layout);
  const mode = cleanNonEmpty(settings.theme?.mode);
  const builtinType = cleanNonEmpty(settings.theme?.builtin_type);
  return {
    ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
    ...(mode || builtinType
      ? {
          theme: {
            ...(mode ? { mode } : {}),
            ...(builtinType ? { builtin_type: builtinType } : {})
          }
        }
      : {})
  };
}

export function resolveAccountGlobalPreference(options: {
  backend?: string;
  manual?: string;
  cached?: string;
  system: string;
  validate?: (value: string) => boolean;
}): { value: string; shouldSave: boolean } {
  const valid = (v?: string) => {
    const trimmed = cleanNonEmpty(v);
    if (!trimmed) return undefined;
    return !options.validate || options.validate(trimmed) ? trimmed : undefined;
  };
  const backend = valid(options.backend);
  if (backend) return { value: backend, shouldSave: false };
  const next = valid(options.manual) ?? valid(options.cached) ?? options.system;
  return { value: next, shouldSave: true };
}

/** Explicit login-page choices apply once to the signing-in account; passive display cache never mutates account metadata. */
export function resolveIncrementalUIPatch(
  _serverEffective: Settings,
  _serverDefaults: Settings | undefined,
  manualPatch?: Settings,
  _cached?: LoginPagePreferences
): Settings {
  const patch: Settings = {};
  for (const [group, fields] of Object.entries(manualPatch ?? {})) {
    for (const [field, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      (patch[group] ??= {})[field] = value;
    }
  }
  return patch;
}

export function overlay(base: Settings, patch: Settings): Settings {
  const result = { ...base };
  for (const [group, fields] of Object.entries(patch))
    result[group] = { ...base[group], ...fields };
  return result;
}

export function freshEdits(edits: Edits, now: number) {
  const patch: Settings = {};
  for (const [key, entry] of Object.entries(edits)) {
    const [group, field] = key.split('.');
    if (
      !group ||
      !field ||
      !entry ||
      !Number.isFinite(entry.at) ||
      now < entry.at ||
      now - entry.at > 86_400_000
    )
      continue;
    (patch[group] ??= {})[field] = entry.value;
  }
  return patch;
}

export function footerLink(value: string): string | undefined {
  if (!value.trim() || value.includes('\\') || [...value].some((char) => char < ' ')) return;

  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return value;
  } catch {
    /* Invalid inputs have no navigation target. */
  }
}
