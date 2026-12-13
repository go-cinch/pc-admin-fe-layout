import type { RouteRecordRaw } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';

const BasicLayout = () => import('#/layouts/basic.vue');
const AuthPageLayout = () => import('#/layouts/auth.vue');
/** 全局404页面 */
const fallbackNotFoundRoute: RouteRecordRaw = {
  component: () => import('#/views/_core/fallback/not-found.vue'),
  meta: {
    hideInBreadcrumb: true,
    hideInMenu: true,
    hideInTab: true,
    title: '404',
  },
  name: 'FallbackNotFound',
  path: '/:path(.*)*',
};

/** 基本路由，这些路由是必须存在的 */
const coreRoutes: RouteRecordRaw[] = [
  /**
   * 根路由
   * 使用基础布局，作为所有页面的父级容器，子级就不必配置BasicLayout。
   * 此路由必须存在，且不应修改
   */
  {
    component: BasicLayout,
    meta: {
      hideInBreadcrumb: true,
      title: 'Root',
    },
    name: 'Root',
    path: '/',
    redirect: preferences.app.defaultHomePath,
    children: [
      {
        name: 'PersonalProfileFallback',
        path: 'profile',
        component: () => import('#/views/_core/profile/index.vue'),
        meta: {
          hideInMenu: true,
          fullPathKey: false,
          keepAlive: true,
          reloadOnTimezoneChange: false,
          title: 'page.profile.title',
        },
      },
      {
        name: 'PermissionForbidden',
        path: 'forbidden',
        component: () => import('#/views/_core/fallback/forbidden.vue'),
        meta: { hideInMenu: true, hideInTab: true, title: '403' },
      },
    ],
  },
  {
    component: AuthPageLayout,
    meta: {
      hideInTab: true,
      ignoreAccess: true,
      title: 'Authentication',
    },
    name: 'Authentication',
    path: '/auth',
    redirect: LOGIN_PATH,
    children: [
      {
        name: 'UnbindEmail',
        path: 'unbind-email',
        component: () =>
          import('#/views/_core/authentication/unbind-email.vue'),
        meta: { title: 'email-auth.unlink' },
      },
      {
        name: 'RecoverEmail',
        path: 'recover-email',
        component: () =>
          import('#/views/_core/authentication/recover-email.vue'),
        meta: { title: 'email-auth.recoverTitle' },
      },
      {
        name: 'BindEmail',
        path: 'bind-email',
        component: () => import('#/views/_core/authentication/bind-email.vue'),
        meta: { title: 'email-auth.bindTitle' },
      },
      {
        name: 'BindTOTP',
        path: 'bind-totp',
        component: () => import('#/views/_core/authentication/bind-totp.vue'),
        meta: { title: 'verification.enrollTitle' },
      },
      {
        name: 'ResetPassword',
        path: 'reset-password',
        component: () =>
          import('#/views/_core/authentication/reset-password.vue'),
        meta: { title: 'app.resetPassword.title' },
      },
      {
        name: 'Login',
        path: 'login',
        component: () => import('#/views/_core/authentication/login.vue'),
        meta: {
          title: 'page.auth.login',
        },
      },
      {
        name: 'Register',
        path: 'register',
        component: () => import('#/views/_core/authentication/register.vue'),
        meta: {
          title: 'page.auth.register',
        },
      },
    ],
  },
];

export { coreRoutes, fallbackNotFoundRoute };
