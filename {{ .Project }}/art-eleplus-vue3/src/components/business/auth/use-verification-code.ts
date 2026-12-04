import { ref, watch, type Ref } from 'vue'
import { isAxiosError } from 'axios'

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
      !['AUTH_EMAIL_CODE_INVALID', 'AUTH_VERIFICATION_INVALID'].includes(
        error.response?.data?.error_code
      )
    )
      return false
    failCode()
    return true
  }
  watch(code, clearFailure, { flush: 'sync' })
  return { failures, clearFailure, failCode, captureInvalidCode }
}
