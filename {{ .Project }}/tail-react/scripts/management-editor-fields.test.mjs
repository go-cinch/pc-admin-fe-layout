import assert from "node:assert/strict";
import { test } from "node:test";
import { changedEditorFields } from "../src/pages/System/components/editor-payload.ts";

test("management updates compare JSON content, preserve deliberate empty values and clear roles explicitly", () => {
  const fields = [
    { key: "value", type: "json" },
    { key: "description", type: "textarea" },
    { key: "enabled", type: "boolean" },
    { key: "role_id", type: "role-select" },
  ];
  assert.deepEqual(
    changedEditorFields(
      fields,
      {
        value: '{ "b":false, "a":0 }',
        description: "",
        enabled: false,
        role_id: undefined,
      },
      {
        value: '{"a":0,"b":false}',
        description: "old",
        enabled: true,
        role_id: 3,
      },
      true,
    ),
    { description: "", enabled: false, role_id: 0 },
  );
});

test("registration credentials preserve password bytes and existing credentials use the reset flow", () => {
  const fields = [
    { key: "username", type: "text" },
    { key: "password", type: "password" },
  ];
  const draft = {
    username: "  renamed  ",
    password: "  spaces are significant  ",
  };
  assert.deepEqual(changedEditorFields(fields, draft, {}, false), {
    username: "renamed",
    password: draft.password,
  });
  assert.deepEqual(
    changedEditorFields(fields, draft, { username: "before" }, true),
    { username: "renamed" },
  );
});

test("group filtering preserves multi-select order, the ungrouped group and legacy saved URLs", async () => {
  const { selectedGroupFilter } =
    await import("../src/pages/System/components/action-group-model.ts");
  assert.deepEqual(selectedGroupFilter('["admin:team:a","","admin:team:a"]'), [
    "admin:team:a",
    "",
  ]);
  assert.deepEqual(selectedGroupFilter(undefined, ""), [""]);
  assert.deepEqual(selectedGroupFilter("invalid", "admin:team:b"), [
    "admin:team:b",
  ]);
  assert.deepEqual(selectedGroupFilter("[false]"), []);
});

test("group insertion follows the indicated side in both writing directions", async () => {
  const { groupDropEdge, reorderedGroupKeys } =
    await import("../src/pages/System/components/action-group-model.ts");
  const original = ["one", "", "three", "four"];
  const drop = (x, rtl) => reorderedGroupKeys(original, "four", "", groupDropEdge(x, 30, 80, rtl) === "after");
  assert.deepEqual(drop(36, false), ["one", "four", "", "three"]);
  assert.deepEqual(drop(105, false), ["one", "", "four", "three"]);
  assert.deepEqual(drop(36, true), ["one", "", "four", "three"]);
  assert.deepEqual(drop(105, true), ["one", "four", "", "three"]);
  assert.equal(groupDropEdge(70, 30, 80), "before");
  assert.deepEqual(original, ["one", "", "three", "four"]);
});

test("dropping on the same group, same insertion slot, or a missing group leaves order unchanged", async () => {
  const { reorderedGroupKeys } = await import("../src/pages/System/components/action-group-model.ts");
  const original = ["one", "two", "three"];
  assert.equal(reorderedGroupKeys(original, "one", "one", true), undefined);
  assert.equal(reorderedGroupKeys(original, "one", "two"), undefined);
  assert.equal(reorderedGroupKeys(original, "three", "two", true), undefined);
  assert.equal(reorderedGroupKeys(original, "missing", "two"), undefined);
  assert.equal(reorderedGroupKeys(original, "one", "missing"), undefined);
});
