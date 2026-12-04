import assert from "node:assert/strict";
import { test } from "node:test";
import { restoreTreeActionFocus } from "../src/pages/System/developer/tree-focus.ts";

test("a keyboard reorder keeps focus on the action or its row when the action becomes disabled", () => {
  const body = {};
  const affected = [];
  const label = { focus: () => affected.push("label") };
  const arrow = {
    disabled: false,
    ownerDocument: { body, activeElement: body },
    parentElement: { querySelector: () => label },
    focus: () => affected.push("arrow"),
  };
  restoreTreeActionFocus(arrow);
  arrow.disabled = true;
  restoreTreeActionFocus(arrow);
  arrow.ownerDocument.activeElement = { tagName: "INPUT" };
  restoreTreeActionFocus(arrow);
  assert.deepEqual(affected, ["arrow", "label"]);
});
