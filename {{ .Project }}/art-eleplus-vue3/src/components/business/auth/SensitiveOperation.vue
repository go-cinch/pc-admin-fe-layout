<script setup lang="ts">
  import VerificationMailAddress from '@/components/business/auth/VerificationMailAddress.vue'
  import VerificationMailDelivery from '@/components/business/auth/VerificationMailDelivery.vue'
  import { useCodeFeedback } from '@/components/business/auth/use-verification-code'
  import { useMailCode } from '@/components/business/auth/use-mail-code'
  import VerificationDialog from '@/components/business/auth/VerificationDialog.vue'
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { isAxiosError } from 'axios'
  import { sensitivePrompt } from '@/api/sensitive-operation'
  import { authClient } from '@/api/auth-service'
  import { browserId, type EmailTicket } from '@/api/onboarding'
  import { $t } from '@/locales'
  const formId = useId()
  const code = ref(''),
    error = ref(''),
    busy = ref(false),
    email = ref(false)
  const invalidCode = ref(false)
  const { ticket, remaining, valid, accept } = useMailCode()
  const confirmResend = ref(false)
  const awaitingSend = computed(() => email.value && (confirmResend.value || !valid.value))
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  onBeforeUnmount(() => sensitivePrompt.value?.cancel())
  async function status() {
    const current = sensitivePrompt.value
    if (!current || !email.value) return
    try {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'sensitive', f: 'email_code', browser_uuid: browserId() }
      })
      if (current === sensitivePrompt.value)
        accept({ ...data.email_code, server_time: data.server_time })
    } catch (cause: any) {
      if (current === sensitivePrompt.value)
        error.value = cause.response?.data?.msg || cause.message
    }
  }
  watch(sensitivePrompt, (value) => {
    code.value = ''
    error.value = ''
    accept()
    clearFailure()
    confirmResend.value = false
    email.value = !!value && !value.methods.totp
    busy.value = false
    void status()
  })
  watch(code, () => (invalidCode.value = false))
  async function act(action: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    invalidCode.value = false
    try {
      await action()
    } catch (cause: any) {
      if (captureInvalidCode(cause)) invalidCode.value = true
      else error.value = cause.response?.data?.msg || cause.message
    } finally {
      busy.value = false
    }
  }
  function send() {
    return act(async () => {
      try {
        const { data } = await authClient.post<EmailTicket>('/email/sensitive-code', {
          browser_uuid: browserId()
        })
        accept(data)
        confirmResend.value = false
      } catch (cause) {
        if (!isAxiosError(cause) || cause.response?.data?.error_code !== 'AUTH_EMAIL_COOLDOWN')
          throw cause
        await status()
      }
    })
  }
  function submit() {
    if (awaitingSend.value) return send()
    return act(async () => {
      if (!/^\d{6}$/.test(code.value) || (email.value && !ticket.value?.verification_id))
        return failCode()
      await sensitivePrompt.value?.verify(
        code.value,
        email.value
          ? { verification_id: ticket.value!.verification_id!, browser_uuid: browserId() }
          : undefined
      )
    })
  }
  function requestResend() {
    confirmResend.value = true
    code.value = ''
    clearFailure()
  }
</script>
<template>
  <VerificationDialog
    :model-value="!!sensitivePrompt"
    icon="shield"
    :title="$t('gate.sensitive')"
    :show-close="!busy"
    :close-on-click-modal="false"
    :close-on-press-escape="!busy"
    :before-close="
      () => {
        if (!busy) sensitivePrompt?.cancel()
      }
    "
  >
    <ElForm :id="formId" label-position="top" @submit.prevent="submit">
      <VerificationMailAddress v-if="awaitingSend" :address="sensitivePrompt?.methods.address" />
      <ElFormItem
        v-else
        :label="$t(email ? 'verificationDesign.emailCode' : 'verificationDesign.authenticatorCode')"
      >
        <VerificationCodeInput
          v-model="code"
          name="verification_code"
          :label="
            $t(email ? 'verificationDesign.emailCode' : 'verificationDesign.authenticatorCode')
          "
          :failures="failures"
          :failure-message="invalidCode ? $t('gate.codeInvalid') : undefined"
          :disabled="busy"
        />
      </ElFormItem>
      <VerificationMailDelivery
        v-if="email && !awaitingSend"
        :address="sensitivePrompt?.methods.address"
        :remaining="remaining"
        :busy="busy"
        @resend="requestResend"
      />
      <ElButton
        v-if="sensitivePrompt?.methods.totp && sensitivePrompt.methods.email"
        data-testid="sensitive-switch-method"
        link
        type="primary"
        :disabled="busy"
        @click="
          () => {
            confirmResend = false
            clearFailure()
            email = !email
            code = ''
            error = ''
            status()
          }
        "
      >
        {{ $t(email ? 'gate.useAuthenticator' : 'gate.verifyByEmail') }}
      </ElButton>
      <ElAlert v-if="error" type="error" :title="error" :closable="false" />
    </ElForm>
    <template #footer>
      <ElButton
        data-testid="sensitive-cancel"
        :disabled="busy"
        @click="sensitivePrompt?.cancel()"
        >{{ $t('mailTemplate.cancel') }}</ElButton
      >
      <ElButton
        native-type="submit"
        :form="formId"
        type="primary"
        :loading="busy"
        :disabled="awaitingSend && !!remaining"
        >{{
          awaitingSend
            ? remaining
              ? $t('gate.resend', { seconds: remaining })
              : $t('gate.confirmSend')
            : $t('gate.verifyContinue')
        }}</ElButton
      >
    </template>
  </VerificationDialog>
</template>
