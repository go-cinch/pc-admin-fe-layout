import { test } from "node:test";
import assert from "node:assert/strict";
import { permissionScopeView } from "../src/pages/System/components/permission-scope.ts";
const catalog = {
  resources: {
    "admin:group": { kind: "directory" },
    "admin:selected": { kind: "resource" },
    "admin:other": { kind: "resource" },
    "mobile:selected": { kind: "resource" },
  },
};
const selected = [
  { resource_key: "admin:selected", operation: "read" },
  { resource_key: "mobile:selected", operation: "read" },
];
test("permission detail shows only granted resources in the current scope", () => {
  assert.deepEqual(
    permissionScopeView(catalog, "admin", selected, true).resourceKeys,
    ["admin:selected"],
  );
  assert.deepEqual(
    permissionScopeView(catalog, "admin", [], true).resourceKeys,
    [],
  );
});
test("an editable assignment keeps other resources available for selection", () => {
  const view = permissionScopeView(catalog, "admin", selected);
  assert.deepEqual(view.resourceKeys, ["admin:selected", "admin:other"]);
  assert.deepEqual(view.bindings, [selected[0]]);
});

test("read-only navigation retains ancestors and references to a grant without modifying the editable tree", async () => {
  const { grantedPermissionTree } =
    await import("../src/pages/System/components/permission-scope.ts");
  const leaf = (key) => ({ key, title: key, selectable: true, children: [] });
  const selected = leaf("admin:users");
  const alias = { ...leaf("ref:users"), referenceTarget: selected.key };
  const nodes = [
    { ...leaf("admin:system"), children: [selected, leaf("admin:unused")] },
    { ...leaf("admin:links"), children: [alias] },
    leaf("admin:empty"),
  ];
  const preview = grantedPermissionTree(nodes, new Set([selected.key]));
  assert.deepEqual(
    preview.map((item) => [
      item.key,
      ...item.children.map((child) => child.key),
    ]),
    [
      ["admin:system", "admin:users"],
      ["admin:links", "ref:users"],
    ],
  );
  assert.equal(nodes[0].children.length, 2);
  assert.deepEqual(grantedPermissionTree(nodes, new Set()), []);
});
