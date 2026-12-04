export type PreferenceValue = string | boolean | number
export type ArtPreferences = Record<string, Record<string, PreferenceValue>>
export const preferenceClient = 'art_pc'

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
