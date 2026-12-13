import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    meta: {
      authority: [
        '/system/user',
        '/system/user-group',
        '/system/role',
        '/system/action',

        '/system/dictionary',
        '/system/developer',
        '/system/msg',
        '/system/mail-template',
      ],
      icon: 'lucide:settings',
      order: 100,
      title: 'resources.admin:system',
    },
    name: 'SystemManagement',
    path: '/system',
    children: [
      {
        component: () => import('#/views/system/user/index.vue'),
        meta: {
          authority: ['/system/user'],
          fullPathKey: false,
          icon: 'lucide:users',
          title: 'resources.admin:system:user',
        },
        name: 'SystemUser',
        path: 'user',
      },
      {
        component: () => import('#/views/system/role/index.vue'),
        meta: {
          authority: ['/system/role'],
          fullPathKey: false,
          icon: 'lucide:shield-check',
          keepAlive: true,
          title: 'resources.admin:system:role',
        },
        name: 'SystemRole',
        path: 'role',
      },
      {
        component: () => import('#/views/system/user-group/index.vue'),
        meta: {
          authority: ['/system/user-group'],
          icon: 'lucide:users-round',
          title: 'resources.admin:system:user-group',
        },
        name: 'SystemUserGroup',
        path: 'user-group',
      },
      {
        component: () => import('#/views/system/action/index.vue'),
        meta: {
          authority: ['/system/action'],
          fullPathKey: false,
          icon: 'lucide:key-round',
          title: 'resources.admin:system:action',
        },
        name: 'SystemAction',
        path: 'action',
      },
      {
        component: () => import('#/views/system/dictionary/index.vue'),
        meta: {
          authority: ['/system/dictionary'],
          icon: 'lucide:book-key',
          title: 'resources.admin:system:dictionary',
        },
        name: 'SystemDictionary',
        path: 'dictionary',
      },

      {
        path: 'mail-template',
        name: 'SystemMailTemplate',
        component: () => import('#/views/system/mail-template/index.vue'),
        meta: {
          authority: ['/system/mail-template'],
          fullPathKey: false,
          icon: 'lucide:mail',
          title: 'mail-template.title',
        },
      },
      {
        path: 'msg',
        name: 'SystemMsg',
        component: () => import('#/views/msg/index.vue'),
        meta: {
          authority: ['/system/msg'],
          icon: 'lucide:mail',
          title: 'resources.admin:system:msg',
        },
      },
      {
        component: () => import('#/views/system/developer/index.vue'),
        meta: {
          authority: ['/system/developer'],
          icon: 'lucide:code-xml',
          title: 'developer.title',
        },
        name: 'SystemDeveloper',
        path: 'developer',
      },
    ],
  },
];

export default routes;
