import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanContent,
  cleanNames,
  correspondingRange,
  emptyContent,
  enabledMailLanguages,
  enabledMailLocales,
  escapeHTML,
  mailLanguageLabel,
  matchesPublication,
  normalizeContent,
  normalizeNames,
  parameterNames,
  renderSubject,
  resolveTemplateName,
  validParameters,
} from "../src/pages/System/MailTemplates/content.ts";
import {
  clearMailTemplateEditorLocalePreference,
  normalizeSystemMailLocale,
  readMailTemplateEditorViewPreferences,
  writeMailTemplateEditorViewPreferences,
} from "../src/pages/System/MailTemplates/editor-view-preferences.ts";

test("editing one locale does not modify the other", () => {
  const draft = emptyContent();
  draft["zh-CN"].subject = "订单 {{order}}";
  draft["zh-CN"].preview_values.order = "A-25";
  assert.equal(renderSubject(draft["zh-CN"]), "订单 A-25");
  assert.equal(draft["en-US"].subject, "");
});
test("saving prunes orphaned preview values without mutating the editor", () => {
  const draft = emptyContent();
  draft["en-US"].html = "<p>{{ name }} {{name}}</p>";
  draft["en-US"].preview_values = { name: "Alex", old: "unused" };
  assert.deepEqual(parameterNames(draft["en-US"].html), ["name"]);
  assert.deepEqual(cleanContent(draft)["en-US"].preview_values, {
    name: "Alex",
  });
  assert.equal(draft["en-US"].preview_values.old, "unused");
});
test("HTML preview parameters are escaped", () => {
  assert.equal(escapeHTML("A & <B>"), "A &amp; &lt;B&gt;");
});

test("bilingual parameter insertion maps the end of a paragraph across unequal language lengths", () => {
  const a = "<p>您好</p>",
    b = "<p>Hello</p>",
    caret = a.indexOf("</p>");
  assert.deepEqual(correspondingRange(a, b, caret, caret), {
    start: b.indexOf("</p>"),
    end: b.indexOf("</p>"),
  });
  assert.equal(
    correspondingRange(a, "<div>Hello</div>", caret, caret),
    undefined,
  );
});
test("publishing rejects unfinished parameter syntax", () => {
  const item = emptyContent()["en-US"];
  assert.equal(validParameters({ ...item, html: "<p>{{order</p>" }), false);
  assert.equal(validParameters({ ...item, html: "<p>{{order_id}}</p>" }), true);
});

test("a lost publish receipt is reconciled against both languages and does not depend on preview-value property order", () => {
  const content = emptyContent();
  content["zh-CN"].preview_values = { one: "1", two: "2" };
  const draft = { name: "Receipt", category: "notification", content };
  const version = structuredClone(draft);
  version.content["zh-CN"].preview_values = { two: "2", one: "1" };
  assert.equal(matchesPublication(draft, version), true);
  version.content["en-US"].subject = "Other";
  assert.equal(matchesPublication(draft, version), false);
});


test("dynamic mail languages and multilingual names resolve with proper fallback", () => {
  const catalogLocales = [
    { tag: "zh-CN", name: "简体中文", enabled: true },
    { tag: "en-US", name: "English", enabled: true },
    { tag: "ja-JP", name: "日本語", enabled: true },
    { tag: "fr-FR", name: "Français", enabled: false },
  ];
  const langs = enabledMailLanguages(catalogLocales);
  assert.deepEqual(
    langs.map((l) => l.tag),
    ["zh-CN", "en-US", "ja-JP"],
  );
  assert.deepEqual(enabledMailLocales(catalogLocales), ["zh-CN", "en-US", "ja-JP"]);
  assert.equal(mailLanguageLabel("ja-JP", langs), "日本語");

  const normalized = normalizeNames({ "ja-JP": "確認" }, ["zh-CN", "en-US", "ja-JP"]);
  assert.deepEqual(normalized, { "zh-CN": "", "en-US": "", "ja-JP": "確認" });
  assert.deepEqual(cleanNames({ "zh-CN": " 标题 ", "en-US": "" }, ["zh-CN", "en-US"]), {
    "zh-CN": "标题",
    "en-US": "",
  });
  assert.equal(
    resolveTemplateName(
      { name: "Legacy", names: { "en-US": "Verify Email" } },
      "ja-JP",
      "zh-CN",
      ["zh-CN", "en-US", "ja-JP"],
    ),
    "Verify Email",
  );
  const content = normalizeContent(undefined, ["zh-CN", "ja-JP"]);
  assert.deepEqual(Object.keys(content), ["zh-CN", "ja-JP"]);
});

test("matchesPublication compares multilingual names and enabled locales", () => {
  const locales = ["zh-CN", "en-US"];
  const content = emptyContent(locales);
  const draft = {
    name: "Receipt",
    names: { "zh-CN": "回执", "en-US": "Receipt" },
    category: "recovery",
    content,
  };
  const version = structuredClone(draft);
  assert.equal(matchesPublication(draft, version, locales), true);
  version.names["en-US"] = "Recovery";
  assert.equal(matchesPublication(draft, version, locales), false);
});

test("editor view preferences persist viewport across clears and reset locale on system locale change", () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  };
  try {
    assert.equal(normalizeSystemMailLocale("zh"), "zh-CN");
    assert.equal(normalizeSystemMailLocale("en"), "en-US");
    writeMailTemplateEditorViewPreferences(
      { locale: "en-US", systemLocale: "zh-CN", viewport: "narrow" },
      42,
    );
    assert.deepEqual(
      readMailTemplateEditorViewPreferences(["zh-CN", "en-US"], "zh-CN", 42),
      { locale: "en-US", viewport: "narrow" },
    );
    // Changing system locale ignores saved locale but preserves viewport
    assert.deepEqual(
      readMailTemplateEditorViewPreferences(["zh-CN", "en-US"], "en-US", 42),
      { locale: "en-US", viewport: "narrow" },
    );
    clearMailTemplateEditorLocalePreference(42);
    assert.deepEqual(
      readMailTemplateEditorViewPreferences(["zh-CN", "en-US"], "zh-CN", 42),
      { locale: "zh-CN", viewport: "narrow" },
    );
  } finally {
    globalThis.localStorage = prevStorage;
  }
});
