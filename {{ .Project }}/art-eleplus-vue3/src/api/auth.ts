import { getAuthInfo, login } from './auth-service'

export function fetchLogin(params: Api.Auth.LoginParams) {
  return login({
    username: params.userName,
    password: params.password,
    slider_proof: params.sliderProof,
    captcha_id: params.captchaId,
    captcha_points: params.captchaPoints
  })
}

export async function fetchGetUserInfo(): Promise<Api.Auth.UserInfo> {
  const { useUserStore } = await import('@/store/modules/user')
  const token = useUserStore().accessToken
  const user = await getAuthInfo()
  if (token !== useUserStore().accessToken) throw new Error('Session changed')
  if (user.scope !== 'admin') throw new Error('Invalid permission scope')
  if (user.ui_preferences) {
    const { applyAccountPreferences } = await import('@/store/art-preferences')
    if (token !== useUserStore().accessToken) throw new Error('Session changed')
    applyAccountPreferences(String(user.id), user.ui_preferences.art_pc, user.metadata)
  }
  const permission = user.permission
  const menus = [
    ...new Set(
      (permission?.menus ?? [])
        .filter(
          (menu) =>
            menu.menu_key?.startsWith('admin:menu:') &&
            menu.menu_path?.startsWith('/') &&
            !menu.menu_path.startsWith('//')
        )
        .map((menu) => menu.menu_path)
    )
  ]
  if (permission.permission_scope === '*') menus.push('*')
  const buttons = [...new Set((permission?.menus ?? []).flatMap((menu) => menu.btns ?? []))]
  if (permission.permission_scope === '*') buttons.push('*')
  // Compatibility aliases let the existing Art screens use the same scoped grants.
  for (const key of [...buttons]) {
    if (key.startsWith('admin:btn:'))
      buttons.push(
        key.slice(10).replaceAll(':', '.').replace('system.user-group.', 'system.user.group.')
      )
  }
  return {
    avatar: '',
    scope: user.scope,
    permission,
    buttons,
    code: user.code,
    email: user.email ?? '',
    emailVerifiedAt: user.email_verified_at,
    menus,
    role: user.role,
    roles: menus,
    userId: user.id,
    userName: user.username
  }
}
