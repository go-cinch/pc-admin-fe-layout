<script setup lang="ts">
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { AxiosError } from 'axios'
  import { useClipboard } from '@vueuse/core'
  import QrcodeVue from 'qrcode.vue'
  import { authClient } from '@/api/auth-service'
  import {
    bindEmail,
    confirmTotp,
    emailStatus,
    invalidateOnboarding,
    requirements,
    sendCode,
    setupTotp,
    skipStep
  } from '@/api/onboarding'
  import { useAddressCode } from './use-mail-code'
  import { useCodeFeedback, waitVerificationSuccessCue } from './use-verification-code'
  import EmailCodeField from '@/components/business/auth/EmailCodeField.vue'
  import { useUserStore } from '@/store/modules/user'
  import { $t } from '@/locales'

  const props = defineProps<{
    step: 'totp' | 'email'
    onboarding?: boolean
    completing?: boolean
    onAdvance?: () => Promise<unknown> | void
  }>()
  const emit = defineEmits<{
    complete: []
    cancel: []
    busy: [value: boolean]
    stage: [value: 'password' | 'scan' | 'recovery']
  }>()
  const store = useUserStore()
  const totp = computed(() => props.step === 'totp')
  const skippable = computed(() =>
    totp.value ? requirements.value?.totp_skip_allowed : !requirements.value?.email_binding_required
  )
  const address = ref(''),
    password = ref(''),
    code = ref(''),
    codeVerified = ref(false),
    error = ref(''),
    busy = ref(false),
    skipping = ref(false),
    advancing = ref(false)
  const recoveryCodes = ref<string[]>([]),
    setup = shallowRef<Awaited<ReturnType<typeof setupTotp>>>(),
    setupExpired = ref(false)
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  let cueAbort: AbortController | undefined
  let alive = true
  const draftKey = computed(() =>
    store.info.userId ? `art-email-binding:${store.info.userId}` : ''
  )
  const addressValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.value.trim()))
  watch(
    () =>
      busy.value || skipping.value || Boolean(props.completing) || recoveryCodes.value.length > 0,
    (locked) => emit('busy', locked),
    { immediate: true }
  )
  const needPassword = ref(false)
  const currentStage = computed<'password' | 'scan' | 'recovery'>(() => {
    if (recoveryCodes.value.length > 0) return 'recovery'
    if (setup.value || !needPassword.value) return 'scan'
    return 'password'
  })
  watch(currentStage, (value) => emit('stage', value), { immediate: true })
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
  let hydratingDraft = !totp.value
  watch(address, (value) => {
    code.value = ''
    clearFailure()
    error.value = ''
    if (!totp.value && !hydratingDraft && draftKey.value) {
      try {
        sessionStorage.setItem(draftKey.value, value)
      } catch {
        /* Storage is optional. */
      }
    }
  })
  function clearDraft() {
    if (!draftKey.value) return
    try {
      sessionStorage.removeItem(draftKey.value)
    } catch {
      /* Storage is optional. */
    }
  }
  function handleCancel() {
    if (!totp.value) clearDraft()
    emit('cancel')
  }
  watch(code, () => {
    codeVerified.value = false
  })
  onBeforeUnmount(() => {
    alive = false
    clearTimeout(expiryTimer)
    cueAbort?.abort()
  })
  async function run(action: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (cause) {
      if (captureInvalidCode(cause)) return
      if (
        totp.value &&
        !needPassword.value &&
        cause instanceof AxiosError &&
        cause.response?.data?.error_code === 'AUTH_INCORRECT_PASSWORD'
      ) {
        needPassword.value = true
        setup.value = undefined
        setupExpired.value = false
        clearTimeout(expiryTimer)
        return
      }
      error.value =
        cause instanceof AxiosError ? cause.response?.data?.msg || cause.message : String(cause)
    } finally {
      busy.value = false
    }
  }
  function scheduleSetupExpiry(expiredAt?: number) {
    clearTimeout(expiryTimer)
    setupExpired.value = false
    if (typeof expiredAt === 'number' && Number.isFinite(expiredAt)) {
      const delay = Math.max(0, expiredAt - Date.now())
      if (delay === 0) setupExpired.value = true
      else
        expiryTimer = setTimeout(() => {
          setupExpired.value = true
        }, delay)
    }
  }
  async function startSetup() {
    if (needPassword.value && !password.value.trim()) {
      throw new Error($t('auth.passwordRequired'))
    }
    const next = await setupTotp(needPassword.value ? password.value : undefined)
    setup.value = next
    password.value = ''
    code.value = ''
    scheduleSetupExpiry(next.expired_at)
  }
  function refreshQr() {
    if (busy.value) return
    clearTimeout(expiryTimer)
    code.value = ''
    clearFailure()
    error.value = ''
    if (needPassword.value) {
      setup.value = undefined
      setupExpired.value = false
      return
    }
    return run(startSetup)
  }
  function load() {
    if (!totp.value) {
      if (draftKey.value) {
        try {
          const saved = sessionStorage.getItem(draftKey.value)
          if (saved) address.value = saved
        } catch {
          /* Storage is optional. */
        }
      }
      hydratingDraft = false
      return
    }
    return run(async () => {
      const status = await authClient.get('/status', {
        params: { purpose: 'totp_enrollment', f: 'requirements' }
      })
      needPassword.value = status.data.requirements.password_required
      if (!needPassword.value) await startSetup()
    })
  }
  onMounted(load)
  async function advance() {
    if (advancing.value) return
    invalidateOnboarding()
    if (props.onAdvance) {
      advancing.value = true
      try {
        await props.onAdvance()
      } finally {
        advancing.value = false
      }
    } else {
      emit('complete')
    }
  }
  function submit() {
    if (!totp.value && !mailbox.codeStage.value) return send()
    return run(async () => {
      if (totp.value && !setup.value) {
        await startSetup()
        return
      }
      if (totp.value && setupExpired.value) return
      if (!/^\d{6}$/.test(code.value)) return failCode()
      if (totp.value) {
        const result = await confirmTotp(code.value)
        store.acceptSession(result)
        clearTimeout(expiryTimer)
        setupExpired.value = false
        codeVerified.value = true
        cueAbort = new AbortController()
        await waitVerificationSuccessCue(cueAbort.signal)
        if (!alive || cueAbort.signal.aborted) return
        codeVerified.value = false
        recoveryCodes.value = result.recovery_codes
        setup.value = undefined
        code.value = ''
      } else {
        const id = mailbox.ticket.value?.verification_id
        if (!id || !mailbox.valid.value) return failCode()
        const session = await bindEmail(address.value.trim().toLowerCase(), id, code.value)
        store.acceptSession(session)
        codeVerified.value = true
        cueAbort = new AbortController()
        await waitVerificationSuccessCue(cueAbort.signal)
        if (!alive || cueAbort.signal.aborted) return
        codeVerified.value = false
        clearDraft()
        await advance()
      }
    })
  }
  function send() {
    return run(async () => {
      const email = address.value.trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error($t('gate.emailInvalid'))
      const previousId = mailbox.ticket.value?.verification_id
      let result: Awaited<ReturnType<typeof sendCode>> | undefined
      try {
        result = await sendCode('bind', email)
      } catch (cause) {
        const status = cause instanceof AxiosError ? cause.response?.status : undefined
        if (status && status !== 502 && status !== 504) throw cause
        const recovered = await emailStatus('bind', email).catch(() => undefined)
        if (
          recovered?.verification_id &&
          recovered.verification_id !== previousId &&
          (recovered.expired_at ?? 0) > recovered.server_time
        ) {
          result = recovered
        } else {
          throw cause
        }
      }
      if (result && address.value.trim() === email) mailbox.accept(result)
    })
  }
  async function skip() {
    if (!skippable.value || busy.value || skipping.value) return
    skipping.value = true
    error.value = ''
    try {
      await skipStep(totp.value ? 'totp' : 'email')
      await advance()
    } catch (cause) {
      error.value =
        cause instanceof AxiosError ? cause.response?.data?.msg || cause.message : String(cause)
    } finally {
      skipping.value = false
    }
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
        <ElButton
          type="primary"
          size="large"
          data-testid="totp-save-recovery"
          :loading="Boolean(completing) || advancing"
          @click="advance"
          >{{ $t('gate.recoverySaved') }}</ElButton
        >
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
          <div class="totp-qr-frame">
            <QrcodeVue :value="setup.uri" :size="184" />
            <div v-if="setupExpired" class="totp-qr-expired">
              <span>{{ $t('securityMethods.qrExpired') }}</span>
              <ElButton size="small" type="primary" :loading="busy" @click="refreshQr">
                {{ $t('securityMethods.refreshQr') }}
              </ElButton>
            </div>
          </div>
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
                :disabled="setupExpired"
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
              :disabled="busy || codeVerified || setupExpired"
              :verified="codeVerified"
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
        <ElFormItem v-if="!mailbox.codeStage.value" :label="$t('gate.address')">
          <ElInput
            v-model="address"
            type="email"
            name="email"
            autocomplete="email"
            placeholder="name@example.com"
            size="large"
            @keydown.enter.prevent="send"
          />
        </ElFormItem>
        <EmailCodeField
          v-else
          v-model="code"
          :address="address"
          :busy="busy"
          :verified="codeVerified"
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
            skipping ||
            codeVerified ||
            (totp && setupExpired) ||
            (!totp &&
              (!mailbox.codeStage.value
                ? (!onboarding && !addressValid) || !!mailbox.remaining.value
                : !mailbox.valid.value || (!onboarding && code.length !== 6)))
          "
        >
          {{
            !totp && !mailbox.codeStage.value
              ? mailbox.remaining.value
                ? $t('gate.resend', { seconds: mailbox.remaining.value })
                : $t('securityMethods.next')
              : $t(totp && !setup ? 'gate.continue' : 'gate.bind')
          }}
        </ElButton>
        <ElButton v-if="!onboarding" text size="large" :disabled="busy" @click="handleCancel">
          {{ $t('common.cancel') }}
        </ElButton>
      </div>
      <ElButton
        v-if="onboarding && skippable"
        class="enrollment-skip w-full"
        link
        :loading="skipping"
        :disabled="busy"
        @click="skip"
        >{{ $t('gate.skip') }}</ElButton
      >
    </ElForm>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" />
    <div v-if="onboarding" class="onboarding-sign-out">
      <ElButton text :disabled="busy || skipping" @click="store.logOut()">{{
        $t('gate.logout')
      }}</ElButton>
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
    position: relative;
    width: fit-content;
    margin: 0 auto 1rem;
    padding: 12px;
    background: white;
    border-radius: 8px;
  }
  .totp-qr-expired {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: rgb(255 255 255 / 92%);
    color: var(--el-text-color-primary);
    font-size: 13px;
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
