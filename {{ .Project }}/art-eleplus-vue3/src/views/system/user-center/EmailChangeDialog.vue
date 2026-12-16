<script setup lang="ts">
  import { isAxiosError } from 'axios'
  import SecurityMethodCard from '@/components/business/auth/SecurityMethodCard.vue'
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'
  import VerificationDialog from '@/components/business/auth/VerificationDialog.vue'
  import { useMailCode } from '@/components/business/auth/use-mail-code'
  import { waitVerificationSuccessCue } from '@/components/business/auth/use-verification-code'
  import {
    changeEmail,
    getEmailChangeCodeStatus,
    getEmailChangeStatus,
    readSensitiveEmailCode,
    sendChangeEmailCode,
    sendSensitiveEmailCode,
    verifyEmailChange,
    type EmailChangeStatus,
    type EmailChangeVerifyProof
  } from '@/api/onboarding'
  import { useUserStore } from '@/store/modules/user'
  import { $t } from '@/locales'

  const props = defineProps<{
    email: string
    masked: string
    disabled?: boolean
  }>()
  const emit = defineEmits<{ complete: [] }>()

  type Step1Mode = 'choose' | 'old_email' | 'totp' | 'password'
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  const store = useUserStore()
  const step1FormId = useId()
  const step2FormId = useId()

  const open = ref(false)
  const loading = ref(false)
  const busy = ref(false)
  const sendingOld = ref(false)
  const sendingNew = ref(false)
  const status = shallowRef<EmailChangeStatus>()
  const step = ref<1 | 2>(1)
  const step1Mode = ref<Step1Mode>('choose')
  const changeToken = ref('')

  // Step 1
  const oldEmailCode = ref('')
  const totpCode = ref('')
  const password = ref('')
  const step1Error = ref('')
  const step1CodeFailures = ref(0)
  const step1CodeVerified = ref(false)
  const expiredNotice = ref('')

  // Step 2
  const step2Stage = ref<'address' | 'code'>('address')
  const newEmail = ref('')
  const newEmailError = ref('')
  const newCode = ref('')
  const newCodeError = ref('')
  const newCodeFailures = ref(0)
  const newCodeVerified = ref(false)

  const oldClock = useMailCode()
  const newClock = useMailCode()

  const oldCodeInput = ref<InstanceType<typeof VerificationCodeInput>>()
  const totpCodeInput = ref<InstanceType<typeof VerificationCodeInput>>()
  const newCodeInput = ref<InstanceType<typeof VerificationCodeInput>>()

  let alive = true
  let loadSeq = 0
  let cueAbort: AbortController | undefined

  onBeforeUnmount(() => {
    alive = false
    loadSeq++
    cueAbort?.abort()
  })

  function maskAddress(address: string) {
    const trimmed = address.trim().toLowerCase()
    const at = trimmed.lastIndexOf('@')
    if (at < 1) return ''
    return `${trimmed.slice(0, Math.min(2, at))}***${trimmed.slice(at)}`
  }

  function errorCode(cause: unknown): string {
    return isAxiosError(cause) ? cause.response?.data?.error_code || '' : ''
  }

  const modalBusy = computed(() => busy.value || sendingOld.value || sendingNew.value)
  const displayMasked = computed(() => status.value?.address || props.masked)
  const fallbackMode = computed<'password' | 'totp'>(() =>
    status.value?.fallback === 'totp' || status.value?.totp ? 'totp' : 'password'
  )

  const hasOldTicket = computed(() => Boolean(oldClock.ticket.value?.verification_id))
  const oldCodeExpired = computed(() => hasOldTicket.value && !oldClock.valid.value)

  const trimmedNewEmail = computed(() => newEmail.value.trim().toLowerCase())
  const newEmailValid = computed(() => EMAIL_PATTERN.test(trimmedNewEmail.value))
  const isSameAsCurrent = computed(
    () => trimmedNewEmail.value === props.email.trim().toLowerCase()
  )
  const hasNewTicket = computed(() => Boolean(newClock.ticket.value?.verification_id))
  const newCodeExpired = computed(() => hasNewTicket.value && !newClock.valid.value)
  const canEnterNewCode = computed(
    () => hasNewTicket.value && !newCodeExpired.value && !modalBusy.value
  )
  const newMaskedPreview = computed(() =>
    newEmailValid.value ? maskAddress(trimmedNewEmail.value) : '—'
  )

  watch(newEmail, () => {
    newClock.accept()
    step2Stage.value = 'address'
    newEmailError.value = ''
    newCode.value = ''
    newCodeError.value = ''
    newCodeFailures.value = 0
    newCodeVerified.value = false
  })

  function resetState() {
    cueAbort?.abort()
    status.value = undefined
    step.value = 1
    step1Mode.value = 'choose'
    step2Stage.value = 'address'
    changeToken.value = ''
    oldEmailCode.value = ''
    totpCode.value = ''
    password.value = ''
    step1Error.value = ''
    step1CodeFailures.value = 0
    step1CodeVerified.value = false
    expiredNotice.value = ''
    newEmail.value = ''
    newEmailError.value = ''
    newCode.value = ''
    newCodeError.value = ''
    newCodeFailures.value = 0
    newCodeVerified.value = false
    oldClock.accept()
    newClock.accept()
  }

  function close() {
    if (modalBusy.value) return
    open.value = false
    resetState()
  }

  async function load() {
    const req = ++loadSeq
    loading.value = true
    expiredNotice.value = ''
    try {
      const result = await getEmailChangeStatus()
      if (!alive || req !== loadSeq) return
      status.value = result
      newClock.accept(result.email_code)
      step.value = 1
      step1Mode.value = 'choose'
    } catch (cause: any) {
      if (!alive || req !== loadSeq) return
      ElMessage.error(cause?.response?.data?.msg || cause?.message || $t('securityMethods.error'))
    } finally {
      if (alive && req === loadSeq) loading.value = false
    }
  }

  function start() {
    resetState()
    open.value = true
    void load()
  }

  function handleExpiredToken() {
    changeToken.value = ''
    newClock.accept()
    step2Stage.value = 'address'
    newCode.value = ''
    step.value = 1
    step1Mode.value = 'choose'
    expiredNotice.value = $t('securityMethods.rebindTokenExpired')
  }

  async function selectStep1Mode(mode: Step1Mode) {
    step1Error.value = ''
    step1CodeFailures.value = 0
    step1CodeVerified.value = false
    expiredNotice.value = ''
    if (
      mode === 'totp' &&
      status.value &&
      status.value.grant_expired_at > status.value.server_time
    ) {
      if (modalBusy.value) return
      busy.value = true
      try {
        const verified = await verifyEmailChange({ mode: 'grant' })
        if (!alive) return
        changeToken.value = verified.change_token
        step.value = 2
        return
      } catch {
        if (!alive) return
        if (status.value) status.value = { ...status.value, grant_expired_at: 0 }
      } finally {
        if (alive) busy.value = false
      }
    }
    step1Mode.value = mode
    if (mode === 'old_email') {
      try {
        const cooldown = await readSensitiveEmailCode()
        if (alive) oldClock.accept(cooldown)
      } catch {
        /* Optional cooldown prefetch. */
      }
      await nextTick()
      if (hasOldTicket.value) oldCodeInput.value?.focus()
      return
    }
    await nextTick()
    if (mode === 'totp') totpCodeInput.value?.focus()
  }

  async function sendOldCode() {
    if (modalBusy.value || oldClock.remaining.value > 0) return
    sendingOld.value = true
    step1Error.value = ''
    try {
      const res = await sendSensitiveEmailCode()
      if (!alive) return
      oldClock.accept(res)
      oldEmailCode.value = ''
      step1CodeFailures.value = 0
      await nextTick()
      oldCodeInput.value?.focus()
    } catch (cause: any) {
      if (!alive) return
      if (errorCode(cause) === 'AUTH_EMAIL_COOLDOWN') {
        const cooldown = await readSensitiveEmailCode().catch(() => undefined)
        if (alive && cooldown) oldClock.accept(cooldown)
      } else {
        step1Error.value =
          cause?.response?.data?.msg || cause?.message || $t('securityMethods.error')
      }
    } finally {
      if (alive) sendingOld.value = false
    }
  }

  function mapStep1Error(cause: any) {
    const code = errorCode(cause)
    if (code === 'AUTH_EMAIL_CHANGE_THROTTLED') return $t('securityMethods.rebindThrottled')
    if (code === 'AUTH_INCORRECT_PASSWORD') return $t('securityMethods.incorrectPassword')
    if (code === 'AUTH_EMAIL_CODE_INVALID' || code === 'AUTH_VERIFICATION_INVALID')
      return $t('gate.codeInvalid')
    return cause?.response?.data?.msg || cause?.message || $t('securityMethods.error')
  }

  async function submitStep1() {
    if (modalBusy.value) return
    step1Error.value = ''
    let proof: EmailChangeVerifyProof
    if (step1Mode.value === 'old_email') {
      const id = oldClock.ticket.value?.verification_id
      if (!id || oldCodeExpired.value) {
        step1Error.value = $t('securityMethods.codeExpired')
        step1CodeFailures.value++
        return
      }
      if (!/^\d{6}$/.test(oldEmailCode.value)) {
        step1Error.value = $t('gate.codeRequired')
        step1CodeFailures.value++
        return
      }
      proof = {
        mode: 'email',
        verification_id: id,
        verification_code: oldEmailCode.value
      }
    } else if (step1Mode.value === 'totp') {
      if (!/^\d{6}$/.test(totpCode.value)) {
        step1Error.value = $t('gate.codeRequired')
        step1CodeFailures.value++
        return
      }
      proof = { mode: 'totp', verification_code: totpCode.value }
    } else if (step1Mode.value === 'password') {
      if (!password.value.trim()) {
        step1Error.value = $t('auth.passwordRequired')
        return
      }
      proof = { mode: 'password', password: password.value }
    } else {
      return
    }

    busy.value = true
    try {
      const verified = await verifyEmailChange(proof)
      if (!alive) return
      changeToken.value = verified.change_token
      if (proof.mode === 'email' || proof.mode === 'totp') {
        step1CodeVerified.value = true
        cueAbort = new AbortController()
        await waitVerificationSuccessCue(cueAbort.signal)
        if (!alive || cueAbort.signal.aborted) return
      }
      step1CodeVerified.value = false
      password.value = ''
      oldEmailCode.value = ''
      totpCode.value = ''
      step.value = 2
    } catch (cause) {
      if (!alive) return
      step1Error.value = mapStep1Error(cause)
      if (step1Mode.value === 'old_email' || step1Mode.value === 'totp') {
        step1CodeFailures.value++
      }
    } finally {
      if (alive) busy.value = false
    }
  }

  function validateNewEmailBlur() {
    if (!trimmedNewEmail.value) return
    if (!newEmailValid.value) newEmailError.value = $t('gate.emailInvalid')
    else if (isSameAsCurrent.value) newEmailError.value = $t('securityMethods.rebindSameEmail')
  }

  async function sendNewCode() {
    if (modalBusy.value || newClock.remaining.value > 0) return
    if (!newEmailValid.value) {
      newEmailError.value = $t('gate.emailInvalid')
      return
    }
    if (isSameAsCurrent.value) {
      newEmailError.value = $t('securityMethods.rebindSameEmail')
      return
    }
    sendingNew.value = true
    newEmailError.value = ''
    newCodeError.value = ''
    try {
      const res = await sendChangeEmailCode(changeToken.value, trimmedNewEmail.value)
      if (!alive) return
      newClock.accept(res)
      newCode.value = ''
      newCodeFailures.value = 0
      step2Stage.value = 'code'
      await nextTick()
      newCodeInput.value?.focus()
    } catch (cause: any) {
      if (!alive) return
      const code = errorCode(cause)
      if (code === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
        handleExpiredToken()
        return
      }
      if (code === 'AUTH_EMAIL_COOLDOWN') {
        const refreshed = await getEmailChangeCodeStatus(trimmedNewEmail.value).catch(
          () => undefined
        )
        if (alive && refreshed) newClock.accept(refreshed)
      } else if (code === 'AUTH_EMAIL_SAME') {
        newEmailError.value = $t('securityMethods.rebindSameEmail')
      } else {
        newEmailError.value =
          cause?.response?.data?.msg || cause?.message || $t('securityMethods.error')
      }
    } finally {
      if (alive) sendingNew.value = false
    }
  }

  function editNewEmail() {
    step2Stage.value = 'address'
    newClock.accept()
    newCode.value = ''
    newCodeError.value = ''
    newCodeFailures.value = 0
    newCodeVerified.value = false
  }

  async function confirmChange() {
    if (modalBusy.value) return
    const id = newClock.ticket.value?.verification_id
    if (!id || newCodeExpired.value) {
      newCodeError.value = $t('securityMethods.codeExpired')
      newCodeFailures.value++
      return
    }
    if (!/^\d{6}$/.test(newCode.value)) {
      newCodeError.value = $t('gate.codeRequired')
      newCodeFailures.value++
      return
    }
    busy.value = true
    newCodeError.value = ''
    try {
      const result = await changeEmail({
        change_token: changeToken.value,
        email: trimmedNewEmail.value,
        verification_code: newCode.value,
        verification_id: id
      })
      store.acceptSession(result)
      if (!alive) return
      newCodeVerified.value = true
      cueAbort = new AbortController()
      await waitVerificationSuccessCue(cueAbort.signal)
      if (!alive || cueAbort.signal.aborted) return
      emit('complete')
      open.value = false
      resetState()
      ElMessage.success($t('securityMethods.rebindDone'))
    } catch (cause: any) {
      if (!alive) return
      if (errorCode(cause) === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
        handleExpiredToken()
        return
      }
      newCodeError.value =
        errorCode(cause) === 'AUTH_EMAIL_CODE_INVALID'
          ? $t('gate.codeInvalid')
          : cause?.response?.data?.msg || cause?.message || $t('securityMethods.error')
      newCodeFailures.value++
    } finally {
      if (alive) busy.value = false
    }
  }

  function backFromStep1Detail() {
    step1Mode.value = 'choose'
    step1Error.value = ''
    step1CodeFailures.value = 0
    step1CodeVerified.value = false
    password.value = ''
    oldEmailCode.value = ''
    totpCode.value = ''
    oldClock.accept()
  }
</script>

<template>
  <ElButton data-testid="profile-change-email" :disabled="disabled" @click="start">
    <ArtSvgIcon icon="lucide:arrow-right-left" class="mr-1.5" aria-hidden="true" />
    {{ $t('securityMethods.rebind') }}
  </ElButton>
  <VerificationDialog
    :model-value="open"
    :title="$t('securityMethods.rebind')"
    icon="rebind"
    width="min(520px, calc(100vw - 32px))"
    :show-close="!modalBusy"
    :close-on-click-modal="!modalBusy"
    :close-on-press-escape="!modalBusy"
    @update:model-value="!$event && close()"
  >
    <div class="rebind-steps" aria-label="rebind-progress">
      <div class="rebind-step" :class="step === 1 ? 'is-active' : 'is-done'">
        <span class="rebind-step-num">
          <ArtSvgIcon v-if="step === 2" icon="lucide:check" aria-hidden="true" />
          <template v-else>1</template>
        </span>
        <span>{{ $t('securityMethods.rebindStepIdentity') }}</span>
      </div>
      <div class="rebind-step-line" :class="{ 'is-done': step === 2 }" />
      <div class="rebind-step" :class="{ 'is-active': step === 2 }">
        <span class="rebind-step-num">2</span>
        <span>{{ $t('securityMethods.rebindStepNewEmail') }}</span>
      </div>
    </div>

    <div
      v-if="loading || !status"
      class="rebind-skeleton"
      data-testid="email-change-loading"
      :aria-busy="loading"
    >
      <ElSkeleton :rows="2" animated />
      <ElSkeleton :rows="2" animated />
    </div>

    <template v-else-if="step === 1">
      <ElAlert
        v-if="expiredNotice"
        type="warning"
        show-icon
        :closable="false"
        class="mb-3"
        :title="expiredNotice"
      />

      <div v-if="step1Mode === 'choose'" class="verification-methods">
        <p class="verification-intro">{{ $t('securityMethods.rebindChooseMethod') }}</p>
        <SecurityMethodCard
          v-if="status.email"
          action
          data-testid="rebind-method-old-email"
          icon="lucide:mail"
          :title="$t('securityMethods.rebindByOldEmail')"
          :description="
            $t('securityMethods.rebindByOldEmailHint', { email: displayMasked || '—' })
          "
          :disabled="modalBusy"
          @click="selectStep1Mode('old_email')"
        />
        <SecurityMethodCard
          action
          :data-testid="fallbackMode === 'totp' ? 'rebind-method-totp' : 'rebind-method-password'"
          :icon="fallbackMode === 'totp' ? 'lucide:shield-check' : 'lucide:lock-keyhole'"
          :title="$t('securityMethods.noMail')"
          :description="
            $t(
              fallbackMode === 'totp'
                ? 'securityMethods.rebindTotpHint'
                : 'securityMethods.rebindByPasswordHint'
            )
          "
          :disabled="modalBusy"
          @click="selectStep1Mode(fallbackMode)"
        />
      </div>

      <div v-else-if="step1Mode === 'old_email' && !hasOldTicket">
        <SecurityMethodCard
          icon="lucide:mail"
          :title="$t('securityMethods.rebindByOldEmail')"
          :description="$t('verificationDesign.sendToEmail', { email: displayMasked || '—' })"
        />
        <p class="verification-note">
          <ArtSvgIcon icon="lucide:info" aria-hidden="true" />
          <span>{{ $t('securityMethods.rebindOldMailHelp') }}</span>
        </p>
        <ElAlert v-if="step1Error" class="mt-3" :title="step1Error" type="error" :closable="false" />
      </div>

      <ElForm
        v-else-if="step1Mode === 'old_email'"
        :id="step1FormId"
        label-position="top"
        @submit.prevent="submitStep1"
      >
        <ElFormItem>
          <template #label>
            <span class="verification-code-label-row code-label-row">
              <label for="change-old-code">{{ $t('gate.code') }}</label>
              <span class="verification-code-email">{{ displayMasked || '—' }}</span>
            </span>
          </template>
          <VerificationCodeInput
            id="change-old-code"
            ref="oldCodeInput"
            v-model="oldEmailCode"
            name="old_email_code"
            :label="$t('gate.code')"
            :disabled="modalBusy || oldCodeExpired"
            :verified="step1CodeVerified"
            :failures="step1CodeFailures"
            :aria-describedby="
              step1Error || oldCodeExpired ? 'change-old-code-error' : undefined
            "
            :failure-message="oldCodeExpired ? $t('securityMethods.codeExpired') : step1Error"
            @update:model-value="
              step1Error = '';
              step1CodeFailures = 0;
              step1CodeVerified = false
            "
          />
          <p
            v-if="step1Error || oldCodeExpired"
            id="change-old-code-error"
            class="sr-only"
            role="alert"
          >
            {{ oldCodeExpired ? $t('securityMethods.codeExpired') : step1Error }}
          </p>
        </ElFormItem>
        <div class="verification-delivery">
          <ElButton
            link
            type="primary"
            data-testid="rebind-resend-old-code"
            :loading="sendingOld"
            :disabled="modalBusy || oldClock.remaining.value > 0"
            @click="sendOldCode"
          >
            {{
              oldClock.remaining.value
                ? $t('gate.resend', { seconds: oldClock.remaining.value })
                : $t('verificationDesign.resendCode')
            }}
          </ElButton>
        </div>
      </ElForm>

      <ElForm
        v-else-if="step1Mode === 'totp'"
        :id="step1FormId"
        label-position="top"
        @submit.prevent="submitStep1"
      >
        <SecurityMethodCard
          icon="lucide:shield-check"
          :title="$t('securityMethods.rebindByTotp')"
          :description="$t('securityMethods.rebindByTotpHint')"
        />
        <ElFormItem class="mt-4" :label="$t('gate.code')">
          <VerificationCodeInput
            id="change-totp-code"
            ref="totpCodeInput"
            v-model="totpCode"
            name="change_totp_code"
            :label="$t('gate.code')"
            :disabled="modalBusy"
            :verified="step1CodeVerified"
            :failures="step1CodeFailures"
            :failure-message="step1Error"
            @update:model-value="
              step1Error = '';
              step1CodeFailures = 0;
              step1CodeVerified = false
            "
          />
        </ElFormItem>
      </ElForm>

      <ElForm v-else :id="step1FormId" label-position="top" @submit.prevent="submitStep1">
        <SecurityMethodCard
          icon="lucide:lock-keyhole"
          :title="$t('verificationDesign.verifyPassword')"
          :description="$t('securityMethods.rebindByPasswordHint')"
        />
        <ElFormItem class="mt-4" :label="$t('profile.password.oldPassword')" :error="step1Error">
          <ElInput
            id="change-password-proof"
            v-model="password"
            data-testid="rebind-password-input"
            type="password"
            autocomplete="current-password"
            size="large"
            show-password
            :disabled="modalBusy"
            @input="step1Error = ''"
          />
        </ElFormItem>
      </ElForm>
    </template>

    <template v-else>
      <div class="email-swap-bar">
        <div class="swap-col">
          <div class="swap-label">{{ $t('securityMethods.rebindCurrentLabel') }}</div>
          <div class="swap-value">{{ displayMasked }}</div>
        </div>
        <ArtSvgIcon icon="lucide:chevron-right" class="swap-arrow" aria-hidden="true" />
        <div class="swap-col">
          <div class="swap-label">{{ $t('securityMethods.rebindNewLabel') }}</div>
          <div class="swap-value" :class="{ 'is-new': newEmailValid }">
            {{ newMaskedPreview }}
          </div>
        </div>
      </div>

      <ElForm
        v-if="step2Stage === 'address'"
        :id="step2FormId"
        label-position="top"
        @submit.prevent="sendNewCode"
      >
        <ElFormItem :label="$t('securityMethods.rebindNewEmail')" :error="newEmailError">
          <ElInput
            id="change-new-email"
            v-model="newEmail"
            data-testid="rebind-new-email-input"
            type="email"
            autocomplete="email"
            placeholder="name@example.com"
            size="large"
            :disabled="modalBusy"
            @blur="validateNewEmailBlur"
          />
        </ElFormItem>
      </ElForm>

      <ElForm v-else :id="step2FormId" label-position="top" @submit.prevent="confirmChange">
        <ElFormItem>
          <template #label>
            <span class="verification-code-label-row code-label-row">
              <label for="change-new-code">{{ $t('gate.code') }}</label>
              <span class="verification-code-email">
                {{ trimmedNewEmail }}
                <ElButton link type="primary" :disabled="modalBusy" @click="editNewEmail">
                  {{ $t('verificationDesign.changeAddress') }}
                </ElButton>
              </span>
            </span>
          </template>
          <VerificationCodeInput
            id="change-new-code"
            ref="newCodeInput"
            v-model="newCode"
            name="email_change_code"
            :label="$t('gate.code')"
            :disabled="!canEnterNewCode"
            :verified="newCodeVerified"
            :failures="newCodeFailures"
            :aria-describedby="newCodeError || newCodeExpired ? 'change-new-code-error' : undefined"
            :failure-message="newCodeExpired ? $t('securityMethods.codeExpired') : newCodeError"
            @update:model-value="
              newCodeError = '';
              newCodeFailures = 0;
              newCodeVerified = false
            "
          />
          <p
            v-if="newCodeError || newCodeExpired"
            id="change-new-code-error"
            class="sr-only"
            role="alert"
          >
            {{ newCodeExpired ? $t('securityMethods.codeExpired') : newCodeError }}
          </p>
        </ElFormItem>
        <div class="verification-delivery">
          <ElButton
            link
            type="primary"
            data-testid="rebind-resend-new-code"
            :loading="sendingNew"
            :disabled="modalBusy || newClock.remaining.value > 0"
            @click="sendNewCode"
          >
            {{
              newClock.remaining.value
                ? $t('gate.resend', { seconds: newClock.remaining.value })
                : $t('verificationDesign.resendCode')
            }}
          </ElButton>
        </div>
      </ElForm>
    </template>

    <template #footer>
      <template v-if="step === 1">
        <ElButton
          v-if="step1Mode !== 'choose' && status"
          :disabled="modalBusy"
          @click="backFromStep1Detail"
        >
          {{ $t('verificationDesign.chooseAnother') }}
        </ElButton>
        <ElButton v-else :disabled="modalBusy" @click="close">
          {{ $t('common.cancel') }}
        </ElButton>
        <ElButton v-if="!status" type="primary" :loading="loading" @click="load">
          {{ $t('securityMethods.retry') }}
        </ElButton>
        <ElButton
          v-else-if="step1Mode === 'old_email' && !hasOldTicket"
          type="primary"
          data-testid="rebind-send-old-code"
          :loading="sendingOld"
          :disabled="modalBusy || oldClock.remaining.value > 0"
          @click="sendOldCode"
        >
          {{
            oldClock.remaining.value
              ? $t('gate.resend', { seconds: oldClock.remaining.value })
              : $t('gate.send')
          }}
        </ElButton>
        <ElButton
          v-else-if="step1Mode !== 'choose'"
          type="primary"
          native-type="submit"
          :form="step1FormId"
          data-testid="rebind-verify-submit"
          :loading="busy"
          :disabled="
            modalBusy ||
            (step1Mode === 'old_email' && (oldCodeExpired || oldEmailCode.length !== 6)) ||
            (step1Mode === 'totp' && totpCode.length !== 6) ||
            (step1Mode === 'password' && !password.trim())
          "
        >
          {{ $t('gate.verifyContinue') }}
        </ElButton>
      </template>
      <template v-else>
        <ElButton :disabled="modalBusy" @click="close">
          {{ $t('common.cancel') }}
        </ElButton>
        <ElButton
          v-if="step2Stage === 'address'"
          type="primary"
          native-type="submit"
          :form="step2FormId"
          data-testid="rebind-send-new-code"
          :loading="sendingNew"
          :disabled="
            modalBusy || !newEmailValid || isSameAsCurrent || newClock.remaining.value > 0
          "
        >
          {{
            newClock.remaining.value
              ? $t('gate.resend', { seconds: newClock.remaining.value })
              : $t('securityMethods.next')
          }}
        </ElButton>
        <ElButton
          v-else
          type="primary"
          native-type="submit"
          :form="step2FormId"
          data-testid="rebind-confirm-submit"
          :loading="busy"
          :disabled="!canEnterNewCode || newCode.length !== 6"
        >
          {{ $t('securityMethods.rebindConfirm') }}
        </ElButton>
      </template>
    </template>
  </VerificationDialog>
</template>

<style scoped>
  .rebind-steps {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 14px;
    margin-bottom: 16px;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--el-border-radius-base) + 4px);
  }
  .rebind-step {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
  }
  .rebind-step-num {
    display: grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    font-size: 12px;
    font-weight: 600;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: 50%;
  }
  .rebind-step.is-active {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
  .rebind-step.is-active .rebind-step-num {
    color: #fff;
    background: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }
  .rebind-step.is-done {
    color: var(--el-color-primary);
  }
  .rebind-step.is-done .rebind-step-num {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }
  .rebind-step-line {
    flex: 1;
    height: 1px;
    background: var(--el-border-color);
  }
  .rebind-step-line.is-done {
    background: var(--el-color-primary);
  }
  .rebind-skeleton {
    display: grid;
    gap: 12px;
  }
  .email-swap-bar {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 12px;
    margin-bottom: 16px;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--el-border-radius-base) + 4px);
  }
  .swap-col {
    flex: 1;
    min-width: 0;
  }
  .swap-label {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }
  .swap-value {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }
  .swap-value.is-new {
    color: var(--el-color-primary);
  }
  .swap-arrow {
    flex: none;
    color: var(--el-text-color-secondary);
  }
</style>
