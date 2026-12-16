import { reactive, watch } from 'vue'
import { useWorktabStore } from './modules/worktab'
import { clearRecentUserInfo } from '@/api/auth'
import { authClient } from '@/api/auth-service'
import { publicOptions } from '@/api/onboarding'
import { localeKey, isEnabledLanguage, enabledLanguage, systemLanguage } from '@/locales/choices'
import { i18n } from '@/locales/instance'
import { MenuTypeEnum, SystemThemeEnum } from '@/enums/appEnum'
import { useTheme } from '@/hooks/core/useTheme'
import {
  changedPreferences,
  clearArtLoginPageUIPreferences,
  extractArtLoginPageUI,
  menuLayout,
  preferenceClient,
  readArtLoginPagePreferences,
  resolveAccountGlobalPreference,
  resolveArtIncrementalUIPatch,
  tabStyles,
  writeArtLoginPagePreferences,
  type ArtPreferences
} from '@/utils/art-preferences'
import { useSettingStore } from './modules/setting'
import { useUserStore } from './modules/user'
import { setDefaultPageSize } from '@/utils/admin/preferences'

export type AuthPageLayout = 'panel-left' | 'panel-center' | 'panel-right'
export type AuthPanelPosition = 'left' | 'center' | 'right'

const authPanelStorageKey = 'art-auth-panel-position'

export function authLayoutToPanel(layout?: unknown): AuthPanelPosition | undefined {
  if (layout === 'panel-left') return 'left'
  if (layout === 'panel-center') return 'center'
  if (layout === 'panel-right') return 'right'
}

export function panelToAuthLayout(position: AuthPanelPosition): AuthPageLayout {
  if (position === 'left') return 'panel-left'
  if (position === 'center') return 'panel-center'
  return 'panel-right'
}

function rememberedAuthPanel(): AuthPanelPosition | undefined {
  try {
    const saved = localStorage.getItem(authPanelStorageKey)
    if (saved === 'left' || saved === 'center' || saved === 'right') return saved
  } catch {
    /* Optional storage access. */
  }
}

export function applyAuthPanelDataset(layout: AuthPageLayout, persist = true) {
  const position = authLayoutToPanel(layout) ?? 'right'
  if (typeof document !== 'undefined') document.documentElement.dataset.authPanel = position
  if (persist) {
    try {
      localStorage.setItem(authPanelStorageKey, position)
    } catch {
      /* Optional storage access. */
    }
  }
}

export const desktopOptions = reactive({
  authPageLayout: panelToAuthLayout(rememberedAuthPanel() ?? 'right') as AuthPageLayout,
  fullContent: false,
  showFooter: false,
  persistTabs: true,
  fullscreenForms: false,
  preferencesButtonPosition: 'auto',
  stickyPreferencesNavigation: true,
  sidebarPinned: true,
  sidebarCollapseButton: true,
  sidebarPinButton: true
})
export const desktopShortcuts = reactive({
  enable: true,
  global_search: true,
  global_logout: true,
  global_lock_screen: true,
  global_escape: false
})
type ShortcutKey = keyof typeof desktopShortcuts
const shortcutKeys = Object.keys(desktopShortcuts) as ShortcutKey[]

export function shortcutEnabled(key: Exclude<ShortcutKey, 'enable'>) {
  return desktopShortcuts.enable && desktopShortcuts[key]
}
let owner = ''
let ownerRevision = 0
let lastSaved: ArtPreferences | undefined
let serverDefaults: ArtPreferences | undefined
let applying = false
let anonymousReady = false
let pendingWrites = 0
const anonymousKey = 'art-pc-anonymous-choices'
interface AnonymousChoices {
  preferences?: ArtPreferences
  language?: string
  timezone?: string
}
function systemTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}
function isValidTimezone(value: string) {
  if (!value || value === 'Local') return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format()
    return true
  } catch {
    return false
  }
}
function anonymousChoices(): AnonymousChoices {
  try {
    return JSON.parse(sessionStorage.getItem(anonymousKey) || '{}') || {}
  } catch {
    return {}
  }
}
function applyAnonymousLanguage(language?: string) {
  const cached = readArtLoginPagePreferences().language
  const resolved = enabledLanguage(language || cached || systemLanguage())
  const key = localeKey(resolved)
  const current = i18n.global.locale
  if (typeof current !== 'string') current.value = key
  useUserStore().setLanguage(key)
}
function rememberResolvedLoginPageUI(resolved: ArtPreferences, defaults?: ArtPreferences) {
  const existing = readArtLoginPagePreferences()
  const ui = extractArtLoginPageUI(resolved)
  const nextApp =
    ui.app?.auth_page_layout &&
    (ui.app.auth_page_layout !== defaults?.app?.auth_page_layout || existing.app?.auth_page_layout)
      ? { auth_page_layout: ui.app.auth_page_layout }
      : undefined
  const nextMode =
    ui.theme?.mode && (ui.theme.mode !== defaults?.theme?.mode || existing.theme?.mode)
      ? ui.theme.mode
      : undefined
  const nextColor =
    ui.theme?.color_primary &&
    (ui.theme.color_primary !== defaults?.theme?.color_primary || existing.theme?.color_primary)
      ? ui.theme.color_primary
      : undefined
  if (nextApp || nextMode || nextColor) {
    writeArtLoginPagePreferences({
      ...(nextApp ? { app: nextApp } : {}),
      ...(nextMode || nextColor
        ? {
            theme: {
              ...(nextMode ? { mode: nextMode } : {}),
              ...(nextColor ? { color_primary: nextColor } : {})
            }
          }
        : {})
    })
  }
}
export function applyAnonymousPreferences(defaults: ArtPreferences) {
  serverDefaults = defaults
  const cached = readArtLoginPagePreferences()
  const choices = anonymousChoices()
  applyPreferences(defaults, { preserveRememberedAuthPanel: true })
  const cachedUI: ArtPreferences = {
    ...(cached.app ? { app: { ...cached.app } } : {}),
    ...(cached.theme ? { theme: { ...cached.theme } } : {})
  }
  if (Object.keys(cachedUI).length > 0) applyPreferences(cachedUI)
  if (choices.preferences) applyPreferences(choices.preferences)
  applyAnonymousLanguage(choices.language)
  const timezone =
    (choices.timezone && isValidTimezone(choices.timezone) ? choices.timezone : undefined) ??
    (cached.timezone && isValidTimezone(cached.timezone) ? cached.timezone : undefined) ??
    systemTimezone()
  localStorage.setItem('art-timezone', timezone)
  window.dispatchEvent(new CustomEvent('art-timezone-change', { detail: timezone }))
  anonymousReady = true
}
function stageChoices(update: AnonymousChoices) {
  if ((!anonymousReady && update.preferences) || applying || Boolean(owner)) return
  const choices = anonymousChoices()
  const preferences = { ...choices.preferences }
  for (const [group, fields] of Object.entries(update.preferences ?? {})) {
    preferences[group] = { ...preferences[group], ...fields }
  }
  sessionStorage.setItem(anonymousKey, JSON.stringify({ ...choices, ...update, preferences }))
}
let writes: Promise<void> = Promise.resolve()
let applyTheme: ((mode: SystemThemeEnum) => void) | undefined
export function resetPreferenceOwner() {
  ownerRevision++
  lastSaved = undefined
  owner = ''
  applyAnonymousLanguage(anonymousChoices().language)
}

export function applyPreferences(
  data: ArtPreferences,
  options: { preserveRememberedAuthPanel?: boolean } = {}
) {
  const s = useSettingStore()
  applying = true
  try {
    for (const key of shortcutKeys) {
      const value = data.shortcut_keys?.[key]
      if (typeof value === 'boolean') desktopShortcuts[key] = value
    }
    const authPanel = authLayoutToPanel(data.app?.auth_page_layout)
    if (authPanel && (!options.preserveRememberedAuthPanel || !rememberedAuthPanel())) {
      const nextLayout = panelToAuthLayout(authPanel)
      desktopOptions.authPageLayout = nextLayout
      applyAuthPanelDataset(nextLayout, !options.preserveRememberedAuthPanel)
    }
    const menu = Object.entries(menuLayout).find(([, value]) => value === data.app?.layout)
    if (typeof data.app?.layout === 'string')
      desktopOptions.fullContent = data.app.layout === 'full-content'
    if (typeof data.app?.preferences_button_position === 'string')
      desktopOptions.preferencesButtonPosition = data.app.preferences_button_position
    if (typeof data.app?.enable_sticky_preferences_navigation_bar === 'boolean')
      desktopOptions.stickyPreferencesNavigation = data.app.enable_sticky_preferences_navigation_bar
    if (typeof data.tabbar?.persist === 'boolean') desktopOptions.persistTabs = data.tabbar.persist
    if (typeof data.custom?.enable_form_fullscreen === 'boolean')
      desktopOptions.fullscreenForms = data.custom.enable_form_fullscreen
    if (typeof data.footer?.enable === 'boolean') desktopOptions.showFooter = data.footer.enable
    if (typeof data.copyright?.enable === 'boolean') s.copyrightEnabled = data.copyright.enable
    if (typeof data.copyright?.date === 'string') s.copyrightDate = data.copyright.date
    if (typeof data.copyright?.company_name === 'string')
      s.copyrightCompany = data.copyright.company_name
    if (typeof data.copyright?.company_site_link === 'string')
      s.copyrightCompanyLink = data.copyright.company_site_link
    if (typeof data.copyright?.icp === 'string') s.copyrightIcp = data.copyright.icp
    if (typeof data.copyright?.icp_link === 'string') s.copyrightIcpLink = data.copyright.icp_link
    if (menu) s.menuType = menu[0] as MenuTypeEnum
    const style = Object.entries(tabStyles).find(([, value]) => value === data.tabbar?.style_type)
    if (style) s.tabStyle = style[0]
    if (typeof data.tabbar?.enable === 'boolean') s.showWorkTab = data.tabbar.enable
    if (typeof data.sidebar?.width === 'number') s.menuOpenWidth = data.sidebar.width
    if (typeof data.sidebar?.collapsed === 'boolean') s.menuOpen = !data.sidebar.collapsed
    if (typeof data.sidebar?.expand_on_hover === 'boolean')
      desktopOptions.sidebarPinned = data.sidebar.expand_on_hover
    if (typeof data.sidebar?.collapsed_button === 'boolean')
      desktopOptions.sidebarCollapseButton = data.sidebar.collapsed_button
    if (typeof data.sidebar?.fixed_button === 'boolean')
      desktopOptions.sidebarPinButton = data.sidebar.fixed_button
    if (typeof data.breadcrumb?.enable === 'boolean') s.showCrumbs = data.breadcrumb.enable
    if (typeof data.widget?.refresh_button_position === 'string')
      s.showRefreshButton = data.widget.refresh_button_position === 'header'
    if (typeof data.theme?.color_primary === 'string') s.setElementTheme(data.theme.color_primary)
    if (typeof data.theme?.radius === 'string') s.setCustomRadius(data.theme.radius)
    const mode = data.theme?.mode
    if (mode === 'dark' || mode === 'light' || mode === 'auto')
      applyTheme?.(mode as SystemThemeEnum)
    if (typeof data.custom?.default_table_size === 'number')
      setDefaultPageSize(data.custom.default_table_size)
  } finally {
    applying = false
  }
}

export function applyAccountPreferences(
  id: string,
  data: ArtPreferences,
  metadata?: { language?: string; timezone?: string }
) {
  const first = id !== owner
  if (first) ownerRevision++
  if (first || !pendingWrites) {
    lastSaved = data
    applyPreferences(data)
  }
  owner = id
  if (first) {
    if (!desktopOptions.persistTabs) {
      const tabs = useWorktabStore()
      tabs.opened = tabs.opened.filter((tab) => tab.fixedTab)
    }
    const choices = anonymousChoices()
    sessionStorage.removeItem(anonymousKey)
    const cached = readArtLoginPagePreferences()
    const defaultsBase = publicOptions.value?.ui_preferences?.art_pc ?? serverDefaults
    const incrementalPatch = resolveArtIncrementalUIPatch(
      data,
      defaultsBase,
      choices.preferences,
      cached
    )
    const resolvedUI: ArtPreferences = {
      ...data,
      ...Object.fromEntries(
        Object.entries(incrementalPatch).map(([group, fields]) => [
          group,
          { ...data[group], ...fields }
        ])
      )
    }
    if (Object.keys(incrementalPatch).length) {
      applyPreferences(incrementalPatch)
      send({ ui_preferences: { [preferenceClient]: incrementalPatch } })
    }
    rememberResolvedLoginPageUI(resolvedUI, defaultsBase)

    const langResult = resolveAccountGlobalPreference({
      backend: metadata?.language,
      manual: choices.language,
      cached: cached.language,
      system: systemLanguage(),
      validate: isEnabledLanguage
    })
    if (langResult.shouldSave) send({ language: langResult.value })
    const key = localeKey(langResult.value)
    useUserStore().setLanguage(key)
    const currentLocale = i18n.global.locale
    if (typeof currentLocale !== 'string') currentLocale.value = key
    writeArtLoginPagePreferences({ language: langResult.value })

    const tzResult = resolveAccountGlobalPreference({
      backend: metadata?.timezone,
      manual: choices.timezone,
      cached: cached.timezone,
      system: systemTimezone(),
      validate: isValidTimezone
    })
    if (tzResult.shouldSave) send({ timezone: tzResult.value })
    localStorage.setItem('art-timezone', tzResult.value)
    window.dispatchEvent(new CustomEvent('art-timezone-change', { detail: tzResult.value }))
    writeArtLoginPagePreferences({ timezone: tzResult.value })
  }
}

function send(metadata: Record<string, unknown>) {
  const user = useUserStore()
  const account = owner,
    revision = ownerRevision
  if (applying || !account || !user.accessToken || !user.isLogin) return
  const current = () => owner === account && revision === ownerRevision && user.isLogin
  pendingWrites++
  writes = writes
    .then(async () => {
      if (!current()) return
      const { data } = await authClient.patch('/info', { metadata })
      clearRecentUserInfo()
      if (current() && data?.ui_preferences?.art_pc) {
        const saved: ArtPreferences = data.ui_preferences.art_pc
        lastSaved = saved
        rememberResolvedLoginPageUI(
          saved,
          publicOptions.value?.ui_preferences?.art_pc ?? serverDefaults
        )
      }
    })
    .catch(() => {
      if (current() && pendingWrites === 1 && metadata.ui_preferences && lastSaved)
        applyPreferences(lastSaved)
    })
    .finally(() => {
      pendingWrites--
    })
}

export function saveAccountSetting(key: 'language' | 'timezone', value: string) {
  if (key === 'language' && isEnabledLanguage(value)) {
    writeArtLoginPagePreferences({ language: value })
  } else if (key === 'timezone' && isValidTimezone(value)) {
    writeArtLoginPagePreferences({ timezone: value })
  }
  stageChoices({ [key]: value })
  send({ [key]: value })
}

export function selectAuthPageLayout(layout: AuthPageLayout) {
  const unchanged = desktopOptions.authPageLayout === layout
  desktopOptions.authPageLayout = layout
  applyAuthPanelDataset(layout, true)
  writeArtLoginPagePreferences({ app: { auth_page_layout: layout } })
  if (unchanged && !owner) {
    stageChoices({ preferences: { app: { auth_page_layout: layout } } })
  }
}

export function observePreferences() {
  const s = useSettingStore()
  applyTheme = useTheme().switchThemeStyles
  const snapshot = (): ArtPreferences => ({
    app: {
      auth_page_layout: desktopOptions.authPageLayout,
      layout: desktopOptions.fullContent ? 'full-content' : menuLayout[s.menuType],
      preferences_button_position: desktopOptions.preferencesButtonPosition,
      enable_sticky_preferences_navigation_bar: desktopOptions.stickyPreferencesNavigation
    },
    custom: { enable_form_fullscreen: desktopOptions.fullscreenForms },
    footer: { enable: desktopOptions.showFooter },
    copyright: {
      enable: s.copyrightEnabled,
      date: s.copyrightDate,
      company_name: s.copyrightCompany,
      company_site_link: s.copyrightCompanyLink,
      icp: s.copyrightIcp,
      icp_link: s.copyrightIcpLink
    },
    theme: { mode: s.systemThemeMode, color_primary: s.systemThemeColor, radius: s.customRadius },
    sidebar: {
      width: s.menuOpenWidth,
      collapsed: !s.menuOpen,
      expand_on_hover: desktopOptions.sidebarPinned,
      collapsed_button: desktopOptions.sidebarCollapseButton,
      fixed_button: desktopOptions.sidebarPinButton
    },
    breadcrumb: { enable: s.showCrumbs },
    shortcut_keys: { ...desktopShortcuts },
    widget: { refresh_button_position: s.showRefreshButton ? 'header' : 'none' },
    tabbar: {
      persist: desktopOptions.persistTabs,
      enable: s.showWorkTab,
      style_type: tabStyles[s.tabStyle] ?? 'plain'
    }
  })
  watch(
    snapshot,
    (current, previous) => {
      const patch = changedPreferences(previous, current)
      if (Object.keys(patch).length && !applying) {
        const loginUI = extractArtLoginPageUI(patch)
        if (loginUI.app || loginUI.theme) writeArtLoginPagePreferences(loginUI)
        stageChoices({ preferences: patch })
        send({ ui_preferences: { [preferenceClient]: patch } })
      }
    },
    { flush: 'sync' }
  )
  window.addEventListener('cinch-page-size-changed', () => {
    const value = Number(localStorage.getItem('go-cinch-pc-default-page-size'))
    if (value)
      send({ ui_preferences: { [preferenceClient]: { custom: { default_table_size: value } } } })
  })
}

export async function resetDesktopPreferences() {
  const user = useUserStore(),
    token = user.accessToken,
    account = owner
  await writes
  if (!account || owner !== account || token !== user.accessToken) return
  clearArtLoginPageUIPreferences()
  const { data } = await authClient.patch<{ ui_preferences: { art_pc: ArtPreferences } }>('/info', {
    metadata: { ui_preferences: { art_pc: null } }
  })
  clearRecentUserInfo()
  if (owner === account && token === user.accessToken) {
    lastSaved = data.ui_preferences.art_pc
    applyPreferences(lastSaved)
  }
}
