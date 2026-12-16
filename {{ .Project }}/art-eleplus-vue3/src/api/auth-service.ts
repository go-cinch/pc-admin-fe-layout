import {
  gatewayMessage,
  isBadGatewayError,
  notifyRequestFailure
} from '@/utils/admin/request-error'
import { localeTag } from '@/locales/choices'
import { installSensitiveOperations } from './sensitive-operation'
import {
  isAuthenticatedCredentialPurpose,
  sealChallengeCredential,
  type CredentialChallenge,
  type CredentialPurpose
} from './jwe'
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

import { i18n } from '@/locales/instance'
import { useUserStore } from '@/store/modules/user'
import { recordLoginAccount } from '@/utils/login-account-history'

export interface CaptchaPoint {
  x: number
  y: number
}

export interface PointCaptchaChallenge {
  captcha_id: string
  captcha_image: string
  expired_at: number
  height: number
  hint_text: string
  target_count: number
  width: number
}

export type { CredentialChallenge, CredentialPurpose } from './jwe'

export interface SessionResult {
  access_token: string
  expired_at: number
  refresh_token: string
}

export interface PermissionNavigation {
  resource_key: string
  menu_key?: string
  menu_path?: string
  children?: PermissionNavigation[]
}
export interface AuthInfo {
  ui_preferences?: { art_pc: import('@/utils/art-preferences').ArtPreferences }
  code: string
  id: number
  scope: string
  permission: {
    profile_actions?: string[]
    permission_scope?: '*'
    navigation?: PermissionNavigation[]
    words: string[]
    menus: Array<{ menu_key: string; menu_path: string; parent_menu_key?: string; btns: string[] }>
  }
  role?: { id: number; name: string; word: string }
  email?: string
  email_verified_at?: number
  email_binding_required?: boolean
  metadata?: {
    email_binding_skipped?: boolean
    language?: string
    security_frozen_until?: number
    timezone?: string
  }
  username: string
}

export interface LoginParams {
  captcha_id?: string
  captcha_points?: CaptchaPoint[]
  method?: 'email_code' | 'password'
  browser_uuid?: string
  verification_id?: string
  verification_code?: string
  password?: string
  slider_proof?: string
  username: string
}

const authApiURL = import.meta.env.VITE_GLOB_AUTH_API_URL || '/api/auth'
const publicClient = axios.create({ baseURL: authApiURL, timeout: 15000 })
const client = axios.create({ baseURL: authApiURL, timeout: 15000 })
let refreshFlight: { owner: string; promise: Promise<string> } | undefined

function localeHeader() {
  const locale = i18n.global.locale
  const current = typeof locale === 'string' ? locale : locale.value
  return localeTag(current)
}

function prepare(config: InternalAxiosRequestConfig) {
  config.headers.set('Accept-Language', localeHeader())
  config.headers.set('X-Auth-Scope', 'admin')
  return config
}

publicClient.interceptors.request.use(prepare)
type SessionRequest = InternalAxiosRequestConfig & {
  currentSession?: () => boolean
  _retried?: boolean
}
client.interceptors.request.use((config: SessionRequest) => {
  prepare(config)
  const store = useUserStore()
  if (store.accessToken) {
    config.currentSession ??= store.captureSession()
    if (!config.currentSession()) throw new DOMException('Session changed', 'AbortError')
    config.headers.set('Authorization', `Bearer ${store.accessToken}`)
  } else if (config.currentSession) throw new DOMException('Session changed', 'AbortError')
  return config
})

function backendMessage(error: AxiosError<{ error_code?: string; msg?: string }>) {
  return isBadGatewayError(error) ? gatewayMessage() : error.response?.data?.msg || error.message
}

publicClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error_code?: string; msg?: string }>) => {
    if (isBadGatewayError(error)) {
      error.message = gatewayMessage()
    }
    return Promise.reject(error)
  }
)

installSensitiveOperations(client)

client.interceptors.response.use(
  (response) => {
    const current = (response.config as SessionRequest).currentSession
    if (current && !current()) throw new DOMException('Session changed', 'AbortError')
    return response
  },
  async (error: AxiosError<{ error_code?: string; msg?: string }>) => {
    const original = error.config as SessionRequest | undefined
    if (error.name === 'AbortError' || (original?.currentSession && !original.currentSession()))
      return Promise.reject(error)
    const store = useUserStore()
    if (error.response?.status === 401 && original && !original._retried && store.refreshToken) {
      original._retried = true
      try {
        const owner = store.refreshToken
        if (original.headers.get('Authorization') !== `Bearer ${store.accessToken}`) {
          return client(original)
        }
        const current = store.captureSession()
        if (refreshFlight?.owner !== owner) {
          const promise = refreshSession(owner)
            .then((session) => {
              if (!current() || owner !== store.refreshToken)
                throw new DOMException('Session changed', 'AbortError')
              store.acceptSession(session)
              return session.access_token
            })
            .catch(async (failure) => {
              if (
                owner === store.refreshToken &&
                axios.isAxiosError(failure) &&
                failure.response?.status === 401
              )
                await store.logOut()
              throw failure
            })
            .finally(() => {
              if (refreshFlight?.owner === owner) refreshFlight = undefined
            })
          refreshFlight = { owner, promise }
        }
        const token = await refreshFlight.promise
        if (token !== store.accessToken) throw new Error('Session changed')
        original.headers.set('Authorization', `Bearer ${token}`)
        return client(original)
      } catch (failure) {
        return Promise.reject(failure)
      }
    }
    if (
      error.response?.status === 403 &&
      /FORBIDDEN|PERMISSION_(GRANT_)?REQUIRED/.test(error.response.data?.error_code || '')
    ) {
      window.dispatchEvent(new Event('auth-permissions-changed'))
    }
    if (isBadGatewayError(error)) error.message = gatewayMessage()
    notifyRequestFailure(backendMessage(error))
    return Promise.reject(error)
  }
)

export async function encryptCredential(
  purpose: CredentialPurpose,
  payload: Record<string, unknown>
) {
  const authenticated = isAuthenticatedCredentialPurpose(purpose)
  const api = authenticated ? client : publicClient
  const path = authenticated ? '/challenge' : '/pub/challenge'
  const { data: challenge } = await api.post<CredentialChallenge>(path, { purpose })
  return sealChallengeCredential(challenge, purpose, payload)
}

export async function login(data: LoginParams) {
  const encrypted = await encryptCredential('login', {
    method: data.method ?? 'password',
    browser_uuid: data.browser_uuid,
    verification_id: data.verification_id,
    verification_code: data.verification_code,
    captcha_id: data.captcha_id,
    captcha_points: data.captcha_points,
    password: data.password,
    remember_me: false,
    slider_proof: data.slider_proof,
    username: data.username.trim()
  })
  const session = (await publicClient.post<SessionResult>('/pub/login', encrypted)).data
  if (session.access_token) recordLoginAccount(data.username)
  return session
}

export async function register(username: string, password: string, sliderProof: string) {
  const encrypted = await encryptCredential('register', {
    password,
    slider_proof: sliderProof,
    username
  })
  return (await publicClient.post('/pub/register', encrypted)).data
}

export async function usernameAvailable(username: string) {
  return (
    await publicClient.get<{ available: boolean }>('/pub/register/username', {
      params: { username }
    })
  ).data
}

export async function loginVerification(username: string) {
  const { data } = await publicClient.get<{ requirements: { captcha_required: boolean } }>(
    '/pub/status',
    {
      params: { purpose: 'login', f: 'requirements', username }
    }
  )
  if (!data.requirements.captcha_required) return { captcha_required: false, captcha: undefined }
  return (
    await publicClient.post<{ captcha_required: boolean; captcha?: PointCaptchaChallenge }>(
      '/pub/captcha',
      { username }
    )
  ).data
}

export async function refreshLoginCaptcha(captchaId: string) {
  return (await publicClient.post<PointCaptchaChallenge>('/pub/captcha', { captcha_id: captchaId }))
    .data
}

export async function verifyLoginCaptcha(
  username: string,
  captchaId: string,
  points: CaptchaPoint[]
) {
  return (
    await publicClient.post<{ captcha?: PointCaptchaChallenge; verified: boolean }>(
      '/pub/captcha/verify',
      { captcha_id: captchaId, captcha_points: points, username }
    )
  ).data
}

export async function createSliderChallenge(
  purpose: 'login' | 'register' | 'email_login',
  username: string
) {
  return (
    await publicClient.post<{ captcha_id: string; expired_at: number }>('/pub/slider/challenge', {
      purpose,
      username
    })
  ).data
}

export async function verifySlider(data: {
  captcha_id: string
  distance: number
  duration_ms: number
  purpose: 'login' | 'register' | 'email_login'
  tracks: Array<{ t: number; x: number }>
  username: string
  width: number
}) {
  return (await publicClient.post<{ proof: string }>('/pub/slider/verify', data)).data
}

export async function getAuthInfo() {
  return (
    await client.get<AuthInfo>('/info', {
      params: {
        ui: 'art_pc',
        f: 'id,username,code,role,scope,permission,email,email_verified_at,email_binding_required,metadata,ui_preferences'
      }
    })
  ).data
}

export async function refreshSession(refreshToken: string) {
  return (await publicClient.post<SessionResult>('/pub/refresh', { refresh_token: refreshToken }))
    .data
}

export async function logout(refreshToken: string) {
  await publicClient.post('/pub/logout', { refresh_token: refreshToken })
}

export async function resetPassword(newPassword: string) {
  const encrypted = await encryptCredential('password_reset', { new_password: newPassword })
  const token = useUserStore().accessToken
  return (
    await publicClient.patch<SessionResult>('/reset/pwd', encrypted, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    })
  ).data
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
  captcha?: { captchaId: string; points: CaptchaPoint[] }
) {
  const encrypted = await encryptCredential('password_change', {
    captcha_id: captcha?.captchaId,
    captcha_points: captcha?.points,
    new_password: newPassword,
    old_password: oldPassword
  })
  const renewCredential = () =>
    encryptCredential('password_change', {
      captcha_id: captcha?.captchaId,
      captcha_points: captcha?.points,
      new_password: newPassword,
      old_password: oldPassword
    })
  return (
    await client.patch('/change/pwd', encrypted, {
      renewCredential
    } as import('axios').AxiosRequestConfig)
  ).data
}

export async function refreshPasswordCaptcha(captchaId: string) {
  return (await client.post<PointCaptchaChallenge>('/captcha', { captcha_id: captchaId })).data
}

export async function verifyPasswordCaptcha(captchaId: string, points: CaptchaPoint[]) {
  return (
    await client.post<{ captcha?: PointCaptchaChallenge; verified: boolean }>('/captcha/verify', {
      captcha_id: captchaId,
      captcha_points: points
    })
  ).data
}

export async function createPasswordCredential(password: string) {
  return encryptCredential('register', { password })
}

export interface EmailUnlinkInspectResult {
  status: 'active' | 'expired' | 'invalid' | 'used'
  account?: string
  email?: string
  expired_at?: number
  language?: string
  ui_preferences?: { art_pc?: import('@/utils/art-preferences').ArtPreferences }
}

export async function inspectEmailUnlink(token: string) {
  return (
    await publicClient.post<EmailUnlinkInspectResult>(
      '/pub/email/unbind/inspect',
      { token },
      { params: { ui: 'art_pc' } }
    )
  ).data
}

export async function confirmEmailUnlink(token: string) {
  return (await publicClient.post<{ already_confirmed: boolean }>('/pub/email/unbind', { token }))
    .data
}

export interface EmailRecoveryInspectResult {
  status: 'active' | 'expired' | 'invalid' | 'invalidated' | 'reverted'
  action?: 'change' | 'unbind'
  account?: string
  restore_email?: string
  current_email?: string
  occurred_at?: number
  expired_at?: number
  freeze_duration_ms?: number
  language?: string
  ui_preferences?: { art_pc?: import('@/utils/art-preferences').ArtPreferences }
}

export interface EmailRecoveryConfirmResult {
  account: string
  restored_email: string
  frozen_until: number
  totp_reset: boolean
}

export async function inspectEmailRecovery(token: string) {
  return (
    await publicClient.post<EmailRecoveryInspectResult>(
      '/pub/email/recovery/inspect',
      { token },
      { params: { ui: 'art_pc' } }
    )
  ).data
}

export async function confirmEmailRecovery(data: { new_password: string; token: string }) {
  const encrypted = await encryptCredential('email_recovery', data)
  return (
    await publicClient.post<EmailRecoveryConfirmResult>('/pub/email/recovery/confirm', encrypted)
  ).data
}

export { client as authClient, publicClient as authPublicClient }
