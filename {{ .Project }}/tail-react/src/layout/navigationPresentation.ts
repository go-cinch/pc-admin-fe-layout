import type { PermissionNavigation } from "@/api/auth";
import {
  ActivityIcon,
  BookKeyIcon,
  ChartAreaIcon,
  CodeXmlIcon,
  GearIcon,
  InboxIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  LogInIcon,
  MailIcon,
  ScanSearchIcon,
  ShieldCheckIcon,
  UsersIcon,
  UserStrokeIcon,
  UsersRoundIcon,
  WorkspaceIcon,
} from "@/icons";

const navigation = {
  "/dashboard": { label: "dashboard.title", Icon: LayoutDashboardIcon },
  "/dashboard/overview": { label: "dashboard.overview", Icon: ChartAreaIcon },
  "/dashboard/workspace": { label: "dashboard.workspace", Icon: WorkspaceIcon },
  "/system": { label: "nav.management", Icon: GearIcon },
  "/system/developer": { label: "developer.title", Icon: CodeXmlIcon },
  "/system/user": { label: "system.users", Icon: UsersIcon },
  "/system/user-group": { label: "system.userGroups", Icon: UsersRoundIcon },
  "/system/role": { label: "system.roles", Icon: ShieldCheckIcon },
  "/system/action": { label: "system.actions", Icon: KeyRoundIcon },
  "/system/dictionary": { label: "system.dictionaries", Icon: BookKeyIcon },
  "/system/mail-template": { label: "mail.title", Icon: MailIcon },
  "/system/msg": { label: "nav.message", Icon: MailIcon },
  "/msg/inbox": { label: "msg.inbox", Icon: InboxIcon },
  "/audit": { label: "pc.audit.menu", Icon: ScanSearchIcon },
  "/audit/login": { label: "pc.audit.login", Icon: LogInIcon },
  "/audit/operation": { label: "pc.audit.operation", Icon: ActivityIcon },
  "/profile": { label: "profile.title", Icon: UserStrokeIcon },
};

export function navigationPresentation(path: string | undefined) {
  return path && Object.hasOwn(navigation, path) ? navigation[path as keyof typeof navigation] : undefined;
}

export function navigationNodePresentation(node: PermissionNavigation) {
  const firstPath = navigationLeaf(node);
  const groupPath = firstPath && "/" + firstPath.split("/")[1];
  return navigationPresentation(node.menu_path ?? groupPath) ?? { label: node.resource_key, Icon: GearIcon };
}

export function navigationLeaf(node: PermissionNavigation): string | undefined {
  if (node.menu_path) return node.menu_path;
  for (const child of node.children ?? []) {
    const path = navigationLeaf(child);
    if (path) return path;
  }
}

export function menuRoots(navigationNodes: PermissionNavigation[] | undefined, permittedPaths: string[]) {
  if (navigationNodes) return navigationNodes;

  const roots: PermissionNavigation[] = [];
  const groups = new Map<string, PermissionNavigation>();
  for (const path of permittedPaths) {
    if (path === "/profile" || !navigationPresentation(path) || Object.keys(navigation).some((key) => key.startsWith(path + "/"))) continue;
    const node = { resource_key: path, menu_path: path };
    const groupPath = "/" + path.split("/")[1];
    if (!navigationPresentation(groupPath) || groupPath === path) {
      roots.push(node);
      continue;
    }
    let group = groups.get(groupPath);
    if (!group) {
      group = { resource_key: groupPath, children: [] };
      groups.set(groupPath, group);
      roots.push(group);
    }
    group.children!.push(node);
  }
  return roots;
}

export function navigationTrail(
  nodes: PermissionNavigation[],
  path: string,
): PermissionNavigation[] {
  for (const node of nodes) {
    if (node.menu_path === path) return [node];
    const children = node.children && navigationTrail(node.children, path);
    if (children?.length) return [node, ...children];
  }
  return [];
}
