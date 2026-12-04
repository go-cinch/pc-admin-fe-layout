import assert from 'node:assert/strict'
import test from 'node:test'
import {
  localDestination,
  nextStep,
  resolveRequirements,
  type Requirements
} from '../src/utils/onboarding'

const clear: Requirements = {
  totp_enrollment_required: false,
  password_reset_required: false,
  email_binding_required: false
}
test('server requirements take priority in enrollment, password, email order', () => {
  assert.equal(
    nextStep({
      totp_enrollment_required: true,
      password_reset_required: true,
      email_binding_required: true
    }),
    'totp'
  )
  assert.equal(
    nextStep({ ...clear, password_reset_required: true, email_binding_required: true }),
    'password'
  )
  assert.equal(nextStep({ ...clear, email_binding_required: true }), 'email')
  assert.equal(nextStep(clear), undefined)
  assert.throws(() => nextStep({} as Requirements))
})
test('only hidden optional steps are acknowledged and status is read again', async () => {
  let i = 0
  const statuses = [
    {
      ...clear,
      totp_enrollment_required: true,
      totp_onboarding_hidden: true,
      totp_skip_allowed: true
    },
    {
      ...clear,
      password_reset_required: true,
      password_reset_onboarding_hidden: true,
      password_reset_skip_allowed: true
    },
    { ...clear, email_binding_required: true, email_onboarding_hidden: true }
  ]
  const skipped: string[] = []
  assert.equal(
    await resolveRequirements(
      async () => statuses[i++],
      async (step) => {
        skipped.push(step)
      }
    ),
    statuses[2]
  )
  assert.deepEqual(skipped, ['totp', 'password'])
  const mandatory = { ...statuses[0], totp_skip_allowed: false }
  assert.equal(
    await resolveRequirements(
      async () => mandatory,
      async () => assert.fail()
    ),
    mandatory
  )
  await assert.rejects(
    resolveRequirements(
      async () => statuses[0],
      async () => {}
    ),
    /did not advance/
  )
})
test('login destinations preserve business query and fragment and reject external or auth routes', () => {
  assert.equal(localDestination('/system/user?p=2#row'), '/system/user?p=2#row')
  for (const path of [
    '//elsewhere.test',
    '/\\elsewhere.test',
    'https://elsewhere.test',
    '/auth/login',
    '/section/..//other.test',
    undefined
  ])
    assert.equal(localDestination(path), '/')
})
