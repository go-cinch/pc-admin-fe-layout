import { shallowRef } from 'vue'
import type { InternalAxiosRequestConfig, AxiosInstance, AxiosResponse } from 'axios'
import { needsSensitivePreflight, isVerificationFailure } from './verification-policy'
import { useUserStore } from '@/store/modules/user'
import { encryptCredential } from './auth-service'

interface Methods {
  totp: boolean
  email: boolean
  address?: string
}
interface Status {
  methods: Methods
  grant: { expired_at: number }
  server_time: number
}
type RetryConfig = InternalAxiosRequestConfig & {
  verified?: boolean
  renewCredential?: () => Promise<{ challenge_id: string; credential: string }>
}
export interface EmailProof {
  verification_id: string
  browser_uuid: string
}
interface Prompt {
  methods: Methods
  verify: (
    code: string,
    email?: EmailProof,
    onVerified?: () => Promise<void>
  ) => Promise<void>
  cancel: () => void
}
export const sensitivePrompt = shallowRef<Prompt>()
let verification: { token: string; done: Promise<void> } | undefined

export function installSensitiveOperations(client: AxiosInstance) {
  const status = async () =>
    (await client.get<Status>('/status', { params: { purpose: 'sensitive', f: 'methods,grant' } }))
      .data
  client.interceptors.request.use(async (config: RetryConfig) => {
    if (config.verified || !needsSensitivePreflight(config.method, config.url, true)) return config
    const token = useUserStore().accessToken
    const data = await status()
    if (token !== useUserStore().accessToken) throw new Error('Session changed')
    if ((data.methods.totp || data.methods.email) && data.grant.expired_at <= data.server_time) {
      throw Object.assign(new Error('Verification required'), {
        config,
        methods: data.methods,
        response: { status: 403, data: { error_code: 'AUTH_STEP_UP_REQUIRED' } }
      })
    }
    return config
  })
  client.interceptors.response.use(undefined, async (cause) => {
    const config = cause.config as RetryConfig | undefined
    if (!config || config.verified || cause.response?.data?.error_code !== 'AUTH_STEP_UP_REQUIRED')
      throw cause
    const token = useUserStore().accessToken
    const assertOwner = () => {
      if (!token || token !== useUserStore().accessToken) throw new Error('Session changed')
    }
    async function replay(headers: Record<string, string> = {}) {
      assertOwner()
      const original = config!
      let body = original.data
      if (original.renewCredential) {
        const previous = typeof body === 'string' ? JSON.parse(body) : body
        body = { ...previous, ...(await original.renewCredential()) }
      }
      assertOwner()
      return client.request({
        ...original,
        verified: true,
        data: body,
        headers: { ...original.headers, ...headers }
      } as RetryConfig)
    }
    const methods: Methods = cause.methods ?? (await status()).methods
    assertOwner()
    if (verification?.token === token) {
      await verification.done
      return replay()
    }
    sensitivePrompt.value?.cancel()
    let result: AxiosResponse | undefined
    let settled = false
    let resolve!: () => void, reject!: (cause: unknown) => void
    const done = new Promise<void>((yes, no) => {
      resolve = yes
      reject = no
    })
    const pending = { token, done }
    verification = pending
    sensitivePrompt.value = {
      methods,
      cancel() {
        if (settled) {
          resolve()
          return
        }
        reject(new DOMException('Verification cancelled', 'AbortError'))
      },
      async verify(code, email, onVerified) {
        assertOwner()
        const headers: Record<string, string> = {}
        if (email) {
          const proof = await encryptCredential('sensitive', {
            ...email,
            method: 'email',
            verification_code: code
          })
          headers['X-Step-Up-Challenge'] = proof.challenge_id
          headers['X-Step-Up-Credential'] = proof.credential
        } else headers['X-TOTP-Code'] = code
        try {
          result = await replay(headers)
          settled = true
          await onVerified?.()
          resolve()
        } catch (error: any) {
          if (!isVerificationFailure(error.response?.data?.error_code)) reject(error)
          throw error
        }
      }
    }
    try {
      await done
      return result
    } finally {
      if (verification === pending) {
        verification = undefined
        sensitivePrompt.value = undefined
      }
    }
  })
}
