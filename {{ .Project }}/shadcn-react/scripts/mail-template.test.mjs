import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanContent,
  cleanNames,
  correspondingRange,
  emptyContent,
  enabledMailLanguages,
  enabledMailLocales,
  escapeHTML,
  mailLanguageLabel,
  normalizeNames,
  parameterNames,
  renderSubject,
  resolveTemplateName,
  validateTemplate
} from '../src/features/mail-template/content.ts';
import {
  compareLines,
  hasTemplateDifferences,
  templateDifferences
} from '../src/features/mail-template/comparison.ts';
import {
  clearMailTemplateEditorLocalePreference,
  readMailTemplateEditorViewPreferences,
  writeMailTemplateEditorViewPreferences
} from '../src/features/mail-template/editor-view-preferences.ts';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value))
  };
}

test('localized draft parameter values are isolated and removed when unused', () => {
  const c = emptyContent();
  c['zh-CN'].subject = '收据 {{ amount }}';
  c['zh-CN'].preview_values = { amount: '10', old: 'deleted' };
  assert.deepEqual(cleanContent(c)['zh-CN'].preview_values, { amount: '10' });
  assert.equal(renderSubject(c['zh-CN']), '收据 10');
  assert.equal(c['en-US'].subject, '');
  assert.deepEqual(parameterNames('{{a}} {{a}} {{ b }}'), ['a', 'b']);
  assert.equal(escapeHTML('A < B & C'), 'A &lt; B &amp; C');
});

test('dynamic mail languages resolve enabled catalog locales and fallback cleanly', () => {
  const catalogLocales = [
    { tag: 'zh-CN', name: '简体中文', enabled: true },
    { tag: 'en-US', name: 'English', enabled: true },
    { tag: 'ja-JP', name: '日本語', enabled: true },
    { tag: 'fr-FR', name: 'Français', enabled: false }
  ];
  assert.deepEqual(enabledMailLocales(catalogLocales), ['zh-CN', 'en-US', 'ja-JP']);
  assert.equal(mailLanguageLabel('ja-JP', enabledMailLanguages(catalogLocales)), '日本語');
  assert.equal(mailLanguageLabel('fr-FR', [], catalogLocales), 'Français');
  assert.deepEqual(enabledMailLocales([]), ['zh-CN', 'en-US']);
});

test('multilingual names normalize, clean, and resolve by locale fallback order', () => {
  const locales = ['zh-CN', 'en-US', 'ja-JP'];
  assert.deepEqual(normalizeNames(undefined, locales, 'Legacy', 'en-US'), {
    'zh-CN': '',
    'en-US': 'Legacy',
    'ja-JP': ''
  });
  assert.deepEqual(cleanNames({ 'zh-CN': ' 通知 ', 'en-US': ' Notice ' }, locales), {
    'zh-CN': '通知',
    'en-US': 'Notice',
    'ja-JP': ''
  });
  const record = { name: 'Fallback', names: { 'zh-CN': '', 'en-US': 'Recovery Mail' } };
  assert.equal(resolveTemplateName(record, 'zh-CN', 'en-US', locales), 'Recovery Mail');
  assert.equal(resolveTemplateName({ name: 'OnlyLegacy' }, 'zh-CN', 'zh-CN', locales), 'OnlyLegacy');
});

test('bilingual insertion keeps the same slot across translated paragraphs', () => {
  const zh = '<p>你好</p>';
  const en = '<p>Hello</p>';
  assert.deepEqual(correspondingRange(zh, en, 5, 5), { start: 8, end: 8 });
  assert.equal(correspondingRange(zh, '<ul><li>Hello</li></ul>', 5, 5), undefined);
});

test('version comparison aligns unchanged lines and compares per-locale names and content', () => {
  const rows = compareLines('first\nold\nlast', 'first\nnew\nlast');
  assert.deepEqual(
    rows.filter((row) => !row.changed).map((row) => row.before?.text),
    ['first', 'last']
  );
  assert.deepEqual(
    rows.flatMap((row) => (row.before ? [row.before.text] : [])),
    ['first', 'old', 'last']
  );
  assert.deepEqual(
    rows.flatMap((row) => (row.after ? [row.after.text] : [])),
    ['first', 'new', 'last']
  );

  const published = {
    id: 1,
    created_at: 1,
    version: 1,
    name: 'Recovery',
    names: { 'zh-CN': '恢复', 'en-US': 'Recovery' },
    category: 'recovery',
    published_by: 1,
    content: emptyContent(['zh-CN', 'en-US'])
  };
  const draft = {
    id: 1,
    template_id: 'auth.recovery',
    name: 'Recovery',
    names: { 'zh-CN': '账号恢复', 'en-US': 'Recovery' },
    category: 'recovery',
    created_at: 1,
    updated_at: 2,
    revision: 2,
    published_version: 1,
    has_draft: true,
    content: emptyContent(['zh-CN', 'en-US'])
  };
  assert.equal(hasTemplateDifferences(draft, published, ['zh-CN', 'en-US']), true);
  const diffs = templateDifferences(draft, published, ['zh-CN', 'en-US']);
  assert.deepEqual(
    diffs.map((d) => d.key),
    ['zh-CN.name']
  );
});

test('drafts require at least one name, while publication validates all enabled locales', () => {
  const draft = {
    name: 'Receipt',
    names: { 'zh-CN': '收据', 'en-US': '' },
    template_id: 'order.receipt',
    content: emptyContent()
  };
  assert.equal(validateTemplate(draft, false), undefined);
  assert.deepEqual(validateTemplate(draft, true), { key: 'nameRequired', locale: 'en-US' });
  draft.names['en-US'] = 'Receipt';
  assert.deepEqual(validateTemplate(draft, true), {
    key: 'subjectRequired',
    locale: 'zh-CN',
    field: 'subject'
  });
  draft.content['zh-CN'].subject = '订单';
  draft.content['zh-CN'].html = '<p>订单</p>';
  assert.equal(validateTemplate(draft, true)?.locale, 'en-US');
  draft.content['en-US'].subject = 'Order';
  draft.content['en-US'].html = '<p>{{customer}}</p>';
  assert.equal(validateTemplate(draft, true), undefined);
  draft.content['en-US'].html = '<p>{{missing</p>';
  assert.equal(validateTemplate(draft, false)?.key, 'parameterInvalid');
});

test('editor view preferences preserve viewport while clearing locale on exit or system locale change', () => {
  const storage = memoryStorage();
  const opts = { owner: 7, storage };
  const locales = ['zh-CN', 'en-US', 'ja-JP'];
  assert.deepEqual(readMailTemplateEditorViewPreferences(locales, 'en-US', 'zh-CN', opts), {
    locale: 'en-US',
    viewport: 'desktop'
  });
  writeMailTemplateEditorViewPreferences(
    { locale: 'ja-JP', systemLocale: 'en-US', viewport: 'narrow' },
    opts
  );
  assert.deepEqual(readMailTemplateEditorViewPreferences(locales, 'en-US', 'zh-CN', opts), {
    locale: 'ja-JP',
    viewport: 'narrow'
  });
  // Changing system locale ignores stale saved locale while preserving viewport.
  assert.deepEqual(readMailTemplateEditorViewPreferences(locales, 'zh-CN', 'zh-CN', opts), {
    locale: 'zh-CN',
    viewport: 'narrow'
  });
  clearMailTemplateEditorLocalePreference(opts);
  assert.deepEqual(readMailTemplateEditorViewPreferences(locales, 'en-US', 'zh-CN', opts), {
    locale: 'en-US',
    viewport: 'narrow'
  });
});
