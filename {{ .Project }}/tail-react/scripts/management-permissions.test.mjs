import { test } from "node:test";
import assert from "node:assert/strict";
import { canSystemControl } from "../src/utils/admin/system-permissions.ts";
import {
  authorizedEditorPayload,
  canManageDefinition,
} from "../src/pages/System/components/assignment-policy.ts";
test("delegated action management follows the individual granted controls", () => {
  const granted = new Set([
    "admin:btn:system:action:create",
    "admin:btn:system:action:create-group",
  ]);
  const access = {
    canMenu: (path) => path === "/system/action",
    canButton: (key) => granted.has(key),
  };
  assert.equal(canSystemControl(access, "action", "create"), true);
  assert.equal(canSystemControl(access, "action", "delete"), false);
  assert.equal(
    canSystemControl({ ...access, canMenu: () => false }, "action", "create"),
    false,
  );
});
test("ordinary edits preserve protected credentials and builtin definitions", () => {
  const body = {
    username: "existing",
    password: "unchanged",
    role_id: 7,
    action_bindings: [],
  };
  assert.deepEqual(authorizedEditorPayload("user", body, true, false, true), {
    role_id: 7,
    action_bindings: [],
  });
  assert.deepEqual(
    authorizedEditorPayload("user", body, false, false, true),
    {},
  );
  assert.equal(canManageDefinition("", "all", false, false, "*"), false);
});
