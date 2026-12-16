import { computed, shallowRef } from 'vue'
import { resolveBrowserLocaleTag } from '@/utils/art-preferences'

export interface CatalogLocale {
  tag: string
  name: string
  enabled: boolean
}
const choices = shallowRef<CatalogLocale[]>([
  { tag: 'zh-CN', name: '简体中文', enabled: true },
  { tag: 'en-US', name: 'English', enabled: true }
])
export const defaultLanguage = shallowRef('zh-CN')
export function availableLanguages() {
  return choices.value
}
export const localeTag = (key: string) => (key === 'en' ? 'en-US' : key === 'zh' ? 'zh-CN' : key)
export const localeKey = (tag: string) => (tag === 'en-US' ? 'en' : tag === 'zh-CN' ? 'zh' : tag)
export const languageOptions = computed(() =>
  choices.value
    .filter((item) => item.enabled)
    .map((item) => ({ value: localeKey(item.tag), label: item.name }))
)
export function isEnabledLanguage(tag?: string) {
  return Boolean(tag && choices.value.some((item) => item.enabled && item.tag === tag))
}
export function enabledLanguage(tag?: string) {
  return isEnabledLanguage(tag) ? tag! : defaultLanguage.value
}
export function systemLanguage() {
  const enabledTags = choices.value.filter((item) => item.enabled && item.tag).map((item) => item.tag)
  return resolveBrowserLocaleTag(enabledTags, defaultLanguage.value)
}
export function acceptLanguages(locales?: CatalogLocale[], fallback?: string) {
  const allowed = locales?.filter((item) => item.enabled && item.tag && item.name)
  if (!allowed?.length) return
  choices.value = allowed
  defaultLanguage.value = allowed.find((item) => item.tag === fallback)?.tag ?? allowed[0].tag
}
