import { computed, shallowRef } from 'vue'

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
export const localeTag = (key: string) => (key === 'en' ? 'en-US' : key === 'zh' ? 'zh-CN' : key)
export const localeKey = (tag: string) => (tag === 'en-US' ? 'en' : tag === 'zh-CN' ? 'zh' : tag)
export const languageOptions = computed(() =>
  choices.value
    .filter((item) => item.enabled)
    .map((item) => ({ value: localeKey(item.tag), label: item.name }))
)
export function enabledLanguage(tag?: string) {
  return choices.value.some((item) => item.enabled && item.tag === tag)
    ? tag!
    : defaultLanguage.value
}
export function acceptLanguages(locales?: CatalogLocale[], fallback?: string) {
  const allowed = locales?.filter((item) => item.enabled && item.tag && item.name)
  if (!allowed?.length) return
  choices.value = allowed
  defaultLanguage.value = allowed.find((item) => item.tag === fallback)?.tag ?? allowed[0].tag
}
