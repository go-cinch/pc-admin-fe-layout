export type Step = 'totp' | 'password' | 'email'

export const onboardingPath: Record<Step, string> = {
  totp: '/auth/bind-totp',
  password: '/auth/reset-password',
  email: '/auth/bind-email'
}

export interface Requirements {
  totp_enrollment_required: boolean
  password_reset_required: boolean
  email_binding_required: boolean
  totp_skip_allowed?: boolean
  password_reset_reason?: 'admin_reset' | 'first_login'
  password_reset_skip_allowed?: boolean
  totp_onboarding_hidden?: boolean
  password_reset_onboarding_hidden?: boolean
  email_onboarding_hidden?: boolean
}

export function nextStep(status: Requirements): Step | undefined {
  if (
    !status ||
    [
      status.totp_enrollment_required,
      status.password_reset_required,
      status.email_binding_required
    ].some((value) => typeof value !== 'boolean')
  ) {
    throw new Error('Invalid onboarding status')
  }
  if (status.totp_enrollment_required) return 'totp'
  if (status.password_reset_required) return 'password'
  if (status.email_binding_required) return 'email'
}

export async function resolveRequirements(
  read: () => Promise<Requirements>,
  skip: (step: Step) => Promise<void>
) {
  const skipped = new Set<Step>()
  for (;;) {
    const status = await read()
    const step = nextStep(status)
    const hiddenOptional =
      (step === 'totp' && status.totp_skip_allowed && status.totp_onboarding_hidden) ||
      (step === 'password' &&
        status.password_reset_skip_allowed &&
        status.password_reset_onboarding_hidden)
    if (!step || !hiddenOptional) return status
    if (skipped.has(step)) throw new Error('Onboarding status did not advance')
    skipped.add(step)
    await skip(step)
  }
}

export function localDestination(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    [...value].some(char=>char < ' ')
  )
    return '/'
  const path = new URL(value, 'https://admin.invalid')
  return path.pathname.startsWith('//') || path.pathname==='/auth' || path.pathname.startsWith('/auth/') ? '/' : path.pathname + path.search + path.hash
}
