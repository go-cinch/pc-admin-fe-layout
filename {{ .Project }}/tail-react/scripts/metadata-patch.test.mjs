import assert from "node:assert/strict";
import { test } from "node:test";
import {
  enabledScopes,
  isCatalog,
  isResourceHidden,
  scopeKeys,
  setResourceVisibility,
  validate,
} from "../src/pages/System/developer/catalog-model.ts";
import {
  buildMetadataPatch,
  buildObjectMergePatch,
} from "../src/pages/System/developer/metadata-patch.ts";

function baseCatalog() {
  return {
    schema_version: 2,
    default_locale: "zh-CN",
    locales: [
      { tag: "zh-CN", name: "简体中文", enabled: true },
      { tag: "en-US", name: "English", enabled: true },
    ],
    scopes: [
      { key: "admin", enabled: true },
      { key: "app", enabled: true },
    ],
    group_order: ["admin:business:system"],
    operations: ["read", "create", "update", "delete"],
    resource_catalog: {
      resources: {
        "admin:dir:system": {
          kind: "directory",
          sort: 1,
          frontend_visible: true,
        },
        "admin:system:user": {
          kind: "resource",
          sort: 1,
          parent: "admin:dir:system",
          entries: {
            "admin:menu:system:user": { path: "/system/user" },
          },
          operations: {
            read: { entry_keys: ["admin:menu:system:user"], button_keys: [] },
          },
        },
      },
      buttons: {},
    },
    messages: {
      "zh-CN": {
        frontend: {
          scopes: { admin: "管理后台", app: "应用" },
          resources: {
            "admin:dir:system": "系统管理",
            "admin:system:user": "用户管理",
          },
        },
        backend: {},
      },
      "en-US": {
        frontend: {
          scopes: { admin: "Admin", app: "App" },
          resources: {
            "admin:dir:system": "System",
            "admin:system:user": "Users",
          },
        },
        backend: {},
      },
    },
  };
}

test("buildObjectMergePatch computes minimal RFC 7396 diffs and null tombstones", () => {
  const patch = buildObjectMergePatch(
    { a: 1, b: { x: "keep", y: "drop", z: "old" }, gone: true },
    { a: 1, b: { x: "keep", z: "new", added: 2 } },
  );
  assert.deepEqual(patch, {
    gone: null,
    b: { y: null, z: "new", added: 2 },
  });
});

test("buildMetadataPatch sends only changed sections with revisions", () => {
  const baseline = baseCatalog();
  const draft = structuredClone(baseline);
  draft.scopes[1].enabled = false;
  draft.resource_catalog.resources["admin:system:user"].frontend_visible = false;
  draft.messages["en-US"].frontend.resources["admin:system:user"] = "User Accounts";

  const patch = buildMetadataPatch(baseline, draft, {
    expected_revisions: { i18n: "r1", resource_catalog: "r2", scopes: "r3" },
  });
  assert.deepEqual(patch.expected_revisions, {
    i18n: "r1",
    resource_catalog: "r2",
    scopes: "r3",
  });
  assert.deepEqual(patch.scopes, [
    { key: "admin", enabled: true },
    { key: "app", enabled: false },
  ]);
  assert.equal(patch.default_locale, undefined);
  assert.equal(patch.locales, undefined);
  assert.deepEqual(patch.resource_catalog_patch, {
    resources: {
      "admin:system:user": draft.resource_catalog.resources["admin:system:user"],
    },
  });
  assert.deepEqual(patch.messages_patch, {
    "en-US": {
      frontend: {
        resources: {
          "admin:system:user": "User Accounts",
        },
      },
    },
  });
});

test("visibility and enabled scope helpers enforce invariants and allow hiding any node", () => {
  const catalog = baseCatalog();
  assert.equal(isCatalog(catalog), true);
  assert.deepEqual(scopeKeys(catalog), ["admin", "app"]);
  assert.deepEqual(enabledScopes(catalog), ["admin", "app"]);
  assert.equal(isResourceHidden(catalog.resource_catalog.resources, "admin:system:user"), false);

  setResourceVisibility(catalog.resource_catalog.resources, "admin:system:user", false);
  assert.equal(isResourceHidden(catalog.resource_catalog.resources, "admin:system:user"), true);
  // Hiding a child resource must not produce validation errors
  const issuesAfterChildHide = validate(catalog).filter((i) => !i.warning);
  assert.deepEqual(issuesAfterChildHide, []);

  // Hiding parent hides descendant even if descendant is explicitly visible
  setResourceVisibility(catalog.resource_catalog.resources, "admin:system:user", true);
  setResourceVisibility(catalog.resource_catalog.resources, "admin:dir:system", false);
  assert.equal(isResourceHidden(catalog.resource_catalog.resources, "admin:system:user"), true);

  // Disabling all scopes triggers atLeastOneEnabledScope error
  catalog.scopes = catalog.scopes.map((s) => ({ ...s, enabled: false }));
  const scopeErrors = validate(catalog).filter((i) => i.code === "atLeastOneEnabledScope");
  assert.equal(scopeErrors.length, 1);
});
