<script setup lang="ts">
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { AxiosError } from 'axios'
  import { useClipboard } from '@vueuse/core'
  import QrcodeVue from 'qrcode.vue'
  import { authClient } from '@/api/auth-service'
  import {
    bindEmail,
    confirmTotp,
    invalidateOnboarding,
    requirements,
    sendCode,
    setupTotp,
    skipStep
  } from '@/api/onboarding'
  import { useAddressCode } from './use-mail-code'
  import { useCodeFeedback } from './use-verification-code'
  import EmailCodeField from '@/components/business/auth/EmailCodeField.vue'
  import { useUserStore } from '@/store/modules/user'
  import { $t } from '@/locales'

  const props = defineProps<{ step: 'totp' | 'email'; onboarding?: boolean }>()
  const emit = defineEmits<{ complete: []; cancel: []; busy: [value: boolean] }>()
  const store = useUserStore()
  const totp = computed(() => props.step === 'totp')
  const skippable = computed(() =>
    totp.value ? requirements.value?.totp_skip_allowed : !requirements.value?.email_binding_required
  )
  const address = ref(''),
    password = ref(''),
    code = ref(''),
    error = ref(''),
    busy = ref(false)
  const recoveryCodes = ref<string[]>([]),
    setup = shallowRef<Awaited<ReturnType<typeof setupTotp>>>()
  watch(
    () => busy.value || recoveryCodes.value.length > 0,
    (locked) => emit('busy', locked),
    { immediate: true }
  )
  const needPassword = ref(false)
  const { copy: copySetupKey, copied: setupKeyCopied } = useClipboard({ legacy: true })
  const { copy: copyRecoveryCodes, copied: recoveryCodesCopied } = useClipboard({ legacy: true })
  const enrollmentSteps = computed(() =>
    needPassword.value
      ? ['passwordStep', 'authenticatorStep', 'recoveryStep']
      : ['authenticatorStep', 'recoveryStep']
  )
  const enrollmentStep = computed(() =>
    recoveryCodes.value.length
      ? enrollmentSteps.value.length - 1
      : needPassword.value && setup.value
        ? 1
        : 0
  )
  const mailbox = useAddressCode('bind', address, () => !totp.value)
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  function editAddress() {
    mailbox.editAddress()
    code.value = ''
    clearFailure()
    error.value = ''
  }
  watch(address, () => {
    code.value = ''
    clearFailure()
    error.value = ''
  })
  async function run(action: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (cause) {
      if (captureInvalidCode(cause)) return
      error.value =
        cause instanceof AxiosError ? cause.response?.data?.msg || cause.message : String(cause)
    } finally {
      busy.value = false
    }
  }
  async function startSetup() {
    setup.value = await setupTotp(needPassword.value ? password.value : undefined)
    password.value = ''
  }
  function load() {
    if (!totp.value) return
    return run(async () => {
      const status = await authClient.get('/status', {
        params: { purpose: 'totp_enrollment', f: 'requirements' }
      })
      needPassword.value = status.data.requirements.password_required
      if (!needPassword.value) await startSetup()
    })
  }
  onMounted(load)
  function advance() {
    invalidateOnboarding()
    emit('complete')
  }
  function submit() {
    if (!totp.value && props.onboarding && !mailbox.codeStage.value) return send()
    return run(async () => {
      if (totp.value && !setup.value) {
        await startSetup()
        return
      }
      if (!/^\d{6}$/.test(code.value)) return failCode()
      if (totp.value) {
        const result = await confirmTotp(code.value)
        store.acceptSession(result)
        recoveryCodes.value = result.recovery_codes
        setup.value = undefined
        code.value = ''
      } else {
        const id = mailbox.ticket.value?.verification_id
        if (!id || !mailbox.valid.value) return failCode()
        store.acceptSession(await bindEmail(address.value.trim(), id, code.value))
        await advance()
      }
    })
  }
  function send() {
    return run(async () => {
      const email = address.value.trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error($t('gate.emailInvalid'))
      const result = await sendCode('bind', email)
      if (address.value.trim() === email) mailbox.accept(result)
    })
  }
  function skip() {
    if (skippable.value)
      return run(async () => {
        await skipStep(totp.value ? 'totp' : 'email')
        await advance()
      })
  }
  async function copyValue(copy: (value: string) => Promise<void>, value: string) {
    try {
      await copy(value)
    } catch {
      ElMessage.error($t('gate.copyFailed'))
    }
  }
</script>
<template>
  <section
    class="form"
    :class="{ 'onboarding-totp': onboarding && totp && !recoveryCodes.length }"
    :aria-label="$t(totp ? 'gate.totp' : 'gate.email')"
    :aria-busy="busy"
  >
    <ol v-if="onboarding && totp" class="enrollment-steps" :aria-label="$t('gate.setupProgress')">
      <li
        v-for="(step, index) in enrollmentSteps"
        :key="step"
        :aria-current="index === enrollmentStep ? 'step' : undefined"
        :class="{ 'is-current': index === enrollmentStep, 'is-complete': index < enrollmentStep }"
      >
        <span class="enrollment-step-icon" aria-hidden="true">
          <ArtSvgIcon v-if="index < enrollmentStep" icon="lucide:check" />
          <template v-else>{{ index + 1 }}</template>
        </span>
        <span>{{ $t('gate.' + step) }}</span>
      </li>
    </ol>
    <h2 v-if="onboarding || recoveryCodes.length" class="title">
      {{ $t(recoveryCodes.length ? 'gate.recoveryCodes' : totp ? 'gate.totp' : 'gate.email') }}
    </h2>
    <section v-if="recoveryCodes.length">
      <ElAlert :title="$t('gate.saveCodes')" type="warning" :closable="false" show-icon />
      <ul data-testid="totp-recovery-codes" class="recovery-codes"
        ><li v-for="item in recoveryCodes" :key="item"
          ><code>{{ item }}</code></li
        ></ul
      >
      <div
        class="enrollment-recovery-actions"
        :class="{
          'onboarding-recovery-actions': onboarding,
          'inline-recovery-actions': !onboarding
        }"
      >
        <ElButton size="large" @click="copyValue(copyRecoveryCodes, recoveryCodes.join('\n'))">
          <ArtSvgIcon :icon="recoveryCodesCopied ? 'lucide:check' : 'lucide:copy'" class="mr-2" />
          {{ $t(recoveryCodesCopied ? 'gate.copied' : 'gate.copyRecovery') }}
        </ElButton>
        <ElButton type="primary" size="large" data-testid="totp-save-recovery" @click="advance">{{
          $t('gate.recoverySaved')
        }}</ElButton>
      </div>
    </section>
    <ElForm
      v-else
      :data-testid="totp ? 'totp-enrollment' : 'bind-email'"
      :aria-busy="busy"
      label-position="top"
      @submit.prevent="submit"
    >
      <template v-if="totp">
        <template v-if="setup">
          <div class="totp-qr-frame"><QrcodeVue :value="setup.uri" :size="184" /></div>
          <details class="manual-setup">
            <summary>
              {{ $t('gate.cannotScan') }}
              <ArtSvgIcon icon="lucide:chevron-down" class="manual-setup-chevron" />
            </summary>
            <div class="setup-key">
              <code data-testid="totp-secret">{{ setup.secret }}</code>
              <ElButton
                text
                size="small"
                data-testid="totp-copy-secret"
                :aria-label="$t(setupKeyCopied ? 'gate.copied' : 'gate.copySetupKey')"
                :title="$t(setupKeyCopied ? 'gate.copied' : 'gate.copySetupKey')"
                @click="copyValue(copySetupKey, setup.secret)"
              >
                <ArtSvgIcon :icon="setupKeyCopied ? 'lucide:check' : 'lucide:copy'" />
              </ElButton>
            </div>
          </details>
          <ElFormItem :label="$t('gate.code')"
            ><VerificationCodeInput
              v-model="code"
              name="totp_code"
              :label="$t('gate.code')"
              :failures="failures"
          /></ElFormItem>
        </template>
        <ElFormItem v-else-if="needPassword" :label="$t('auth.password')"
          ><ElInput
            v-model="password"
            name="totp_password"
            type="password"
            autocomplete="current-password"
            show-password
            size="large"
        /></ElFormItem>
      </template>
      <template v-else>
        <ElFormItem v-if="!onboarding || !mailbox.codeStage.value" :label="$t('gate.address')">
          <div class="binding-address-row">
            <ElInput
              v-model="address"
              type="email"
              name="email"
              autocomplete="email"
              placeholder="name@example.com"
              size="large"
              @keydown.enter.prevent="send"
            />
            <ElButton
              v-if="!onboarding"
              size="large"
              :disabled="busy || !!mailbox.remaining.value || !address.trim()"
              @click="send"
              >{{
                mailbox.remaining.value
                  ? $t('gate.resend', { seconds: mailbox.remaining.value })
                  : $t(mailbox.valid.value ? 'verificationDesign.resendCode' : 'gate.send')
              }}</ElButton
            >
          </div>
        </ElFormItem>
        <ElFormItem v-if="!onboarding" :label="$t('gate.code')">
          <VerificationCodeInput
            v-model="code"
            class="compact-code"
            name="verification_code"
            :label="$t('gate.code')"
            :disabled="busy || !mailbox.valid.value"
            :failures="failures"
          />
        </ElFormItem>
        <EmailCodeField
          v-else-if="mailbox.codeStage.value"
          v-model="code"
          :address="address"
          :busy="busy"
          :remaining="mailbox.remaining.value"
          :valid="mailbox.valid.value"
          :failures="failures"
          @edit="editAddress"
          @send="send"
        />
      </template>
      <div :class="{ 'inline-enrollment-actions': !onboarding }">
        <ElButton
          :class="{ 'w-full': onboarding }"
          type="primary"
          native-type="submit"
          size="large"
          :loading="busy"
          :disabled="
            !totp &&
            (onboarding && !mailbox.codeStage.value
              ? !!mailbox.remaining.value
              : !mailbox.valid.value || (!onboarding && code.length !== 6))
          "
        >
          {{
            !totp && onboarding && !mailbox.codeStage.value
              ? mailbox.remaining.value
                ? $t('gate.resend', { seconds: mailbox.remaining.value })
                : $t('gate.send')
              : $t(totp && !setup ? 'gate.continue' : 'gate.bind')
          }}
        </ElButton>
        <ElButton v-if="!onboarding" text size="large" :disabled="busy" @click="emit('cancel')">
          {{ $t('common.cancel') }}
        </ElButton>
      </div>
      <ElButton
        v-if="onboarding && skippable"
        class="enrollment-skip w-full"
        link
        :disabled="busy"
        @click="skip"
        >{{ $t('gate.skip') }}</ElButton
      >
    </ElForm>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" />
    <div v-if="onboarding" class="onboarding-sign-out">
      <ElButton text :disabled="busy" @click="store.logOut()">{{ $t('gate.logout') }}</ElButton>
    </div>
  </section>
</template>

<style scoped>
  .inline-enrollment-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .inline-enrollment-actions .el-button,
  .inline-recovery-actions .el-button {
    margin-inline-start: 0;
  }
  .inline-recovery-actions .el-button--primary {
    order: -1;
  }
  .binding-address-row {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 10px;
  }
  .binding-address-row .el-input {
    min-width: 0;
    flex: 1;
  }
  .compact-code {
    max-width: 12.5rem;
  }

  .recovery-codes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 14px;
    margin: 14px 0;
    overflow-wrap: anywhere;
  }
  .form {
    width: 100%;
    max-width: 440px;
  }
  .onboarding-totp {
    max-width: 384px;
    margin-inline: auto;
  }
  .enrollment-steps {
    display: flex;
    gap: 12px;
    margin: 0 0 30px;
    padding: 0;
    list-style: none;
  }
  .enrollment-steps > li {
    display: flex;
    align-items: center;
    flex: 1;
    gap: 7px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .enrollment-steps > li:last-child {
    flex: none;
  }
  .enrollment-steps > li:not(:last-child)::after {
    flex: 1;
    min-width: 8px;
    height: 1px;
    background: var(--el-border-color);
    content: '';
  }
  .enrollment-step-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 22px;
    height: 22px;
    border: 1px solid var(--el-border-color);
    border-radius: 50%;
  }
  .enrollment-steps .is-current {
    color: var(--el-text-color-primary);
    font-weight: 600;
  }
  .enrollment-steps .is-current .enrollment-step-icon,
  .enrollment-steps .is-complete .enrollment-step-icon {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
  .title {
    margin: 0 0 22px;
    font-size: 24px;
    font-weight: 600;
  }
  .form .el-button + .el-button {
    margin-left: 0;
  }
  .totp-qr-frame {
    width: fit-content;
    margin: 0 auto 1rem;
    padding: 12px;
    background: white;
    border-radius: 8px;
  }
  .manual-setup {
    margin: 12px 0;
    text-align: center;
  }
  .manual-setup summary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    list-style: none;
    cursor: pointer;
  }
  .manual-setup[open] .manual-setup-chevron {
    transform: rotate(180deg);
  }
  .setup-key {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 8px;
    padding: 4px 8px 4px 12px;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
    text-align: start;
  }
  .setup-key code {
    overflow-wrap: anywhere;
  }
  .enrollment-recovery-actions {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
  }
  .onboarding-recovery-actions {
    flex-direction: column;
  }
  .enrollment-skip {
    margin-top: 16px;
  }
  .onboarding-sign-out {
    display: flex;
    justify-content: center;
    margin-top: 18px;
  }
  .onboarding-sign-out .el-button {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
