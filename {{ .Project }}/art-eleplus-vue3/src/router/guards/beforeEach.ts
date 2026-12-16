/**
 * 路由全局前置守卫模块
 *
 * 提供完整的路由导航守卫功能
 *
 * ## 主要功能
 *
 * - 登录状态验证和重定向
 * - 动态路由注册和权限控制
 * - 菜单数据获取和处理（前端/后端模式）
 * - 用户信息获取和缓存
 * - 页面标题设置
 * - 工作标签页管理
 * - 进度条和加载动画控制
 * - 静态路由识别和处理
 * - 错误处理和异常跳转
 *
 * ## 使用场景
 *
 * - 路由跳转前的权限验证
 * - 动态菜单加载和路由注册
 * - 用户登录状态管理
 * - 页面访问控制
 * - 路由级别的加载状态管理
 *
 * ## 工作流程
 *
 * 1. 检查登录状态，未登录跳转到登录页
 * 2. 首次访问时获取用户信息和菜单数据
 * 3. 根据权限动态注册路由
 * 4. 设置页面标题和工作标签页
 * 5. 处理根路径重定向到首页
 * 6. 未匹配路由跳转到 404 页面
 *
 * @module router/guards/beforeEach
 * @author Art Design Pro Team
 */
import {
  START_LOCATION,
  type Router,
  type RouteLocationNormalized,
  type NavigationGuardNext
} from 'vue-router'
import type { AppRouteRecord } from '@/types/router'
import { nextTick } from 'vue'
import NProgress from 'nprogress'
import { useSettingStore } from '@/store/modules/setting'
import { useUserStore } from '@/store/modules/user'
import { useMenuStore } from '@/store/modules/menu'
import { setWorktab } from '@/utils/navigation'
import { setPageTitle } from '@/utils/router'
import { routeModules } from '../modules'
import { RoutesAlias } from '../routesAlias'
import { staticRoutes } from '../routes/staticRoutes'
import { loadingService } from '@/utils/ui'
import { useCommon } from '@/hooks/core/useCommon'
import { useWorktabStore } from '@/store/modules/worktab'
import { loadOptions, sessionStep } from '@/api/onboarding'
import { localDestination, onboardingPath } from '@/utils/onboarding'
import { fetchGetUserInfo } from '@/api/auth'
import { ApiStatus } from '@/utils/http/status'
import { isHttpError } from '@/utils/http/error'
import { RouteRegistry, MenuProcessor, IframeRouteManager, RoutePermissionValidator } from '../core'

// 路由注册器实例
let routeRegistry: RouteRegistry | null = null

// 菜单处理器实例
const menuProcessor = new MenuProcessor()

function registeredPaths(routes: AppRouteRecord[], parent = ''): string[] {
  return routes.flatMap((route) => {
    const path = route.path.startsWith('/')
      ? route.path
      : parent.replace(/\/$/, '') + '/' + route.path
    return [path, ...registeredPaths(route.children ?? [], path)]
  })
}
const businessPaths = new Set(registeredPaths(routeModules))

// 跟踪是否需要关闭 loading
let pendingLoading = false
let loadingToken = 0

// 路由初始化失败标记，防止死循环
// 一旦设置为 true，只有刷新页面或重新登录才能重置
let routeInitFailed = false

// 路由初始化进行中标记，防止并发请求
let routeInitialization: Promise<AppRouteRecord[] | null> | null = null
let routeInitVersion = 0
let latestInitNavigation = 0

/**
 * 获取 pendingLoading 状态
 */
export function getPendingLoading(): boolean {
  return pendingLoading
}

/**
 * 重置 pendingLoading 状态
 */
export function resetPendingLoading(): void {
  pendingLoading = false
}

/**
 * 开启全局路由过渡 loading（登录成功后、动态路由加载前调用）
 */
export function beginRouteLoading(): void {
  pendingLoading = true
  loadingToken++
  loadingService.showLoading()
}

/**
 * 安全关闭全局路由过渡 loading（避免重复调用或竞态导致遮罩常驻）
 */
export function closeRouteLoading(): void {
  if (!pendingLoading && !loadingService.isLoading?.()) return
  pendingLoading = false
  const token = loadingToken
  nextTick(() => {
    if (token === loadingToken && !pendingLoading) {
      loadingService.hideLoading()
    }
  })
}

/**
 * 获取路由初始化失败状态
 */
export function getRouteInitFailed(): boolean {
  return routeInitFailed
}

/**
 * 重置路由初始化状态（用于重新登录场景）
 */
export function resetRouteInitState(): void {
  routeInitFailed = false
  routeInitialization = null
  routeInitVersion++
  latestInitNavigation++
}

/** Capture native address changes until Vue Router installs its own ready listener. */
function preserveStartupHistory(router: Router) {
  let pending: { path: string; version: number } | null = null
  let startupOrigin: RouteLocationNormalized['redirectedFrom']
  const stop = router.options.history.listen((path) => {
    pending = { path, version: routeInitVersion }
  })
  void router
    .isReady()
    .then(async () => {
      stop()
      const target = pending
      pending = null
      const userStore = useUserStore()
      if (
        target &&
        target.version === routeInitVersion &&
        userStore.isLogin &&
        !userStore.passwordResetRequired &&
        target.path !== router.currentRoute.value.fullPath
      ) {
        // Replay through the normal guard and route records, including denial/redirects.
        await router.replace(target.path)
      }
    })
    .catch(() => {
      stop()
      pending = null
    })
  return (to: RouteLocationNormalized) => {
    if (!startupOrigin) startupOrigin = to.redirectedFrom ?? to
    else if (pending && to.redirectedFrom !== startupOrigin && to.fullPath !== pending.path) {
      // A newer explicit router navigation supersedes an older native address change.
      pending = null
    }
  }
}

/**
 * 设置路由全局前置守卫
 */
export function setupBeforeEachGuard(router: Router): void {
  // 初始化路由注册器
  routeRegistry = new RouteRegistry(router)
  const observeStartupNavigation = preserveStartupHistory(router)

  router.onError(() => {
    closeRouteLoading()
  })

  router.beforeEach(
    async (
      to: RouteLocationNormalized,
      from: RouteLocationNormalized,
      next: NavigationGuardNext
    ) => {
      observeStartupNavigation(to)
      try {
        await handleRouteGuard(to, from, next, router, ++latestInitNavigation)
      } catch (error) {
        console.error('[RouteGuard] 路由守卫处理失败:', error)
        closeLoading()
        next({ name: 'Exception500' })
      }
    }
  )
}

/**
 * 关闭 loading 效果
 */
function closeLoading(): void {
  closeRouteLoading()
}

/**
 * 处理路由守卫逻辑
 */
async function handleRouteGuard(
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
  router: Router,
  navigation: number
): Promise<void> {
  const settingStore = useSettingStore()
  const userStore = useUserStore()

  // 启动进度条
  if (settingStore.showNprogress) {
    NProgress.start()
  }

  // Public single-use email action links skip session restore and require email enabled.
  if (to.path === '/auth/unbind-email' || to.path === '/auth/recover-email') {
    if (!(await loadOptions()).email_enabled) {
      closeLoading()
      next({ name: 'Login', replace: true })
      return
    }
    closeLoading()
    setPageTitle(to)
    next()
    return
  }

  if (userStore.isLogin && !userStore.accessToken && userStore.refreshToken) {
    await userStore.restoreStoredSession()
    if (userStore.restoreUnavailable) {
      closeLoading()
      next()
      return
    }
  }

  // 1. 检查登录状态
  if (!handleLoginStatus(to, userStore, next)) {
    closeLoading()
    return
  }

  if (to.path === '/auth/register' && !(await loadOptions()).registration_enabled) {
    closeLoading()
    const redirect = localDestination(to.query.redirect)
    next({ name: 'Login', query: redirect === '/' ? {} : { redirect }, replace: true })
    return
  }
  const onboarding = Object.values(onboardingPath).includes(to.path)
  if (!userStore.isLogin && onboarding) {
    closeLoading()
    next({ name: 'Login', replace: true })
    return
  }
  if (userStore.isLogin && to.path !== '/500') {
    const promptForEmail =
      to.path === '/auth/login' ||
      to.path === '/auth/register' ||
      onboarding ||
      from.path === '/auth/login' ||
      from.path === '/auth/register' ||
      Object.values(onboardingPath).includes(from.path)
    const step = await sessionStep(promptForEmail)
    if (navigation !== latestInitNavigation) {
      closeLoading()
      next(false)
      return
    }
    if (step) {
      const path = onboardingPath[step]
      if (to.path === path) {
        closeLoading()
        setPageTitle(to)
        next()
      } else {
        const redirect = localDestination(to.query.redirect ?? to.fullPath)
        next({ path, query: redirect === '/' ? {} : { redirect }, replace: true })
      }
      return
    }
    if (onboarding || to.path === '/auth/login' || to.path === '/auth/register') {
      next({ path: localDestination(to.query.redirect), replace: true })
      return
    }
  }

  // 2. 检查路由初始化是否已失败（防止死循环）
  if (routeInitFailed) {
    closeLoading()
    // 已经失败过，直接放行到错误页面，不再重试
    if (to.matched.length > 0) {
      next()
    } else {
      // 未匹配到路由，跳转到 500 页面
      next({ name: 'Exception500', replace: true })
    }
    return
  }

  // 3. 处理动态路由注册
  if (!routeRegistry?.isRegistered() && userStore.isLogin) {
    await handleDynamicRoutes(to, next, router, navigation, from.path.startsWith('/auth/'))
    return
  }

  // A navigation may have resolved before a concurrent registration completed.
  if (router.resolve(to.fullPath).name !== to.name) {
    next({ path: to.path, query: to.query, hash: to.hash, replace: true })
    return
  }

  // 4. 处理根路径重定向
  if (handleRootPathRedirect(to, next)) {
    return
  }

  if (userStore.isLogin && to.name === 'Exception404' && businessPaths.has(to.path)) {
    next({ path: '/forbidden', replace: true })
    return
  }
  // 5. 处理已匹配的路由
  if (to.matched.length > 0) {
    setWorktab(to)
    setPageTitle(to)
    next()
    return
  }

  // 6. 未匹配到路由，跳转到 404
  next({ name: 'Exception404' })
}

/**
 * 处理登录状态
 * @returns true 表示可以继续，false 表示已处理跳转
 */
function handleLoginStatus(
  to: RouteLocationNormalized,
  userStore: ReturnType<typeof useUserStore>,
  next: NavigationGuardNext
): boolean {
  // 已登录或访问登录页或静态路由，直接放行
  if (
    userStore.isLogin ||
    to.path === RoutesAlias.Login ||
    (to.name !== 'Exception403' && isStaticRoute(to.path))
  ) {
    return true
  }

  // 未登录且访问需要权限的页面，跳转到登录页并携带 redirect 参数
  next({
    name: 'Login',
    query: { redirect: to.fullPath }
  })
  return false
}

/**
 * 检查路由是否为静态路由
 */
function isStaticRoute(path: string): boolean {
  const checkRoute = (routes: any[], targetPath: string): boolean => {
    return routes.some((route) => {
      // 404 catch-all 路由不应视为可匿名访问的静态页，
      // 否则未登录时手动输入任意地址会直接落到 404，无法跳转登录页。
      if (route.name === 'Exception404') {
        return false
      }

      // 处理动态路由参数匹配
      const routePath = route.path
      const pattern = routePath.replace(/:[^/]+/g, '[^/]+').replace(/\*/g, '.*')
      const regex = new RegExp(`^${pattern}$`)

      if (regex.test(targetPath)) {
        return true
      }
      if (route.children && route.children.length > 0) {
        return checkRoute(route.children, targetPath)
      }
      return false
    })
  }

  return checkRoute(staticRoutes, path)
}

/**
 * 处理动态路由注册
 */
async function handleDynamicRoutes(
  to: RouteLocationNormalized,
  next: NavigationGuardNext,
  router: Router,
  navigation: number,
  afterLogin: boolean
): Promise<void> {
  // Share registration, but let only the latest navigation resume its own target.
  const version = routeInitVersion
  const followsInitialHistory =
    router.currentRoute.value === START_LOCATION && router.options.history.location === to.fullPath
  if (!routeInitialization)
    routeInitialization = initializeDynamicRoutes(router, version, true)

  try {
    const menuList = await routeInitialization
    if (!menuList || navigation !== latestInitNavigation || version !== routeInitVersion) {
      closeLoading()
      next(false)
      return
    }

    // Before the first navigation finishes, Vue Router has not subscribed to
    // native history events. Preserve an address-bar/hash change during /info.
    const location = router.options.history.location
    let target = followsInitialHistory && location.startsWith('/') ? router.resolve(location) : to
    const storage = globalThis.sessionStorage
    const previous = storage?.getItem('art-return-owner')
    if (previous) {
      storage.removeItem('art-return-owner')
      try {
        const saved = JSON.parse(previous)
        const sameOwner = saved.owner === useUserStore().info.userId
        if (target.fullPath === saved.path || target.path === '/') {
          target = router.resolve(sameOwner ? localDestination(saved.path) : '/')
        }
      } catch {
        /* Discard an obsolete browser record. */
      }
    }

    // 8. 静态路由不依赖菜单权限，初始化后直接恢复目标地址。
    if (isStaticRoute(target.path)) {
      next({
        path: target.path,
        query: target.query,
        hash: target.hash,
        replace: true
      })
      return
    }

    // 8. 验证目标路径权限
    const { homePath } = useCommon()
    const { path: validatedPath, hasPermission } = RoutePermissionValidator.validatePath(
      target.path,
      menuList,
      homePath.value || '/'
    )

    // 9. 重新导航到目标路由
    if (
      !hasPermission &&
      !afterLogin &&
      !businessPaths.has(target.path) &&
      router.resolve(target.fullPath).name === 'Exception404'
    ) {
      closeLoading()
      next()
      return
    }
    if (!hasPermission) {
      // 无权限访问，跳转到首页
      closeLoading()

      // 输出警告信息
      console.warn(`[RouteGuard] 用户无权限访问路径: ${target.path}，已跳转到首页`)

      // 直接跳转到首页
      next({
        path: afterLogin ? validatedPath : '/forbidden',
        replace: true
      })
    } else {
      // 有权限，正常导航
      next({
        path: target.path,
        query: target.query,
        hash: target.hash,
        replace: true
      })
    }
  } catch (error) {
    if (navigation !== latestInitNavigation || version !== routeInitVersion) {
      closeLoading()
      next(false)
      return
    }
    console.error('[RouteGuard] 动态路由注册失败:', error)

    // 关闭 loading
    closeLoading()

    // 401 错误：axios 拦截器已处理退出登录，取消当前导航
    if (isUnauthorizedError(error)) {
      // 重置状态，允许重新登录后再次初始化
      routeInitialization = null
      next(false)
      return
    }

    // 标记初始化失败，防止死循环
    routeInitFailed = true
    routeInitialization = null

    // 输出详细错误信息，便于排查
    if (isHttpError(error)) {
      console.error(`[RouteGuard] 错误码: ${error.code}, 消息: ${error.message}`)
    }

    // 跳转到 500 页面，使用 replace 避免产生历史记录
    next({ name: 'Exception500', replace: true })
  }
}

/** Initialize once without allowing an expired session to register stale grants. */
async function initializeDynamicRoutes(
  router: Router,
  version: number,
  showLoading = true
): Promise<AppRouteRecord[] | null> {
  if (showLoading) beginRouteLoading()
  const userStore = useUserStore()
  const isCurrentSession = () =>
    version === routeInitVersion && userStore.isLogin && !userStore.passwordResetRequired
  const data = await fetchGetUserInfo()
  if (!isCurrentSession()) return null
  userStore.setUserInfo(data)
  userStore.checkAndClearWorktabs()
  const menuList = await menuProcessor.getMenuList()
  if (!isCurrentSession()) return null
  if (!menuProcessor.validateMenuList(menuList)) {
    throw new Error('获取菜单列表失败，请重新登录')
  }
  routeRegistry?.register(menuList)
  const menuStore = useMenuStore()
  menuStore.setMenuList(menuList)
  menuStore.addRemoveRouteFns(routeRegistry?.getRemoveRouteFns() || [])
  IframeRouteManager.getInstance().save()
  useWorktabStore().validateWorktabs(router)
  return menuList
}

/**
 * 重置路由相关状态
 */
export function resetRouterState(delay: number): void {
  // Invalidate pending requests as soon as logout starts, before delayed route removal.
  resetRouteInitState()
  setTimeout(() => {
    routeRegistry?.unregister()
    IframeRouteManager.getInstance().clear()

    const menuStore = useMenuStore()
    menuStore.removeAllDynamicRoutes()
    menuStore.setMenuList([])

    // 重置路由初始化状态，允许重新登录后再次初始化
    resetRouteInitState()
  }, delay)
}

/**
 * 处理根路径重定向到首页
 * @returns true 表示已处理跳转，false 表示无需跳转
 */
function handleRootPathRedirect(to: RouteLocationNormalized, next: NavigationGuardNext): boolean {
  if (to.path !== '/') {
    return false
  }

  const { homePath } = useCommon()
  if (homePath.value && homePath.value !== '/') {
    next({ path: homePath.value, replace: true })
    return true
  }

  return false
}

/**
 * 判断是否为未授权错误（401）
 */
function isUnauthorizedError(error: unknown): boolean {
  return isHttpError(error) && error.code === ApiStatus.unauthorized
}

/** Rebuild local page components against the freshly fetched catalog hierarchy. */
export async function refreshAuthorizationRoutes(router: Router): Promise<void> {
  if (!routeRegistry?.isRegistered()) return
  const menuList = await menuProcessor.getMenuList()
  routeRegistry.unregister()
  routeRegistry.register(menuList)
  const store = useMenuStore()
  store.setMenuList(menuList)
  store.addRemoveRouteFns(routeRegistry.getRemoveRouteFns())
  useWorktabStore().validateWorktabs(router)
  const path = router.currentRoute.value.path
  if (!router.getRoutes().some((route) => route.path === path)) await router.replace('/forbidden')
}
