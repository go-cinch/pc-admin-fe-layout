import type {
  ActionResourceBinding,
  GrantableCatalog,
  PermissionCatalog,
  ResourceCatalog,
  ResourceNode,
  ResourceOperation,
} from '@/api/system';
import { permissionOperations } from './resource-catalog.ts';
import {
  availableReferenceOperations,
  referenceResourceBindings,
} from './resource-references.ts';

export interface FilterGrantableOptions {
  mode: 'assignment' | 'definition';
  keepBindings?: readonly ActionResourceBinding[];
}

function buildAllowedMap(
  catalog: ResourceCatalog,
  grantable: GrantableCatalog,
  keepBindings: readonly ActionResourceBinding[] = [],
) {
  const allowed = new Map<string, Map<string, Set<string>>>();
  const add = (binding: ActionResourceBinding) => {
    let ops = allowed.get(binding.resource_key);
    if (!ops) {
      ops = new Map<string, Set<string>>();
      allowed.set(binding.resource_key, ops);
    }
    let features = ops.get(binding.operation);
    if (!features) {
      features = new Set<string>();
      ops.set(binding.operation, features);
    }
    const keys =
      binding.feature_keys ??
      catalog.resources[binding.resource_key]?.operations?.[binding.operation]
        ?.button_keys ??
      [];
    for (const key of keys) features.add(key);
  };
  for (const binding of grantable.bindings ?? []) add(binding);
  for (const binding of keepBindings) add(binding);
  return allowed;
}

export function filterGrantableCatalog(
  catalog: ResourceCatalog,
  grantable: GrantableCatalog | undefined,
  options: FilterGrantableOptions,
): ResourceCatalog {
  if (!grantable || grantable.super) return catalog;
  const adminScopes = new Set(
    options.mode === 'definition' ? (grantable.catalog_admin_scopes ?? []) : [],
  );
  const allowed = buildAllowedMap(catalog, grantable, options.keepBindings);

  const resources: Record<string, ResourceNode> = {};
  for (const [key, node] of Object.entries(catalog.resources)) {
    const scope = key.split(':')[0] ?? '';
    if (adminScopes.has(scope)) {
      resources[key] = node;
      continue;
    }
    if (node.kind === 'directory') {
      resources[key] = { ...node };
      continue;
    }
    const ops = allowed.get(key);
    if (!ops) continue;
    const allowWildcard = node.permission_scope === '*' && ops.has('*');
    const nextOperations: Record<string, ResourceOperation> = {};
    for (const [operation, spec] of Object.entries(node.operations ?? {})) {
      const allowedFeatures = ops.get(operation);
      if (!allowedFeatures) continue;
      const specButtons = spec.button_keys ?? [];
      const buttonKeys = specButtons.filter((btn) =>
        allowedFeatures.has(btn),
      );
      if (specButtons.length > 0 && buttonKeys.length === 0) continue;
      nextOperations[operation] = {
        entry_keys: [...(spec.entry_keys ?? [])],
        button_keys: buttonKeys,
      };
    }
    if (!allowWildcard && Object.keys(nextOperations).length === 0) continue;
    const filteredNode: ResourceNode = {
      ...node,
      operations: nextOperations,
    };
    if (allowWildcard) filteredNode.permission_scope = '*';
    else delete filteredNode.permission_scope;
    resources[key] = filteredNode;
  }

  // Prune invalid references and empty directories iteratively until stable.
  let changed = true;
  while (changed) {
    changed = false;
    const currentCatalog: ResourceCatalog = {
      resources,
      buttons: catalog.buttons,
    };
    for (const [key, node] of Object.entries(resources)) {
      const scope = key.split(':')[0] ?? '';
      if (node.kind !== 'directory' || adminScopes.has(scope)) continue;
      if (node.references?.length) {
        const nextRefs: string[] = [];
        const nextRefOps: Record<string, string[]> = {};
        for (const target of node.references) {
          if (!resources[target]) continue;
          const explicit = node.reference_operations?.[target];
          const supported = availableReferenceOperations(
            currentCatalog,
            target,
          );
          const effective = explicit
            ? explicit.filter((op) => supported.includes(op))
            : supported;
          if (effective.length === 0) continue;
          const resolved = referenceResourceBindings(
            currentCatalog,
            target,
            explicit ? effective : [...permissionOperations, '*'],
          );
          if (resolved.size === 0) continue;
          nextRefs.push(target);
          if (explicit) nextRefOps[target] = effective;
        }
        if (nextRefs.length !== node.references.length) changed = true;
        node.references = nextRefs;
        if (node.reference_operations) {
          node.reference_operations =
            Object.keys(nextRefOps).length > 0 ? nextRefOps : undefined;
        }
      }
      if (node.child_order?.length) {
        const refSet = new Set(node.references ?? []);
        const nextOrder = node.child_order.filter((item) =>
          item.kind === 'reference'
            ? refSet.has(item.key)
            : resources[item.key]?.parent === key,
        );
        if (nextOrder.length !== node.child_order.length) {
          node.child_order = nextOrder;
          changed = true;
        }
      }
    }

    const parentsWithChildren = new Set<string>();
    for (const node of Object.values(resources)) {
      if (node.parent && resources[node.parent])
        parentsWithChildren.add(node.parent);
    }
    for (const [key, node] of Object.entries(resources)) {
      const scope = key.split(':')[0] ?? '';
      if (node.kind !== 'directory' || adminScopes.has(scope)) continue;
      const hasChildren =
        parentsWithChildren.has(key) || (node.references?.length ?? 0) > 0;
      if (!hasChildren) {
        delete resources[key];
        changed = true;
      }
    }
  }

  return {
    resources,
    buttons: catalog.buttons,
  };
}

export function filterGrantablePermissionCatalog(
  document: PermissionCatalog,
  options: FilterGrantableOptions,
): PermissionCatalog {
  if (!document.grantable || document.grantable.super) return document;
  const resource_catalog = filterGrantableCatalog(
    document.resource_catalog,
    document.grantable,
    options,
  );
  const adminScopes = new Set(
    options.mode === 'definition'
      ? (document.grantable.catalog_admin_scopes ?? [])
      : [],
  );
  const activeScopes = new Set<string>(adminScopes);
  for (const [key, node] of Object.entries(resource_catalog.resources)) {
    if (node.kind === 'resource') {
      const scope = key.split(':')[0];
      if (scope) activeScopes.add(scope);
    }
  }
  const baseScopes = document.enabled_scopes?.length
    ? document.enabled_scopes
    : document.scopes;
  const filteredEnabled = baseScopes.filter((scope) => activeScopes.has(scope));
  const enabled_scopes =
    filteredEnabled.length > 0 ? filteredEnabled : baseScopes.slice(0, 1);
  return {
    ...document,
    enabled_scopes,
    scopes: document.scopes.filter(
      (scope) => activeScopes.has(scope) || enabled_scopes.includes(scope),
    ),
    resource_catalog,
  };
}
