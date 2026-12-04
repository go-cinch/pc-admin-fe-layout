import type { ActionResourceBinding, ResourceCatalog } from '@/api/system';
import type {ReferenceTreeNode} from './resource-references';

/** Scope is a view over the complete assignment, never a replacement for it. */
export function permissionScopeView(catalog: ResourceCatalog, scope: string, selections: readonly ActionResourceBinding[], selectedOnly = false) {
  const prefix = `${scope}:`;
  const bindings = selections.filter(binding => binding.resource_key.startsWith(prefix));
  const granted = new Set(bindings.map(binding => binding.resource_key));
  return {
    resourceKeys: Object.keys(catalog.resources).filter(key => key.startsWith(prefix) && catalog.resources[key]?.kind === 'resource' && (!selectedOnly || granted.has(key))),
    bindings,
    count: bindings.length,
  };
}

/** In a read-only preview keep the paths leading to effective grants, including references. */
export function grantedPermissionTree(nodes: ReferenceTreeNode[], keys: ReadonlySet<string>): ReferenceTreeNode[] {
  return nodes.flatMap(node => {
    const children = grantedPermissionTree(node.children, keys);
    return children.length || keys.has(node.referenceTarget ?? node.key)
      ? [{ ...node, children }]
      : [];
  });
}
