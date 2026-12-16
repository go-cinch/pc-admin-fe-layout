import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptLanguages } from '../src/locales/choices'
import {
  cleanContent,
  cleanNames,
  emptyContent,
  enabledMailLocales,
  firstTranslationError,
  normalizeNames,
  parameterNames,
  renderSubject,
  resolveTemplateName,
  templateIDPattern
} from '../src/views/system/mail-template/content'
import { templateDifferences } from '../src/views/system/mail-template/comparison'
import {
  clearMailTemplateEditorLocalePreference,
  readMailTemplateEditorViewPreferences,
  writeMailTemplateEditorViewPreferences
} from '../src/views/system/mail-template/editor-view-preferences'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    }
  }
}

test('mail drafts isolate languages and retain only parameters used by that translation', () => {
  const content = emptyContent()
  content['zh-CN']!.subject = '{{ name }} {{name}}'
  content['zh-CN']!.preview_values = { name: '用户', old: 'obsolete' }
  assert.deepEqual(parameterNames(content['zh-CN']!.subject), ['name'])
  assert.equal(renderSubject(content['zh-CN']!), '用户 用户')
  assert.deepEqual(cleanContent(content)['zh-CN']!.preview_values, { name: '用户' })
  assert.deepEqual(content['en-US']!.preview_values, {})
  assert.equal(templateIDPattern.test('order.payment'), true)
})

test('drafts allow unfinished translations and publication identifies the missing field', () => {
  const content = emptyContent()
  assert.equal(firstTranslationError(content, false), undefined)
  assert.deepEqual(firstTranslationError(content, true), {
    locale: 'zh-CN',
    field: 'subject',
    message: 'subjectRequired'
  })
  Object.assign(content['zh-CN']!, { subject: '{{ name }}', html: '<p>订单</p>' })
  content['en-US']!.subject = 'Order'
  assert.deepEqual(firstTranslationError(content, true), {
    locale: 'en-US',
    field: 'html',
    message: 'htmlRequired'
  })
  content['en-US']!.html = '<p>Order</p>'
  assert.equal(firstTranslationError(content, true), undefined)
  content['en-US']!.text = 'Hi {{name}} {{ unfinished'
  assert.deepEqual(firstTranslationError(content, false), {
    locale: 'en-US',
    field: 'text',
    message: 'parameterInvalid'
  })
})

test('multilingual names normalize, resolve by fallback chain, and participate in comparison diff', () => {
  const names = normalizeNames(undefined, ['zh-CN', 'en-US'], '  Legacy Name  ')
  assert.deepEqual(names, { 'zh-CN': 'Legacy Name', 'en-US': '' })
  assert.deepEqual(cleanNames({ 'zh-CN': ' 邮件 ', 'en-US': ' Mail ' }, ['zh-CN', 'en-US']), {
    'zh-CN': '邮件',
    'en-US': 'Mail'
  })
  assert.equal(
    resolveTemplateName({ name: 'Fallback', names: { 'zh-CN': '中文名', 'en-US': '' } }, 'en-US', 'zh-CN'),
    '中文名'
  )
  const diffs = templateDifferences(
    {
      id: 1,
      template_id: 'auth.recovery',
      name: '恢复',
      names: { 'zh-CN': '恢复', 'en-US': 'Recovery' },
      category: 'recovery',
      created_at: 1,
      updated_at: 2,
      revision: 2,
      published_version: 1,
      has_draft: true,
      content: emptyContent(['zh-CN', 'en-US'])
    },
    {
      id: 1,
      created_at: 1,
      version: 1,
      name: '旧名',
      names: { 'zh-CN': '旧名', 'en-US': 'Recovery' },
      category: 'security',
      published_by: 1,
      content: emptyContent(['zh-CN', 'en-US'])
    }
  )
  assert.deepEqual(
    diffs.map((item) => item.key),
    ['category', 'zh-CN.name']
  )
})

test('editor view preferences preserve viewport while clearing locale on list navigation or system locale change', () => {
  const store = memoryStorage()
  writeMailTemplateEditorViewPreferences(
    { locale: 'en-US', systemLocale: 'zh-CN', viewport: 'narrow' },
    store
  )
  assert.deepEqual(
    readMailTemplateEditorViewPreferences(['zh-CN', 'en-US'], 'zh-CN', store),
    { locale: 'en-US', viewport: 'narrow' }
  )
  // Switching system locale falls back to new system locale while preserving viewport.
  assert.deepEqual(
    readMailTemplateEditorViewPreferences(['zh-CN', 'en-US'], 'en-US', store),
    { locale: 'en-US', viewport: 'narrow' }
  )
  clearMailTemplateEditorLocalePreference(store)
  assert.deepEqual(
    readMailTemplateEditorViewPreferences(['zh-CN', 'en-US'], 'zh-CN', store),
    { locale: 'zh-CN', viewport: 'narrow' }
  )
})

test('dynamic enabled catalog languages drive mail template locales', () => {
  acceptLanguages(
    [
      { tag: 'zh-CN', name: '简体中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true },
      { tag: 'ja-JP', name: '日本語', enabled: true }
    ],
    'zh-CN'
  )
  assert.deepEqual(enabledMailLocales(), ['zh-CN', 'en-US', 'ja-JP'])
  acceptLanguages(
    [
      { tag: 'zh-CN', name: '简体中文', enabled: true },
      { tag: 'en-US', name: 'English', enabled: true }
    ],
    'zh-CN'
  )
})
