<script setup lang="ts">
  import SecurityMethodCard from '@/components/business/auth/SecurityMethodCard.vue'
  import VerificationMailAddress from '@/components/business/auth/VerificationMailAddress.vue'
  import VerificationMailDelivery from '@/components/business/auth/VerificationMailDelivery.vue'
  import {
    useCodeFeedback,
    waitVerificationSuccessCue
  } from '@/components/business/auth/use-verification-code'
  import { useMailCode } from '@/components/business/auth/use-mail-code'
  import VerificationDialog from '@/components/business/auth/VerificationDialog.vue'
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { isAxiosError } from 'axios'
  import { sensitivePrompt } from '@/api/sensitive-operation'
  import { authClient } from '@/api/auth-service'
  import { browserId, type EmailTicket } from '@/api/onboarding'
  import { router } from '@/router'
  import { $t } from '@/locales'
  const formId = useId()
  const helpId = useId()
  const code = ref(''),
    error = ref(''),
    busy = ref(false),
    email = ref(false),
    helpOpen = ref(false)
  const invalidCode = ref(false)
  const codeVerified = ref(false)
  const { ticket, remaining, valid, accept } = useMailCode()
  const awaitingSend = computed(() => email.value && !valid.value)
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  let cueAbort: AbortController | undefined
  onBeforeUnmount(() => {
    cueAbort?.abort()
    sensitivePrompt.value?.cancel()
  })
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
    cueAbort?.abort()
    code.value = ''
    error.value = ''
    codeVerified.value = false
    accept()
    clearFailure()
    helpOpen.value = false
    email.value = !!value && !value.methods.totp
    busy.value = false
    void status()
  })
  watch(code, () => {
    invalidCode.value = false
    codeVerified.value = false
  })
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
        code.value = ''
        clearFailure()
        codeVerified.value = false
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
          : undefined,
        async () => {
          codeVerified.value = true
          cueAbort = new AbortController()
          await waitVerificationSuccessCue(cueAbort.signal)
        }
      )
    })
  }
  function selectChannel(useEmail: boolean) {
    helpOpen.value = false
    clearFailure()
    codeVerified.value = false
    email.value = useEmail
    code.value = ''
    error.value = ''
    if (useEmail) void status()
  }
  async function openRecovery() {
    if (busy.value) return
    sensitivePrompt.value?.cancel()
    await router.push({ path: '/profile', query: { tab: 'security', recover: 'totp' } })
  }
</script>
<template>
  <VerificationDialog
    :model-value="!!sensitivePrompt"
    icon="shield"
    :verified="codeVerified"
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
        :label="$t(email ? 'gate.code' : 'verificationDesign.authenticatorCode')"
      >
        <template v-if="email" #label>
          <span class="verification-code-label-row code-label-row">
            <span>{{ $t('gate.code') }}</span>
            <span v-if="sensitivePrompt?.methods.address" class="verification-code-email">{{
              sensitivePrompt.methods.address
            }}</span>
          </span>
        </template>
        <VerificationCodeInput
          v-model="code"
          name="verification_code"
          :label="$t(email ? 'gate.code' : 'verificationDesign.authenticatorCode')"
          :failures="failures"
          :verified="codeVerified"
          :failure-message="invalidCode ? $t('gate.codeInvalid') : undefined"
          :disabled="busy || codeVerified"
        />
      </ElFormItem>
      <VerificationMailDelivery
        v-if="email && !awaitingSend"
        :address="sensitivePrompt?.methods.address"
        :remaining="remaining"
        :busy="busy"
        @resend="send"
      />
      <div
        v-if="helpOpen && sensitivePrompt?.methods.totp && !email"
        :id="helpId"
        class="sensitive-recovery"
      >
        <SecurityMethodCard
          v-if="sensitivePrompt.methods.email"
          action
          data-testid="sensitive-switch-method"
          icon="lucide:mail"
          :title="$t('gate.verifyByEmail')"
          :description="
            $t('verificationDesign.sendToEmail', { email: sensitivePrompt.methods.address || '' })
          "
          :disabled="busy"
          @click="selectChannel(true)"
        />
        <SecurityMethodCard
          v-else
          action
          data-testid="totp-restart-recovery"
          icon="lucide:shield-check"
          :title="$t('securityMethods.goToReset')"
          :description="$t('securityMethods.goToResetHelp')"
          :disabled="busy"
          @click="openRecovery"
        />
      </div>
      <ElAlert v-if="error" class="mt-3" type="error" :title="error" :closable="false" />
    </ElForm>
    <template #footer-left>
      <button
        v-if="sensitivePrompt?.methods.totp && !email"
        type="button"
        class="verification-help-toggle"
        data-testid="sensitive-help"
        :aria-expanded="helpOpen"
        :aria-controls="helpId"
        :disabled="busy"
        @click="helpOpen = !helpOpen"
      >
        <span>{{ $t('securityMethods.authenticatorUnavailable') }}</span>
        <ArtSvgIcon
          icon="lucide:chevron-down"
          :class="{ 'is-open': helpOpen }"
          aria-hidden="true"
        />
      </button>
      <button
        v-else-if="sensitivePrompt?.methods.totp && email"
        type="button"
        class="verification-help-toggle"
        data-testid="sensitive-switch-method"
        :disabled="busy"
        @click="selectChannel(false)"
      >
        {{ $t('gate.useAuthenticator') }}
      </button>
    </template>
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
        class="sensitive-submit"
        data-testid="sensitive-submit"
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
<style scoped>
  .sensitive-recovery {
    margin-top: 16px;
  }
  .sensitive-submit {
    min-width: 122px;
  }
</style>
