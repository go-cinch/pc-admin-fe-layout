import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterGrantableCatalog,
  filterGrantablePermissionCatalog,
} from "../src/pages/System/components/grantable-catalog.ts";
import { canManageRecord } from "../src/pages/System/components/assignment-policy.ts";

function sampleResourceCatalog() {
  return {
    resources: {
      "admin:dir:system": { kind: "directory" },
      "admin:dir:empty": {
        kind: "directory",
        references: ["admin:system:user"],
        reference_operations: { "admin:system:user": ["create"] },
      },
      "admin:system:user": {
        kind: "resource",
        parent: "admin:dir:system",
        entries: { "admin:menu:system:user": { path: "/system/user" } },
        operations: {
          read: { entry_keys: ["admin:menu:system:user"], button_keys: ["admin:btn:user:read"] },
          create: { entry_keys: [], button_keys: ["admin:btn:user:create"] },
        },
      },
      "app:profile": {
        kind: "resource",
        operations: {
          read: { entry_keys: [], button_keys: [] },
        },
      },
    },
    buttons: {
      "admin:btn:user:read": { kind: "button" },
      "admin:btn:user:create": { kind: "button" },
    },
  };
}

test("filterGrantableCatalog keeps only caller-grantable operations and prunes empty references & directories", () => {
  const catalog = sampleResourceCatalog();
  const filtered = filterGrantableCatalog(
    catalog,
    {
      super: false,
      catalog_admin_scopes: [],
      bindings: [
        {
          resource_key: "admin:system:user",
          operation: "read",
          feature_keys: ["admin:btn:user:read"],
        },
      ],
    },
    { mode: "assignment" },
  );

  // User read is kept, create is filtered out
  assert.deepEqual(Object.keys(filtered.resources["admin:system:user"].operations ?? {}), ["read"]);
  assert.deepEqual(filtered.resources["admin:system:user"].operations.read.button_keys, [
    "admin:btn:user:read",
  ]);
  // Directory whose only reference pointed to "create" is pruned
  assert.equal(filtered.resources["admin:dir:empty"], undefined);
  // Unassigned scope resource is removed
  assert.equal(filtered.resources["app:profile"], undefined);
  // Active ancestor directory is preserved
  assert.ok(filtered.resources["admin:dir:system"]);
});

test("filterGrantableCatalog allows catalog_admin_scopes in definition mode and respects keepBindings", () => {
  const catalog = sampleResourceCatalog();
  const defFiltered = filterGrantableCatalog(
    catalog,
    {
      super: false,
      catalog_admin_scopes: ["app"],
      bindings: [],
    },
    { mode: "definition" },
  );
  assert.ok(defFiltered.resources["app:profile"]);
  assert.equal(defFiltered.resources["admin:system:user"], undefined);

  const kept = filterGrantableCatalog(
    catalog,
    { super: false, bindings: [] },
    {
      mode: "assignment",
      keepBindings: [
        {
          resource_key: "admin:system:user",
          operation: "read",
          feature_keys: ["admin:btn:user:read"],
        },
      ],
    },
  );
  assert.ok(kept.resources["admin:system:user"]?.operations?.read);
});

test("filterGrantablePermissionCatalog narrows scopes to enabled & grantable for non-super", () => {
  const catalog = {
    scopes: ["admin", "app"],
    enabled_scopes: ["admin", "app"],
    operations: ["read", "create", "update"],
    resource_catalog: sampleResourceCatalog(),
    grantable: {
      super: false,
      catalog_admin_scopes: [],
      bindings: [
        {
          resource_key: "admin:system:user",
          operation: "read",
          feature_keys: ["admin:btn:user:read"],
        },
      ],
    },
  };
  const filtered = filterGrantablePermissionCatalog(catalog, { mode: "assignment" });
  assert.deepEqual(filtered.enabled_scopes, ["admin"]);
  assert.deepEqual(filtered.scopes, ["admin"]);
  assert.ok(filtered.resource_catalog.resources["admin:system:user"]);
  assert.equal(filtered.resource_catalog.resources["app:profile"], undefined);
});

test("canManageRecord enforces backend manageable flag across resources", () => {
  assert.equal(canManageRecord("user", { manageable: false }, true, true), false);
  assert.equal(canManageRecord("role", { manageable: true }, false, false), true);
  assert.equal(canManageRecord("action", { manageable: false }, true, true), false);
  assert.equal(
    canManageRecord("action", { word: "admin:all", config: { permission_scope: "*" } }, false, false),
    false,
  );
  assert.equal(
    canManageRecord("action", { word: "admin:all", config: { permission_scope: "*" } }, true, false),
    true,
  );
});
