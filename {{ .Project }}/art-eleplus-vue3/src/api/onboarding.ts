import { acceptLanguages, type CatalogLocale } from '@/locales/choices'
import { shallowRef } from 'vue'
import { isAxiosError } from 'axios'
import { authClient, authPublicClient, encryptCredential, getAuthInfo } from './auth-service'
import type { SessionResult } from './auth-service'
import { nextStep, resolveRequirements } from '@/utils/onboarding'
import type { Requirements, Step } from '@/utils/onboarding'
import { useUserStore } from '@/store/modules/user'

interface Options {
  default_locale?: string
  locales?: CatalogLocale[]
  ui_preferences?: { art_pc: import('@/utils/art-preferences').ArtPreferences }
  registration_enabled: boolean
  email_enabled: boolean
  totp_enabled: boolean
}
export const publicOptions = shallowRef<Options>()
let optionsFlight: Promise<Options> | undefined
export function loadOptions() {
  return (optionsFlight ??= authPublicClient
    .get<Options>('/pub/opt', { params: { ui: 'art_pc' } })
    .then(async ({ data }) => {
      acceptLanguages(data.locales, data.default_locale)
      if (!useUserStore().isLogin && data.ui_preferences?.art_pc) {
        const { applyAnonymousPreferences } = await import('@/store/art-preferences')
        if (!useUserStore().isLogin) applyAnonymousPreferences(data.ui_preferences.art_pc)
      }
      return (publicOptions.value = data)
    })
    .finally(() => {
      optionsFlight = undefined
    }))
}

export async function skipStep(step: Step) {
  const fields = {
    totp: 'totp_enrollment_skipped',
    password: 'password_reset_skipped',
    email: 'email_binding_skipped'
  }
  await authClient.patch('/info', { metadata: { [fields[step]]: true } })
}

export const requirements = shallowRef<Requirements>()
let cachedToken = ''
let currentFlight: { token: string; promise: Promise<Step | undefined> } | undefined
export function invalidateOnboarding() {
  currentFlight = undefined
  cachedToken = ''
  requirements.value = undefined
}
let gate: Step | undefined
export function sessionStep(): Promise<Step | undefined> {
  const store = useUserStore()
  const token = store.accessToken
  if (token === cachedToken && requirements.value) return Promise.resolve(gate)
  if (currentFlight?.token === token) return currentFlight.promise
  const assertCurrent = () => {
    if (!token || store.accessToken !== token || currentFlight?.promise !== promise)
      throw new Error('Session changed')
  }
  const promise: Promise<Step | undefined> = (async () => {
    const status = await resolveRequirements(async () => {
      const { data } = await authClient.get<{ requirements: Requirements }>('/status', {
        params: { purpose: 'onboarding', f: 'requirements' }
      })
      assertCurrent()
      return data.requirements
    }, skipStep)
    if (!publicOptions.value) await loadOptions()
    assertCurrent()
    let next = nextStep(status)
    if (
      !next &&
      !status.email_onboarding_hidden &&
      (publicOptions.value ?? (await loadOptions())).email_enabled
    ) {
      const info = await getAuthInfo()
      if (
        !info.email &&
        !info.metadata?.email_binding_skipped &&
        info.permission.profile_actions?.includes('bind_email')
      )
        next = 'email'
    }
    assertCurrent()
    requirements.value = status
    gate = next
    cachedToken = token
    return next
  })().finally(() => {
    if (currentFlight?.promise === promise) currentFlight = undefined
  })
  currentFlight = { token, promise }
  return promise
}

export function browserId() {
  const key = 'art-browser-uuid'
  let id = localStorage.getItem(key)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(key, id)
  }
  return id
}

export interface EmailTicket {
  server_time: number
  retry_at: number
  verification_id?: string
  expired_at?: number
}

export async function emailStatus(mode: 'login' | 'bind', address: string) {
  const login = mode === 'login'
  const { data } = await (login ? authPublicClient : authClient).get<{
    server_time: number
    email_code: Omit<EmailTicket, 'server_time'>
  }>(login ? '/pub/status' : '/status', {
    params: {
      purpose: login ? 'login' : 'email_bind',
      f: 'email_code',
      browser_uuid: browserId(),
      ...(address ? { [login ? 'username' : 'email']: address } : {})
    }
  })
  return { ...data.email_code, server_time: data.server_time }
}

export async function sendCode(mode: 'bind' | 'login', address: string, verification = {}) {
  const login = mode === 'login'
  try {
    const { data } = await (login ? authPublicClient : authClient).post<EmailTicket>(
      login ? '/pub/login/email-code' : '/email/code',
      {
        browser_uuid: browserId(),
        [login ? 'username' : 'email']: address,
        ...verification
      }
    )
    return data
  } catch (cause) {
    if (!isAxiosError(cause) || cause.response?.data?.error_code !== 'AUTH_EMAIL_COOLDOWN') throw cause
    return emailStatus(mode, address)
  }
}

export async function bindEmail(email: string, verification_id: string, verification_code: string) {
  const owner = useUserStore().accessToken
  const renewCredential = async () => {
    if (owner !== useUserStore().accessToken) throw new Error('Session changed')
    return encryptCredential('email_bind', {
      email,
      verification_id,
      verification_code,
      browser_uuid: browserId()
    })
  }
  const options = { renewCredential, headers: {} }
  return (await authClient.post<SessionResult>('/email/bind', await renewCredential(), options))
    .data
}

export async function setupTotp(password?: string) {
  if (password === undefined)
    return (await authClient.post<{ secret: string; uri: string }>('/totp/setup', {})).data
  const owner = useUserStore().accessToken
  const renewCredential = async () => {
    if (owner !== useUserStore().accessToken) throw new Error('Session changed')
    return encryptCredential('totp_setup', { password })
  }
  const options = { renewCredential, headers: {} }
  return (
    await authClient.post<{ secret: string; uri: string }>(
      '/totp/setup',
      await renewCredential(),
      options
    )
  ).data
}
export async function confirmTotp(verification_code: string) {
  return (
    await authClient.post<SessionResult & { recovery_codes: string[] }>('/totp/confirm', {
      verification_code
    })
  ).data
}
