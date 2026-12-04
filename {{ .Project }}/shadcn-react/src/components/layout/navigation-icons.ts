import { Icons, type Icon } from '@/components/icons';

export const pageIcons: Record<string, Icon> = {
  '/audit/login': Icons.login,
  '/audit/operation': Icons.activity,
  '/dashboard/overview': Icons.areaChart,
  '/dashboard/workspace': Icons.grid,
  '/msg/inbox': Icons.inbox,
  '/profile': Icons.user,
  '/system/action': Icons.key,
  '/system/developer': Icons.code,
  '/system/dictionary': Icons.book2,
  '/system/mail-template': Icons.mail,
  '/system/msg': Icons.mail,
  '/system/role': Icons.shieldCheck,
  '/system/user': Icons.users,
  '/system/user-group': Icons.usersGroup
};

export const navigationGroupIcons: Record<string, Icon> = {
  'admin:dashboard': Icons.dashboard,
  'admin:system': Icons.settings,
  'admin:audit': Icons.scan
};
