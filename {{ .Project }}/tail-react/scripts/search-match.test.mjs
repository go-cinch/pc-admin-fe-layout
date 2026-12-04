import assert from "node:assert/strict";
import { test } from "node:test";
import { searchMatchParts } from "../src/components/header/search-match.ts";

test("search highlights literal matches without changing the displayed case or punctuation", () => {
  assert.deepEqual(searchMatchParts("Log / access-log", "log"), ["", "Log", " / access-", "log", ""]);
  assert.deepEqual(searchMatchParts("计划 [v2.1] 日志", "[v2.1]"), ["计划 ", "[v2.1]", " 日志"]);
});

test("long, multiline, and unbroken result labels retain their complete display text", () => {
  const text = "专题".repeat(80) + "\n" + "longname".repeat(80) + "$";
  for (const query of ["专题", "LONGNAME", "$", "", "[missing]"]) {
    assert.equal(searchMatchParts(text, query).join(""), text);
  }
});
