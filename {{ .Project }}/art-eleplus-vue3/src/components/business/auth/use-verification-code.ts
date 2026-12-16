import { ref, watch, type Ref } from 'vue'
import { isAxiosError } from 'axios'

export const VERIFICATION_SUCCESS_CUE_MS = 720

export function waitVerificationSuccessCue(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  if (reducedMotion) return Promise.resolve()
  return new Promise((resolve) => {
    const onAbort = () => {
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, VERIFICATION_SUCCESS_CUE_MS)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function useCodeFeedback(code: Ref<string>) {
  const failures = ref(0)
  function clearFailure() {
    failures.value = 0
  }
  function failCode() {
    failures.value++
  }
  function captureInvalidCode(error: unknown) {
    if (
      !isAxiosError(error) ||
      ![
        'AUTH_EMAIL_CODE_INVALID',
        'AUTH_EMAIL_INVALID',
        'AUTH_VERIFICATION_INVALID',
        'AUTH_STEP_UP_REQUIRED',
        'AUTH_RECOVERY_CODE_INVALID'
      ].includes(error.response?.data?.error_code)
    )
      return false
    failCode()
    return true
  }
  watch(code, clearFailure, { flush: 'sync' })
  return { failures, clearFailure, failCode, captureInvalidCode }
}
