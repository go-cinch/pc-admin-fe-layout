import type { AppRouteRecord } from '@/types/router'

export const systemRoutes: AppRouteRecord = {
  path: '/system',
  name: 'System',
  component: '/index/index',
  meta: {
    title: 'menus.system.title',
    icon: 'lucide:settings',
    roles: [
      '*',
      '/system/user',
      '/system/user-group',
      '/system/role',
      '/system/action',
      '/system/dictionary',
      '/system/mail-template',
      '/system/msg',
      '/system/developer'
    ]
  },
  children: [
    {
      path: 'developer',
      name: 'SystemDeveloper',
      component: '/system/developer',
      meta: {
        title: 'menus.system.developer',
        icon: 'lucide:code-xml',
        roles: ['*', '/system/developer'],
        keepAlive: true
      }
    },
    {
      path: 'user',
      name: 'SystemUser',
      component: '/system/user',
      meta: {
        title: 'menus.system.user',
        icon: 'lucide:users',
        roles: ['*', '/system/user'],
        keepAlive: true
      }
    },
    {
      path: 'role',
      name: 'SystemRole',
      component: '/system/role',
      meta: {
        title: 'menus.system.role',
        icon: 'lucide:shield-check',
        roles: ['*', '/system/role'],
        keepAlive: true
      }
    },
    {
      path: 'user-group',
      name: 'SystemUserGroup',
      component: '/system/user-group',
      meta: {
        title: 'menus.system.userGroup',
        icon: 'lucide:users-round',
        roles: ['*', '/system/user-group'],
        keepAlive: true
      }
    },
    {
      path: 'action',
      name: 'SystemAction',
      component: '/system/action',
      meta: {
        title: 'menus.system.action',
        icon: 'lucide:key-round',
        roles: ['*', '/system/action'],
        keepAlive: true
      }
    },
    {
      path: 'dictionary',
      name: 'SystemDictionary',
      component: '/system/dictionary',
      meta: {
        title: 'menus.system.dictionary',
        icon: 'lucide:book-key',
        roles: ['*', '/system/dictionary'],
        keepAlive: true
      }
    },

    {
      path: 'mail-template',
      name: 'SystemMailTemplate',
      component: '/system/mail-template',
      meta: {
        title: 'mailTemplate.title',
        icon: 'lucide:mail',
        roles: ['*', '/system/mail-template']
      }
    },
    {
      path: 'msg',
      name: 'SystemMsg',
      component: '/system/msg',
      meta: {
        title: 'menus.system.msg',
        icon: 'lucide:mail',
        roles: ['*', '/system/msg'],
        keepAlive: true
      }
    }
  ]
}
