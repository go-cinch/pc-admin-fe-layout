import type { UserInfo } from '../auth/api';
import type { ResourceKind } from './types';

export function hasManagementPage(user: UserInfo | null | undefined, resource: ResourceKind) {
  return !!user && user.scope === 'admin' && user.permission.menus.includes(`/system/${resource}`);
}

/** A page entry grants the initial read, never every control on that page. */
export function hasManagementControl(user: UserInfo | null | undefined, resource: ResourceKind, control: string) {
  if (!hasManagementPage(user, resource) || !user) return false;
  return user.permission.entries.some((entry) => entry.menu_path === `/system/${resource}` &&
    entry.btns.includes(`admin:btn:system:${resource}:${control}`));
}

/** Each group-member operation uses its own granted control. */
export function groupMemberAccess(user: UserInfo | null | undefined) {
  return {
    view: hasManagementControl(user, 'user-group', 'view-members'),
    add: hasManagementControl(user, 'user-group', 'add-members'),
    remove: hasManagementControl(user, 'user-group', 'remove-members')
  };
}

export function authorizedGroupMemberDelta(user: UserInfo | null | undefined, added: number[], removed: number[]) {
  const access = groupMemberAccess(user);
  return {
    ...(access.add && added.length ? { add_user_ids: [...added] } : {}),
    ...(access.remove && removed.length ? { remove_user_ids: [...removed] } : {})
  };
}
