import assert from 'node:assert/strict'
import test from 'node:test'
import { auditOutcome } from '../src/utils/admin/model'

test('login audit distinguishes an MFA challenge from failed credentials at the same HTTP status', () => {
  assert.equal(auditOutcome({ status: 403, outcome: 'mfa_challenge' }), 'mfa_challenge')
  assert.equal(auditOutcome({ status: 403, outcome: 'failure' }), 'failure')
  assert.equal(auditOutcome({ status: 204 }), 'success')
  assert.equal(auditOutcome({ status: 500 }), 'failure')
})
