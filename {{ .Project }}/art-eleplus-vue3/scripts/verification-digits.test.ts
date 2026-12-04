import assert from 'node:assert/strict'
import test from 'node:test'
import { verificationDigits } from '../src/utils/verification-digits'

test('a six-digit verification field accepts pasted and full-width digits, preserving leading zeroes', () => {
  assert.equal(verificationDigits('０１２ ３４５'), '012345')
  assert.equal(verificationDigits('003-279'), '003279')
  assert.equal(verificationDigits('x01!234567'), '012345')
  assert.equal(verificationDigits(''), '')
})

test('wrong codes can replay feedback and editing clears it without hiding unrelated errors', async () => {
  const { effectScope, ref } = await import('vue')
  const { useCodeFeedback } = await import('../src/components/business/auth/use-verification-code')
  const scope = effectScope()
  const value = ref('000001')
  try {
    const field = scope.run(() => useCodeFeedback(value))!
    for (const code of ['AUTH_EMAIL_CODE_INVALID', 'AUTH_VERIFICATION_INVALID']) {
      assert.equal(
        field.captureInvalidCode({ isAxiosError: true, response: { data: { error_code: code } } }),
        true
      )
    }
    assert.equal(field.failures.value, 2)
    value.value = '0'
    assert.equal(field.failures.value, 0)
    assert.equal(
      field.captureInvalidCode({
        isAxiosError: true,
        response: { data: { error_code: 'AUTH_INCORRECT_PASSWORD' } }
      }),
      false
    )
    assert.equal(field.captureInvalidCode(new Error('Network error')), false)
    field.failCode()
    assert.equal(field.failures.value, 1)
  } finally {
    scope.stop()
  }
})
