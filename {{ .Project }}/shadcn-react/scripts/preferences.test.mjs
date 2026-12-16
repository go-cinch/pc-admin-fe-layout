import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  clearLoginPageUIPreferences,
  client,
  freshEdits,
  overlay,
  footerLink,
  readLoginPagePreferences,
  resolveAccountGlobalPreference,
  resolveBrowserLocaleTag,
  resolveIncrementalUIPatch,
  writeLoginPagePreferences
} from '../src/features/preferences/model.ts';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key)
  };
}

test('shadcn patches preserve sibling preference fields', () => {
  assert.equal(client, 'shadcn_pc');
  const base={theme:{mode:'dark', builtin_type:'vercel'}, copyright:{enable:true}};
  assert.deepEqual(overlay(base,{theme:{mode:'light'}}),{theme:{mode:'light',builtin_type:'vercel'},copyright:{enable:true}});
  assert.equal(base.theme.mode,'dark');
});

test('only recent explicit anonymous changes follow login', () => {
  const now=90_000_000;
  assert.deepEqual(freshEdits({'theme.mode':{value:'dark',at:now},'theme.builtin_type':{value:'discord',at:0},
    'copyright.enable':{value:false,at:now-12}},now),{theme:{mode:'dark'},copyright:{enable:false}});
});

test('footer links allow ordinary web and local paths',()=>{
  assert.equal(footerLink('/company'),'/company');
  assert.equal(footerLink('https://example.com/company'),'https://example.com/company');
  for(const input of ['','//other.invalid','data:text/plain,invalid','https://name:password@example.invalid'])
    assert.equal(footerLink(input),undefined);
});

test('browser locale resolution uses OS language before backend default', () => {
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'zh-CN', ['en-US', 'en']), 'en-US');
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'en-US', ['zh-CN']), 'zh-CN');
  assert.equal(resolveBrowserLocaleTag(['zh-CN', 'en-US'], 'zh-CN', ['fr-FR']), 'zh-CN');
});

test('login-page preference cache persists across reloads and clears only UI on reset', () => {
  const store = memoryStorage();
  writeLoginPagePreferences(
    {
      language: 'zh-CN',
      timezone: 'Asia/Tokyo',
      app: { auth_page_layout: 'panel-left' },
      theme: { mode: 'light', builtin_type: 'claude' }
    },
    store
  );
  assert.deepEqual(readLoginPagePreferences(store), {
    language: 'zh-CN',
    timezone: 'Asia/Tokyo',
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'light', builtin_type: 'claude' }
  });
  clearLoginPageUIPreferences(store);
  assert.deepEqual(readLoginPagePreferences(store), {
    language: 'zh-CN',
    timezone: 'Asia/Tokyo'
  });
});

test('post-login reconciliation prioritizes backend metadata and merges missing frontend increments', () => {
  assert.deepEqual(
    resolveAccountGlobalPreference({
      backend: 'Asia/Shanghai',
      cached: 'Asia/Tokyo',
      system: 'UTC'
    }),
    { value: 'Asia/Shanghai', shouldSave: false }
  );
  assert.deepEqual(
    resolveAccountGlobalPreference({
      backend: '',
      cached: 'zh-CN',
      system: 'en-US'
    }),
    { value: 'zh-CN', shouldSave: true }
  );
  const defaults = {
    app: { auth_page_layout: 'panel-right' },
    theme: { mode: 'dark', builtin_type: 'vercel' }
  };
  const serverEffective = {
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'light', builtin_type: 'vercel' }
  };
  const cached = {
    app: { auth_page_layout: 'panel-left' },
    theme: { mode: 'auto', builtin_type: 'claude' }
  };
  assert.deepEqual(resolveIncrementalUIPatch(serverEffective, defaults, undefined, cached), {});
  assert.deepEqual(
    resolveIncrementalUIPatch(
      serverEffective,
      defaults,
      { app: { auth_page_layout: 'panel-center' }, theme: { mode: 'dark' } },
      cached
    ),
    {
      app: { auth_page_layout: 'panel-center' },
      theme: { mode: 'dark' }
    }
  );
});
