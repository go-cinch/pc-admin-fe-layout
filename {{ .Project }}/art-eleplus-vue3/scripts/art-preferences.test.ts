import assert from 'node:assert/strict'
import test from 'node:test'
import { changedPreferences, footerLink, preferenceClient } from '../src/utils/art-preferences'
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
