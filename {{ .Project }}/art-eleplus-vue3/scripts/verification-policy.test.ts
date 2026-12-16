import assert from 'node:assert/strict'
import test from 'node:test'
import { needsSensitivePreflight, isVerificationFailure } from '../src/api/verification-policy'

test('drafts stay editable while publishing or deleting a template requires a sensitivity check', () => {
  assert.equal(needsSensitivePreflight('POST', '/mail-template', true), false)
  assert.equal(needsSensitivePreflight('PATCH', '/mail-template/7', true), false)
  assert.equal(needsSensitivePreflight('POST', '/mail-template/7/publish', true), true)
  assert.equal(needsSensitivePreflight('DELETE', '/mail-template/7', true), true)
})
test('credential and administrative writes use the check without intercepting proof or status reads', () => {
  for (const [method, path] of [
    ['PATCH', '/change/pwd'],
    ['POST', '/totp/setup'],
    ['POST', '/user/12/reset-password'],
    ['PATCH', '/action/group'],
    ['PATCH', '/metadata']
  ]) {
    assert.equal(needsSensitivePreflight(method, path, true), true, path)
  }
  for (const [method, path] of [
    ['GET', '/status'],
    ['POST', '/challenge'],
    ['POST', '/email/sensitive-code'],
    ['PATCH', '/info']
  ]) {
    assert.equal(needsSensitivePreflight(method, path, true), false, path)
  }
})

test('an invalid email verification code keeps the pending sensitive action open for correction', () => {
  assert.equal(isVerificationFailure('AUTH_EMAIL_CODE_INVALID'), true)
  assert.equal(isVerificationFailure('AUTH_VERIFICATION_INVALID'), true)
  assert.equal(isVerificationFailure('AUTH_INCORRECT_PASSWORD'), false)
})
