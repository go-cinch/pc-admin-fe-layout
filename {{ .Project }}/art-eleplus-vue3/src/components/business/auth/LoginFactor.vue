<script setup lang="ts">
  import VerificationMailAddress from '@/components/business/auth/VerificationMailAddress.vue'
  import VerificationMailDelivery from '@/components/business/auth/VerificationMailDelivery.vue'
  import { useCodeFeedback } from '@/components/business/auth/use-verification-code'
  import { useMailCode } from '@/components/business/auth/use-mail-code'
  import VerificationDialog from '@/components/business/auth/VerificationDialog.vue'
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { ArrowRight, Key, Message } from '@element-plus/icons-vue'
  import { authPublicClient, encryptCredential, type SessionResult } from '@/api/auth-service'
  import { browserId, type EmailTicket } from '@/api/onboarding'
  import { $t } from '@/locales'

  const props = defineProps<{ ticket: string; username: string; password: string }>()
  const emit = defineEmits<{ success: [SessionResult]; cancel: [] }>()
  const proofInput = ref<InstanceType<typeof VerificationCodeInput>>()
  const recoveryFormId = useId()
  const titleId = useId()
  const choosing = ref(true)
  const choice = ref<'code' | 'email'>('code'),
    open = ref(false),
    code = ref(''),
    extraPassword = ref('')
  const busy = ref(false),
    error = ref(''),
    address = ref('')
  const { ticket: emailTicket, remaining, valid, accept: acceptTicket } = useMailCode()
  const confirmResend = ref(false)
  const awaitingSend = computed(
    () => choice.value === 'email' && (confirmResend.value || !valid.value)
  )
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  let alive = true
  const headers = () => ({ 'X-MFA-Ticket': props.ticket })
  onBeforeUnmount(() => {
    alive = false
  })
  async function act(task: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      await task()
    } catch (cause: any) {
      if (alive && !captureInvalidCode(cause))
        error.value = cause?.response?.data?.msg || cause.message
    } finally {
      if (alive) busy.value = false
    }
  }
  function result(data: SessionResult) {
    if (alive) emit('success', data)
  }
  watch(code, (value) => {
    if (!open.value && !busy.value && /^\d{6}$/.test(value)) void confirmFactor()
  })
  function confirmFactor() {
    return act(async () => {
      if (!/^\d{6}$/.test(code.value)) return failCode()
      result(
        (
          await authPublicClient.post(
            '/pub/login',
            {},
            { headers: { ...headers(), 'X-TOTP-Code': code.value } }
          )
        ).data
      )
    })
  }
  function showRecovery() {
    return act(async () => {
      const { data } = await authPublicClient.get('/pub/status', {
        params: { purpose: 'login_totp_recovery', f: 'methods' },
        headers: headers()
      })
      if (!alive) return
      address.value = data.methods.email ? data.methods.address : ''
      choosing.value = true
      confirmResend.value = false
      acceptTicket()
      clearFailure()
      choice.value = 'code'
      code.value = ''
      extraPassword.value = ''
      open.value = true
    })
  }
  async function selectMethod(method: 'code' | 'email') {
    code.value = ''
    error.value = ''
    clearFailure()
    confirmResend.value = false
    choosing.value = false
    choice.value = method
    await nextTick()
    proofInput.value?.focus()
  }
  function closeRecovery() {
    open.value = false
    code.value = ''
    extraPassword.value = ''
    error.value = ''
  }
  watch(choice, async (value) => {
    error.value = ''
    code.value = ''
    if (value !== 'email') return
    await act(async () => {
      const { data } = await authPublicClient.get('/pub/status', {
        params: { purpose: 'login_totp_recovery', f: 'email_code', browser_uuid: browserId() },
        headers: headers()
      })
      if (alive && choice.value === 'email')
        acceptTicket({ ...data.email_code, server_time: data.server_time })
    })
  })
  function send() {
    return act(async () => {
      const password = props.password || extraPassword.value
      if (!password.trim()) throw Error($t('auth.passwordRequired'))
      const body = await encryptCredential('login', {
        method: 'password',
        username: props.username,
        password,
        browser_uuid: browserId()
      })
      const { data } = await authPublicClient.post<EmailTicket>(
        '/pub/totp/reset/email-code',
        body,
        { headers: headers() }
      )
      if (alive) {
        acceptTicket(data)
        confirmResend.value = false
      }
    })
  }
  function recover() {
    return act(async () => {
      if (!code.value.trim()) return failCode()
      if (choice.value === 'email') {
        if (!emailTicket.value?.verification_id) return failCode()
        const body = await encryptCredential('login', {
          method: 'email_code',
          username: props.username,
          browser_uuid: browserId(),
          verification_id: emailTicket.value.verification_id,
          verification_code: code.value
        })
        result(
          (await authPublicClient.post('/pub/totp/reset/confirm', body, { headers: headers() }))
            .data
        )
      } else {
        const password = props.password || extraPassword.value
        if (!password.trim()) throw Error($t('auth.passwordRequired'))
        const body = await encryptCredential('login', {
          method: 'password',
          username: props.username,
          password
        })
        result(
          (
            await authPublicClient.post('/pub/login', body, {
              headers: { ...headers(), 'X-Recovery-Code': code.value.trim() }
            })
          ).data
        )
      }
    })
  }
  function requestResend() {
    confirmResend.value = true
    code.value = ''
    clearFailure()
  }
</script>
<template>
  <section data-testid="mfa-login-step" class="art-factor" :aria-labelledby="titleId">
    <ElButton link class="factor-back" :disabled="busy" @click="emit('cancel')">
      <ArtSvgIcon icon="lucide:chevron-left" class="factor-back-icon" />
      {{ $t('gate.back') }}
    </ElButton>
    <h1 :id="titleId">{{ $t('gate.verify') }}</h1>
    <ElForm label-position="top" @submit.prevent="confirmFactor">
      <ElFormItem :label="$t('verificationDesign.authenticatorCode')">
        <template #label
          ><span class="factor-label"
            ><span>{{ $t('verificationDesign.authenticatorCode') }}</span
            ><span class="factor-account">{{ username }}</span></span
          ></template
        >
        <VerificationCodeInput
          v-model="code"
          name="verification_code"
          :label="$t('gate.code')"
          :failures="open ? 0 : failures"
        />
      </ElFormItem>
      <ElAlert v-if="error && !open" type="error" :title="error" :closable="false" />
      <ElButton
        class="factor-submit w-full"
        size="large"
        type="primary"
        native-type="submit"
        :loading="busy"
        >{{ $t('gate.verify') }}</ElButton
      >
    </ElForm>
    <div class="factor-links">
      <ElButton link type="primary" aria-haspopup="dialog" :disabled="busy" @click="showRecovery">{{
        $t('securityMethods.recover')
      }}</ElButton>
    </div>
    <VerificationDialog
      :model-value="open"
      icon="shield"
      :title="$t('securityMethods.recover')"
      :description="$t('verificationDesign.recoveryConsequence')"
      :close-on-click-modal="!busy"
      :close-on-press-escape="!busy"
      :show-close="!busy"
      destroy-on-close
      @close="closeRecovery"
    >
      <div v-if="choosing" class="verification-methods">
        <ElButton @click="selectMethod('code')" :disabled="busy"
          ><ElIcon><Key /></ElIcon><span>{{ $t('verificationDesign.recoveryMethod') }}</span
          ><ElIcon class="method-arrow"><ArrowRight /></ElIcon
        ></ElButton>
        <ElButton v-if="address" @click="selectMethod('email')" :disabled="busy"
          ><ElIcon><Message /></ElIcon><span>{{ $t('verificationDesign.emailMethod') }}</span
          ><ElIcon class="method-arrow"><ArrowRight /></ElIcon
        ></ElButton>
      </div>
      <ElForm
        v-else
        :id="recoveryFormId"
        label-position="top"
        @submit.prevent="awaitingSend ? send() : recover()"
      >
        <ElFormItem
          v-if="!password && (choice === 'code' || awaitingSend)"
          :label="$t('profile.password.oldPassword')"
          ><ElInput
            v-model="extraPassword"
            type="password"
            autocomplete="current-password"
            show-password
            size="large"
        /></ElFormItem>
        <VerificationMailAddress v-if="awaitingSend" :address="address" />
        <ElFormItem v-else :label="$t(choice === 'email' ? 'gate.code' : 'gate.recoveryCode')">
          <VerificationCodeInput
            v-if="choice === 'email'"
            v-model="code"
            name="recovery_proof"
            :label="$t('gate.code')"
            :failures="failures"
          />
          <VerificationCodeInput
            v-else
            ref="proofInput"
            recovery
            v-model="code"
            name="recovery_proof"
            :label="$t('gate.recoveryCode')"
            :failures="failures"
          />
        </ElFormItem>
        <VerificationMailDelivery
          v-if="choice === 'email' && !awaitingSend"
          :address="address"
          :remaining="remaining"
          :busy="busy"
          @resend="requestResend"
        />
        <ElAlert v-if="error" type="error" :title="error" :closable="false" />
      </ElForm>
      <template #footer>
        <ElButton v-if="choosing" @click="closeRecovery">{{ $t('common.cancel') }}</ElButton>
        <template v-else>
          <ElButton v-if="address" :disabled="busy" @click="choosing = true">{{
            $t('verificationDesign.chooseAnother')
          }}</ElButton>
          <ElButton v-if="!address" :disabled="busy" @click="closeRecovery">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            type="primary"
            native-type="submit"
            :form="recoveryFormId"
            :loading="busy"
            :disabled="awaitingSend && !!remaining"
            >{{
              awaitingSend
                ? remaining
                  ? $t('gate.resend', { seconds: remaining })
                  : $t('gate.confirmSend')
                : $t('gate.confirmReset')
            }}</ElButton
          >
        </template>
      </template>
    </VerificationDialog>
  </section>
</template>
<style scoped>
  .art-factor {
    width: 100%;
    max-width: 384px;
    margin: 0 auto;
  }
  .art-factor h1 {
    margin: 0 0 30px;
    font-size: 26px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: -0.4px;
  }
  .factor-back {
    margin-bottom: 22px;
  }
  .factor-back-icon {
    width: 14px;
    height: 14px;
    margin-inline-end: 4px;
  }
  .factor-submit {
    height: 44px;
  }
  .art-factor :deep(.el-form-item__label) {
    --el-component-custom-height: 22px;
    display: flex;
    width: 100%;
    padding: 0;
  }
  .factor-label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
  }
  .factor-account {
    text-align: end;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
  }
  .factor-links {
    display: flex;
    justify-content: center;
    margin-top: 12px;
  }
  .art-factor .el-alert {
    margin-bottom: 12px;
  }
</style>
