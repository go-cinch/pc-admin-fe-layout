import { test } from "node:test";
import assert from "node:assert/strict";
import {
  correspondingRange,
  validParameters,
  cleanContent,
  emptyContent,
  escapeHTML,
  parameterNames,
  matchesPublication,
  renderSubject,
} from "../src/pages/System/MailTemplates/content.ts";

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
