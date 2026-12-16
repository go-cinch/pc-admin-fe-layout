import { acceptLanguages, type CatalogLocale } from '@/locales/choices'
import { computed, shallowRef } from 'vue'
import { isAxiosError } from 'axios'
import { clearRecentUserInfo } from './auth'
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
  msg_broadcast_expiry_days?: number
}
export const publicOptions = shallowRef<Options>()
const DEFAULT_BROADCAST_EXPIRY_DAYS = 90
export const msgBroadcastExpiryDays = computed(() => {
  const days = publicOptions.value?.msg_broadcast_expiry_days
  return typeof days === 'number' && Number.isInteger(days) && days > 0
    ? days
    : DEFAULT_BROADCAST_EXPIRY_DAYS
})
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
  clearRecentUserInfo()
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
export function sessionStep(promptForEmail = true): Promise<Step | undefined> {
  const store = useUserStore()
  const token = store.accessToken
  const cacheKey = `${token}:${promptForEmail ? 1 : 0}`
  if (cacheKey === cachedToken && requirements.value) return Promise.resolve(gate)
  if (currentFlight?.token === cacheKey) return currentFlight.promise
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
      promptForEmail &&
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
    cachedToken = cacheKey
    return next
  })().finally(() => {
    if (currentFlight?.promise === promise) currentFlight = undefined
  })
  currentFlight = { token: cacheKey, promise }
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
  completed?: boolean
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
    return (
      await authClient.post<{ secret: string; uri: string; expired_at?: number }>('/totp/setup', {})
    ).data
  const owner = useUserStore().accessToken
  const renewCredential = async () => {
    if (owner !== useUserStore().accessToken) throw new Error('Session changed')
    return encryptCredential('totp_setup', { password })
  }
  const options = { renewCredential, headers: {} }
  return (
    await authClient.post<{ secret: string; uri: string; expired_at?: number }>(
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

export interface EmailChangeStatus {
  address: string
  email: boolean
  email_code: EmailTicket
  fallback: 'password' | 'totp'
  grant_expired_at: number
  server_time: number
  totp: boolean
}

export type EmailChangeVerifyProof =
  | { mode: 'email'; verification_code: string; verification_id: string }
  | { mode: 'grant' }
  | { mode: 'password'; password: string }
  | { mode: 'totp'; verification_code: string }

export async function getEmailChangeStatus(): Promise<EmailChangeStatus> {
  const { data } = await authClient.get<{
    server_time: number
    methods?: {
      address?: string
      email?: boolean
      fallback?: 'password' | 'totp'
      totp?: boolean
    }
    grant?: { expired_at?: number }
    email_code?: Omit<EmailTicket, 'server_time'>
  }>('/status', {
    params: {
      purpose: 'email_change',
      f: 'methods,grant,email_code',
      browser_uuid: browserId()
    }
  })
  return {
    address: data.methods?.address ?? '',
    email: Boolean(data.methods?.email),
    email_code: {
      retry_at: 0,
      ...(data.email_code ?? {}),
      server_time: data.server_time
    },
    fallback: data.methods?.fallback === 'totp' || data.methods?.totp ? 'totp' : 'password',
    grant_expired_at: data.grant?.expired_at ?? 0,
    server_time: data.server_time,
    totp: Boolean(data.methods?.totp)
  }
}

export async function getEmailChangeCodeStatus(email?: string): Promise<EmailTicket> {
  const { data } = await authClient.get<{
    server_time: number
    email_code: Omit<EmailTicket, 'server_time'>
  }>('/status', {
    params: {
      purpose: 'email_change',
      f: 'email_code',
      browser_uuid: browserId(),
      ...(email ? { email } : {})
    }
  })
  return { ...data.email_code, server_time: data.server_time }
}

export async function readSensitiveEmailCode(): Promise<EmailTicket> {
  const { data } = await authClient.get<{
    server_time: number
    email_code: Omit<EmailTicket, 'server_time'>
  }>('/status', {
    params: { purpose: 'sensitive', f: 'email_code', browser_uuid: browserId() }
  })
  return { ...data.email_code, server_time: data.server_time }
}

export async function sendSensitiveEmailCode(): Promise<EmailTicket> {
  return (
    await authClient.post<EmailTicket>('/email/sensitive-code', {
      browser_uuid: browserId()
    })
  ).data
}

export async function verifyEmailChange(proof: EmailChangeVerifyProof) {
  if (proof.mode === 'grant') {
    return (
      await authClient.post<{ change_token: string; expired_at: number }>(
        '/email/change/verify',
        {}
      )
    ).data
  }
  if (proof.mode === 'totp') {
    return (
      await authClient.post<{ change_token: string; expired_at: number }>(
        '/email/change/verify',
        {},
        { headers: { 'X-TOTP-Code': proof.verification_code } }
      )
    ).data
  }
  if (proof.mode === 'email') {
    const encrypted = await encryptCredential('sensitive', {
      method: 'email',
      browser_uuid: browserId(),
      verification_id: proof.verification_id,
      verification_code: proof.verification_code
    })
    return (
      await authClient.post<{ change_token: string; expired_at: number }>(
        '/email/change/verify',
        {},
        {
          headers: {
            'X-Step-Up-Challenge': encrypted.challenge_id,
            'X-Step-Up-Credential': encrypted.credential
          }
        }
      )
    ).data
  }
  const encrypted = await encryptCredential('email_change_verify', {
    password: proof.password
  })
  return (
    await authClient.post<{ change_token: string; expired_at: number }>(
      '/email/change/verify',
      encrypted
    )
  ).data
}

export async function sendChangeEmailCode(change_token: string, email: string) {
  return (
    await authClient.post<EmailTicket>('/email/change/code', {
      browser_uuid: browserId(),
      change_token,
      email
    })
  ).data
}

export async function changeEmail(data: {
  change_token: string
  email: string
  verification_code: string
  verification_id: string
}) {
  const encrypted = await encryptCredential('email_change', {
    browser_uuid: browserId(),
    ...data
  })
  return (await authClient.post<SessionResult>('/email/change', encrypted)).data
}
