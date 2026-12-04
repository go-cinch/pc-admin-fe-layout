import type { AppRouteRecord } from '@/types/router'

export const profileRoutes: AppRouteRecord = {
  path: '/profile',
  name: 'Profile',
  component: '/system/user-center',
  meta: {
    title: 'menus.system.userCenter',
    icon: 'lucide:user',
    isHide: true,
    keepAlive: true
  }
}
