import assert from "node:assert/strict";
import { test } from "node:test";
import { menuPathConflict } from "../src/pages/System/developer/menu-path.ts";
const catalog = {
  resource_catalog: {
    resources: {
      "admin:own": { entries: { "admin:menu:own": { path: "/home" } } },
      "admin:other": { entries: { "admin:menu:other": { path: "/reports" } } },
      "mobile:other": { entries: { "mobile:menu:other": { path: "/mobile" } } },
    },
  },
};
test("editing an entry permits its current URL but catches another resource's route", () => {
  const draft = {
    original: "admin:own",
    entries: [{ key: "admin:menu:own", path: "/home" }],
  };
  assert.equal(menuPathConflict(catalog, "admin", draft), undefined);
  draft.entries[0].path = "/reports";
  assert.deepEqual(menuPathConflict(catalog, "admin", draft), {
    path: "/reports",
    owner: "admin:menu:other",
  });
});
test("route conflicts are scoped and include unsaved entries in this edit", () => {
  const entries = [{ key: "admin:menu:a", path: "/mobile" }];
  assert.equal(menuPathConflict(catalog, "admin", { entries }), undefined);
  entries.push({ key: "admin:menu:b", path: "/mobile" });
  assert.equal(
    menuPathConflict(catalog, "admin", { entries }).owner,
    "admin:menu:a",
  );
});
