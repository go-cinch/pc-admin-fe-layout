export type PreferenceValue = string | boolean | number
export type ArtPreferences = Record<string, Record<string, PreferenceValue>>
export const preferenceClient = 'art_pc'
export const artLoginPreferencesKey = 'art-pc-login-page-preferences'

export interface ArtLoginPagePreferences {
  language?: string
  timezone?: string
  app?: {
    auth_page_layout?: string
  }
  theme?: {
    mode?: string
    color_primary?: string
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function cleanNonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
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
  ).filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)

  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase()
    const exact = enabledTags.find((tag) => tag.toLowerCase() === normalized)
    if (exact) return exact
    const base = normalized.split('-')[0]
    const prefix = enabledTags.find((tag) => tag.toLowerCase().split('-')[0] === base)
    if (prefix) return prefix
  }
  return fallback
}

export function readArtLoginPagePreferences(
  store: Pick<StorageLike, 'getItem'> | undefined = typeof localStorage === 'undefined'
    ? undefined
    : localStorage
): ArtLoginPagePreferences {
  if (!store) return {}
  try {
    const raw = store.getItem(artLoginPreferencesKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const appObj =
      parsed.app && typeof parsed.app === 'object' ? (parsed.app as Record<string, unknown>) : {}
    const themeObj =
      parsed.theme && typeof parsed.theme === 'object'
        ? (parsed.theme as Record<string, unknown>)
        : {}
    const authLayout = cleanNonEmpty(appObj.auth_page_layout)
    const mode = cleanNonEmpty(themeObj.mode)
    const colorPrimary = cleanNonEmpty(themeObj.color_primary)
    const language = cleanNonEmpty(parsed.language)
    const timezone = cleanNonEmpty(parsed.timezone)
    return {
      ...(language ? { language } : {}),
      ...(timezone ? { timezone } : {}),
      ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
      ...(mode || colorPrimary
        ? {
            theme: {
              ...(mode ? { mode } : {}),
              ...(colorPrimary ? { color_primary: colorPrimary } : {})
            }
          }
        : {})
    }
  } catch {
    return {}
  }
}

export function writeArtLoginPagePreferences(
  updates: ArtLoginPagePreferences,
  store: StorageLike | undefined = typeof localStorage === 'undefined' ? undefined : localStorage
) {
  if (!store) return
  const previous = readArtLoginPagePreferences(store)
  const language = cleanNonEmpty(updates.language ?? previous.language)
  const timezone = cleanNonEmpty(updates.timezone ?? previous.timezone)
  const authLayout = cleanNonEmpty(
    updates.app?.auth_page_layout ?? previous.app?.auth_page_layout
  )
  const mode = cleanNonEmpty(updates.theme?.mode ?? previous.theme?.mode)
  const colorPrimary = cleanNonEmpty(
    updates.theme?.color_primary ?? previous.theme?.color_primary
  )
  const next: ArtLoginPagePreferences = {
    ...(language ? { language } : {}),
    ...(timezone ? { timezone } : {}),
    ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
    ...(mode || colorPrimary
      ? {
          theme: {
            ...(mode ? { mode } : {}),
            ...(colorPrimary ? { color_primary: colorPrimary } : {})
          }
        }
      : {})
  }
  try {
    if (Object.keys(next).length === 0) store.removeItem(artLoginPreferencesKey)
    else store.setItem(artLoginPreferencesKey, JSON.stringify(next))
  } catch {
    /* Optional storage access. */
  }
}

export function clearArtLoginPageUIPreferences(
  store: StorageLike | undefined = typeof localStorage === 'undefined' ? undefined : localStorage
) {
  if (!store) return
  const previous = readArtLoginPagePreferences(store)
  const next: ArtLoginPagePreferences = {
    ...(previous.language ? { language: previous.language } : {}),
    ...(previous.timezone ? { timezone: previous.timezone } : {})
  }
  try {
    if (Object.keys(next).length === 0) store.removeItem(artLoginPreferencesKey)
    else store.setItem(artLoginPreferencesKey, JSON.stringify(next))
  } catch {
    /* Optional storage access. */
  }
}

export function extractArtLoginPageUI(
  preferences?: ArtPreferences
): Pick<ArtLoginPagePreferences, 'app' | 'theme'> {
  if (!preferences) return {}
  const authLayout = cleanNonEmpty(preferences.app?.auth_page_layout)
  const mode = cleanNonEmpty(preferences.theme?.mode)
  const colorPrimary = cleanNonEmpty(preferences.theme?.color_primary)
  return {
    ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
    ...(mode || colorPrimary
      ? {
          theme: {
            ...(mode ? { mode } : {}),
            ...(colorPrimary ? { color_primary: colorPrimary } : {})
          }
        }
      : {})
  }
}

export function resolveAccountGlobalPreference(options: {
  backend?: string
  manual?: string
  cached?: string
  system: string
  validate?: (value: string) => boolean
}): { value: string; shouldSave: boolean } {
  const valid = (v?: string) => {
    const trimmed = cleanNonEmpty(v)
    if (!trimmed) return undefined
    return !options.validate || options.validate(trimmed) ? trimmed : undefined
  }
  const backend = valid(options.backend)
  if (backend) return { value: backend, shouldSave: false }
  const next = valid(options.manual) ?? valid(options.cached) ?? options.system
  return { value: next, shouldSave: true }
}

/** Explicit login-page choices apply once to the signing-in account; passive display cache never mutates account metadata. */
export function resolveArtIncrementalUIPatch(
  _serverEffective: ArtPreferences,
  _serverDefaults: ArtPreferences | undefined,
  manualChoices?: ArtPreferences,
  _cached?: ArtLoginPagePreferences
): ArtPreferences {
  const patch: ArtPreferences = {}
  for (const [group, fields] of Object.entries(manualChoices ?? {})) {
    for (const [field, value] of Object.entries(fields)) {
      if (value === undefined) continue
      ;(patch[group] ??= {})[field] = value
    }
  }
  return patch
}

export function changedPreferences(previous: ArtPreferences, current: ArtPreferences) {
  const patch: ArtPreferences = {}
  for (const [group, values] of Object.entries(current)) {
    for (const [field, value] of Object.entries(values)) {
      if (value !== previous[group]?.[field]) (patch[group] ??= {})[field] = value
    }
  }
  return patch
}

export const menuLayout = {
  left: 'sidebar-nav',
  top: 'header-nav',
  'top-left': 'header-sidebar-nav',
  'dual-menu': 'sidebar-mixed-nav'
}
export const tabStyles: Record<string, string> = {
  'tab-default': 'plain',
  'tab-card': 'card',
  'tab-google': 'chrome'
}

export function footerLink(value: string): string | undefined {
  if (!value) return
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value
  try {
    const url = new URL(value)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password)
      return url.href
  } catch {
    /* Keep incomplete preferences as plain text. */
  }
}
