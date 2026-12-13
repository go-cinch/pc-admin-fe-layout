import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    name: 'Profile',
    path: '/profile',
    component: () => import('#/views/_core/profile/index.vue'),
    meta: {
      fullPathKey: false,
      keepAlive: true,
      reloadOnTimezoneChange: false,
      authority: ['/profile'],
      icon: 'lucide:user',
      hideInMenu: true,
      title: 'resources.admin:account:profile',
    },
  },
];

export default routes;
