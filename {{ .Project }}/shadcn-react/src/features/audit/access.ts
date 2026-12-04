import type { UserInfo } from '../auth/api';

/** An audit control belongs to its granted page. */
export function hasAuditControl(user: UserInfo | null | undefined, kind:'login'|'operation', control:string) {
  if (!user || user.scope !== 'admin') return false;
  const path = `/audit/${kind}`;
  return user.permission.menus.includes(path) && user.permission.entries.some((entry) =>
    entry.menu_path === path && entry.btns.includes(`admin:btn:audit:${kind}:${control}`));
}
