import type { Catalog, ResourceEditor } from "./catalog-model";

/** Routes can share an underlying entry via entry_keys, but cannot redeclare its URL. */
export function menuPathConflict(
  catalog: Catalog,
  scope: string,
  draft: ResourceEditor,
) {
  const owners = new Map<string, string>();
  for (const [key, node] of Object.entries(
    catalog.resource_catalog.resources,
  )) {
    if (key === draft.original || !key.startsWith(scope + ":")) continue;
    for (const [menu, entry] of Object.entries(node.entries ?? {}))
      owners.set(entry.path, menu);
  }
  for (const entry of draft.entries) {
    const path = entry.path.trim();
    if (!path) continue;
    const owner = owners.get(path);
    if (owner) return { path, owner };
    owners.set(path, entry.key);
  }
}
