import assert from 'node:assert/strict'
import test from 'node:test'
import {
  changedPreferences,
  clearArtLoginPageUIPreferences,
  footerLink,
  preferenceClient,
  readArtLoginPagePreferences,
  resolveAccountGlobalPreference,
  resolveArtIncrementalUIPatch,
  resolveBrowserLocaleTag,
  writeArtLoginPagePreferences
} from '../src/utils/art-preferences'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    }
  }
}

test('Art changes select only their own client and changed leaves', () => {
  assert.equal(preferenceClient, 'art_pc')
  const original = { theme: { mode: 'light', radius: '0.5' }, tabbar: { enable: true } }
  assert.deepEqual(changedPreferences(original, original), {})
  assert.deepEqual(
    changedPreferences(original, { ...original, theme: { mode: 'dark', radius: '0.5' } }),
    { theme: { mode: 'dark' } }
  )
})

test('footer links accept local paths and public HTTP(S) destinations', () => {
  assert.equal(footerLink('/company'), '/company')
  assert.equal(footerLink('https://example.com/company'), 'https://example.com/company')
  for (const value of [
    '',
    '//host.test',
    'file:///example',
    'data:,sample',
    'https://name@host.test'
  ]) {
    assert.equal(footerLink(value), undefined)
  }
})

test('browser locale resolution matches OS language before falling back to backend default', () => {
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'zh-CN', ['en-US', 'en']), 'en-US')
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'zh-CN', ['en-GB']), 'en-US')
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'en-US', ['zh-Hans-CN']), 'zh-CN')
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'zh-CN', ['ja-JP']), 'zh-CN')
})

test('login-page preference cache persists updates and clears only UI on reset', () => {
  const store = memoryStorage()
  writeArtLoginPagePreferences(
    {
      language: 'zh-CN',
      timezone: 'Asia/Tokyo',
      app: { auth_page_layout: 'panel-left' },
      theme: { mode: 'light', color_primary: '#6366f1' }
    },
    store
  )
  assert.deepEqual(readArtLoginPagePreferences(store), {
    language: 'zh-CN',
    timezone: 'Asia/Tokyo',
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'light', color_primary: '#6366f1' }
  })
  clearArtLoginPageUIPreferences(store)
  assert.deepEqual(readArtLoginPagePreferences(store), {
    language: 'zh-CN',
    timezone: 'Asia/Tokyo'
  })
})

test('post-login global preference reconciliation prioritizes backend and merges missing fields', () => {
  assert.deepEqual(
    resolveAccountGlobalPreference({
      backend: 'Asia/Shanghai',
      manual: 'Asia/Tokyo',
      cached: 'America/New_York',
      system: 'UTC'
    }),
    { value: 'Asia/Shanghai', shouldSave: false }
  )
  assert.deepEqual(
    resolveAccountGlobalPreference({
      backend: '',
      cached: 'zh-CN',
      system: 'en-US'
    }),
    { value: 'zh-CN', shouldSave: true }
  )
  assert.deepEqual(
    resolveAccountGlobalPreference({
      backend: '',
      system: 'en-US'
    }),
    { value: 'en-US', shouldSave: true }
  )
})

test('post-login UI reconciliation ignores passive display cache and applies explicit manual choices', () => {
  const defaults = {
    app: { auth_page_layout: 'panel-right' },
    theme: { mode: 'dark', color_primary: '#5d87ff' }
  }
  const serverEffective = {
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'auto', color_primary: '#5d87ff' }
  }
  const cached = {
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'light', color_primary: '#6366f1' }
  }
  assert.deepEqual(resolveArtIncrementalUIPatch(serverEffective, defaults, undefined, cached), {})
  assert.deepEqual(
    resolveArtIncrementalUIPatch(
      serverEffective,
      defaults,
      { app: { auth_page_layout: 'panel-center' }, theme: { mode: 'dark' } },
      cached
    ),
    {
      app: { auth_page_layout: 'panel-center' },
      theme: { mode: 'dark' }
    }
  )
})
