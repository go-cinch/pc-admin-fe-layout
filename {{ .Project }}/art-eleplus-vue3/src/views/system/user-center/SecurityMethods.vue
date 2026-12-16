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
  import EmailChangeDialog from './EmailChangeDialog.vue'

  import { isAxiosError } from 'axios'
  import { authClient, encryptCredential, type SessionResult } from '@/api/auth-service'
  import { adminDate } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { fetchGetUserInfo } from '@/api/auth'
  import {
    browserId,
    invalidateOnboarding,
    loadOptions,
    publicOptions,
    type EmailTicket
  } from '@/api/onboarding'
  import EnrollmentForm from '@/components/business/auth/EnrollmentForm.vue'
  import ProfileSecuritySection from './ProfileSecuritySection.vue'
  import { useUserStore } from '@/store/modules/user'
  import { $t } from '@/locales'

  const props = defineProps<{ canChangePassword?: boolean }>()
  const verifyFormId = useId()
  const unlinkFormId = useId()
  const store = useUserStore(),
    router = useRouter(),
    route = useRoute()
  const has = (action: string) => store.info.permission?.profile_actions?.includes(action) ?? false
  const timezone = useAdminTimezone()
  const text = (key: string) => $t('securityMethods.' + key)

  const emailOpen = ref(false)
  const emailBusy = ref(false)
  const emailFormKey = ref(0)
  const totpOpen = ref(false)
  const totpStarted = ref(false)
  const totpBusy = ref(false)
  const totpCompleting = ref(false)
  const totpStage = ref<'password' | 'scan' | 'recovery'>('password')

  const dialog = ref<'' | 'test' | 'recover' | 'unlink'>('')
  const bound = ref<boolean | undefined>(undefined)
  const loading = ref(true)
  const totpError = ref('')
  const busy = ref(false)
  const error = ref('')
  const code = ref('')
  const testVerified = ref(false)
  const codeVerified = ref(false)

  const emailSection = ref<InstanceType<typeof ProfileSecuritySection>>()
  const totpSection = ref<InstanceType<typeof ProfileSecuritySection>>()

  watch(totpOpen, (value) => {
    if (value) totpStarted.value = true
  })

  watch(code, () => {
    if (dialog.value && !busy.value) error.value = ''
    if (testVerified.value) testVerified.value = false
    if (codeVerified.value) codeVerified.value = false
  })

  const { ticket: mailTicket, valid: validMail, remaining, accept: acceptMail } = useMailCode()
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  const recoveryChoice = ref(false)
  const recoveryEmail = ref(false)
  const recoveryAddress = ref('')
  const recoveryLoading = ref(false)
  const recoveryOptionsFailed = ref(false)
  const awaitingSend = computed(() => recoveryEmail.value && !validMail.value)

  const unlink = shallowRef<{ totp: boolean; email: boolean; fallback?: string }>()
  const unlinkStep = ref<'method' | 'email' | 'identity'>('method')
  const unlinkLoading = ref(false)
  const unlinkStatusFailed = ref(false)
  const unlinkClock = useMailCode()

  const email = computed(() => store.info.email ?? '')
  watch(email, () => {
    emailOpen.value = false
  })
  const masked = computed(() => {
    const at = email.value.lastIndexOf('@')
    return at >= 0 ? `${email.value.slice(0, Math.min(at, 2))}***${email.value.slice(at)}` : ''
  })
  const allowedUnlink = computed(() =>
    ['unlink_by_email', 'unlink_by_password', 'unlink_by_factor'].some(has)
  )
  const frozenUntil = computed(() => {
    const deadline = store.info.securityFrozenUntil ?? 0
    return deadline > Date.now() ? deadline : 0
  })
  const frozenTooltip = computed(() =>
    frozenUntil.value
      ? $t('securityMethods.securityFrozenHint', {
          time: adminDate(frozenUntil.value, timezone.value)
        })
      : ''
  )
  const canSendUnlinkMail = computed(() => has('unlink_by_email'))
  const unlinkFallback = computed(() => {
    const value = unlink.value?.fallback
    if (value === 'password') return 'password'
    if (value === 'enroll') return 'enroll'
    return 'totp'
  })
  const canUseUnlinkFallback = computed(() =>
    has(unlinkFallback.value === 'password' ? 'unlink_by_password' : 'unlink_by_factor')
  )
  const unlinkFallbackIcon = computed(() =>
    unlinkFallback.value === 'password' ? 'lucide:lock-keyhole' : 'lucide:shield-check'
  )
  const unlinkFallbackHint = computed(() => {
    if (unlinkFallback.value === 'password') return $t('verificationDesign.passwordHint')
    if (unlinkFallback.value === 'enroll') return text('enrollHint')
    return $t('verificationDesign.totpHint')
  })
  const factorDialogTitle = computed(() => {
    if (dialog.value === 'test') return text('test')
    if (!recoveryChoice.value) return text('recover')
    return recoveryEmail.value
      ? $t('verificationDesign.resetAuthenticator')
      : $t('gate.useRecovery')
  })
  const savingRecovery = computed(() => totpStarted.value && totpStage.value === 'recovery')
  const noSecuritySettings = computed(
    () =>
      Boolean(publicOptions.value) &&
      !publicOptions.value?.email_enabled &&
      !publicOptions.value?.totp_enabled &&
      !props.canChangePassword
  )

  let alive = true
  let cueAbort: AbortController | undefined

  function closeDialog() {
    if (busy.value) return
    cueAbort?.abort()
    dialog.value = ''
    error.value = ''
    code.value = ''
    testVerified.value = false
    codeVerified.value = false
    recoveryChoice.value = false
    recoveryEmail.value = false
    unlinkStep.value = 'method'
    clearFailure()
  }

  async function cancelEmail() {
    emailOpen.value = false
    emailFormKey.value++
    await nextTick()
    emailSection.value?.focusAction()
  }

  async function cancelTotp() {
    totpOpen.value = false
    totpStarted.value = false
    totpStage.value = 'password'
    await nextTick()
    totpSection.value?.focusAction()
  }

  async function run(task: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      await task()
    } catch (cause: any) {
      if (!captureInvalidCode(cause))
        error.value = cause?.response?.data?.msg || cause?.message || text('error')
    } finally {
      busy.value = false
    }
  }

  async function loadTotp() {
    if (!publicOptions.value?.totp_enabled) {
      loading.value = false
      return
    }
    loading.value = true
    totpError.value = ''
    try {
      const { data } = await authClient.get('/info', { params: { f: 'totp' } })
      if (!alive) return
      bound.value = data.totp.bound
    } catch (cause: any) {
      if (!alive) return
      bound.value = undefined
      totpError.value = cause?.response?.data?.msg || cause?.message || text('error')
    } finally {
      if (alive) loading.value = false
    }
  }

  async function refreshAfterEmailChange() {
    invalidateOnboarding()
    const info = await fetchGetUserInfo({ fresh: true })
    if (!alive) return
    store.setUserInfo(info)
    if (info.emailBindingRequired) {
      await router.replace('/auth/bind-email')
    }
  }

  async function loadUnlinkStatus() {
    if (!email.value || !allowedUnlink.value) return
    unlinkLoading.value = true
    unlinkStatusFailed.value = false
    try {
      const { data } = await authClient.get<{
        server_time: number
        methods?: { totp: boolean; email: boolean; fallback?: string }
        email_code: Omit<EmailTicket, 'server_time'> & { completed?: boolean }
      }>('/status', {
        params: {
          purpose: 'email_unbind',
          f: 'methods,email_code',
          browser_uuid: browserId()
        }
      })
      if (!alive) return
      if (data.methods) unlink.value = data.methods
      unlinkClock.accept({ ...data.email_code, server_time: data.server_time })
      if (data.email_code?.completed) {
        if (dialog.value === 'unlink') dialog.value = ''
        await refreshAfterEmailChange()
      }
    } catch (cause: any) {
      if (!alive) return
      if (dialog.value === 'unlink') {
        unlinkStatusFailed.value = true
        error.value = cause?.response?.data?.msg || cause?.message || text('error')
      }
    } finally {
      if (alive) unlinkLoading.value = false
    }
  }

  async function load() {
    loading.value = true
    try {
      await (publicOptions.value ?? loadOptions())
      await loadTotp()
    } catch (cause: any) {
      if (alive) totpError.value = cause?.response?.data?.msg || cause?.message || text('error')
    } finally {
      if (alive) loading.value = false
    }
  }

  onMounted(() => {
    void load()
  })

  onBeforeUnmount(() => {
    alive = false
    cueAbort?.abort()
  })

  watch(
    [() => route.query.focus, () => publicOptions.value?.email_enabled, email, loading],
    async ([focus, emailEnabled, currentEmail, pending]) => {
      if (route.path !== '/profile' || focus !== 'email' || !emailEnabled || pending) return
      if (!currentEmail && has('bind_email')) emailOpen.value = true
      const { focus: _focus, ...query } = route.query
      await router.replace({ query })
    },
    { immediate: true }
  )

  watch(
    [() => route.query.recover, loading, bound, totpError],
    async ([recover, pending, isBound, failed]) => {
      if (route.path !== '/profile' || recover !== 'totp' || pending) return
      if (!failed && isBound && has('recover_totp')) {
        void openRecovery()
      }
      const { recover: _recover, ...query } = route.query
      await router.replace({ query })
    },
    { immediate: true }
  )

  async function completeEmailBinding() {
    emailOpen.value = false
    emailFormKey.value++
    store.setUserInfo(await fetchGetUserInfo({ fresh: true }))
  }

  async function completeTotpBinding() {
    if (totpCompleting.value) return
    totpCompleting.value = true
    try {
      store.setUserInfo(await fetchGetUserInfo({ fresh: true }))
      await loadTotp()
      totpOpen.value = false
      totpStarted.value = false
      totpStage.value = 'password'
    } catch (cause: any) {
      ElMessage.error(cause?.response?.data?.msg || cause?.message || text('error'))
    } finally {
      totpCompleting.value = false
    }
  }

  function openTest() {
    code.value = ''
    error.value = ''
    testVerified.value = false
    clearFailure()
    dialog.value = 'test'
  }

  function testCode() {
    if (testVerified.value) {
      closeDialog()
      return
    }
    return run(async () => {
      if (!/^\d{6}$/.test(code.value)) return failCode()
      const { data } = await authClient.post<{ verified: boolean }>('/totp/test', {
        verification_code: code.value
      })
      if (data?.verified !== true) return failCode()
      testVerified.value = true
    })
  }

  async function loadRecoveryMethods() {
    recoveryLoading.value = true
    recoveryOptionsFailed.value = false
    error.value = ''
    try {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'totp_recovery', f: 'methods' }
      })
      if (!alive || dialog.value !== 'recover') return
      recoveryAddress.value = data.methods?.email ? data.methods.address || '' : ''
    } catch (cause: any) {
      if (!alive || dialog.value !== 'recover') return
      recoveryOptionsFailed.value = true
      error.value = cause?.response?.data?.msg || cause?.message || text('error')
    } finally {
      if (alive) recoveryLoading.value = false
    }
  }

  function openRecovery() {
    code.value = ''
    error.value = ''
    codeVerified.value = false
    clearFailure()
    recoveryChoice.value = false
    recoveryEmail.value = false
    acceptMail()
    dialog.value = 'recover'
    void loadRecoveryMethods()
  }

  function backToRecoveryMethods() {
    recoveryChoice.value = false
    recoveryEmail.value = false
    code.value = ''
    error.value = ''
    codeVerified.value = false
    clearFailure()
  }

  function selectEmailRecovery() {
    if (validMail.value) {
      recoveryEmail.value = true
      recoveryChoice.value = true
      code.value = ''
      error.value = ''
      codeVerified.value = false
      clearFailure()
      return
    }
    return run(async () => {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'totp_recovery', f: 'email_code', browser_uuid: browserId() }
      })
      if (dialog.value !== 'recover') return
      acceptMail({ ...data.email_code, server_time: data.server_time })
      recoveryEmail.value = true
      recoveryChoice.value = true
    })
  }

  function sendRecovery() {
    if (remaining.value > 0) return
    return run(async () => {
      try {
        const { data } = await authClient.post('/totp/recovery/email-code', {
          browser_uuid: browserId()
        })
        acceptMail(data)
        code.value = ''
        clearFailure()
        codeVerified.value = false
      } catch (cause) {
        if (isAxiosError(cause) && cause.response?.data?.error_code === 'AUTH_EMAIL_COOLDOWN') {
          const { data } = await authClient.get('/status', {
            params: { purpose: 'totp_recovery', f: 'email_code', browser_uuid: browserId() }
          })
          acceptMail({ ...data.email_code, server_time: data.server_time })
          return
        }
        throw cause
      }
    })
  }

  function recover() {
    return run(async () => {
      const trimmed = code.value.trim()
      if (recoveryEmail.value) {
        if (!mailTicket.value?.verification_id || !validMail.value || !/^\d{6}$/.test(trimmed))
          return failCode()
      } else if (!trimmed) {
        return failCode()
      }
      const body = recoveryEmail.value
        ? {
            browser_uuid: browserId(),
            verification_id: mailTicket.value?.verification_id,
            verification_code: trimmed
          }
        : {}
      const { data } = await authClient.post<SessionResult>(
        '/totp/recovery/confirm',
        body,
        recoveryEmail.value ? {} : { headers: { 'X-Recovery-Code': trimmed } }
      )
      invalidateOnboarding()
      store.acceptSession(data)
      if (recoveryEmail.value) {
        codeVerified.value = true
        cueAbort = new AbortController()
        await waitVerificationSuccessCue(cueAbort.signal)
        if (!alive || cueAbort.signal.aborted) return
        codeVerified.value = false
      }
      dialog.value = ''
      await router.replace('/auth/bind-totp')
    })
  }

  async function openUnlink() {
    code.value = ''
    error.value = ''
    codeVerified.value = false
    clearFailure()
    unlinkStep.value = 'method'
    dialog.value = 'unlink'
    await loadUnlinkStatus()
  }

  function backUnlink() {
    code.value = ''
    error.value = ''
    codeVerified.value = false
    clearFailure()
    unlinkStep.value = 'method'
  }

  function sendUnlinkLink() {
    if (!canSendUnlinkMail.value || unlinkClock.remaining.value > 0) return
    return run(async () => {
      try {
        const { data } = await authClient.post<EmailTicket>('/email/unbind/request', {
          browser_uuid: browserId()
        })
        unlinkClock.accept(data)
        if (dialog.value === 'unlink') dialog.value = ''
        ElMessage.success(text('unlinkMailSent'))
      } catch (cause) {
        if (isAxiosError(cause) && cause.response?.data?.error_code === 'AUTH_EMAIL_COOLDOWN') {
          await loadUnlinkStatus()
          return
        }
        throw cause
      }
    })
  }

  function unlinkNow() {
    return run(async () => {
      const method = unlinkFallback.value
      const value = code.value.trim()
      if (method === 'password') {
        if (!value) throw new Error($t('auth.passwordRequired'))
        if (!has('unlink_by_password')) return
        await authClient.post(
          '/email/unbind',
          await encryptCredential('email_unbind', { password: value })
        )
      } else if (method === 'totp') {
        if (!/^\d{6}$/.test(value)) return failCode()
        if (!has('unlink_by_factor')) return
        await authClient.post('/email/unbind', {}, { headers: { 'X-TOTP-Code': value } })
        codeVerified.value = true
        cueAbort = new AbortController()
        await waitVerificationSuccessCue(cueAbort.signal)
        if (!alive || cueAbort.signal.aborted) return
        codeVerified.value = false
      } else {
        return
      }
      dialog.value = ''
      code.value = ''
      unlinkClock.accept()
      ElMessage.success(text('unlinkDone'))
      await refreshAfterEmailChange()
    })
  }
</script>
<template>
  <div class="security-methods" :aria-busy="loading">
    <p v-if="noSecuritySettings" class="empty-security-settings">
      {{ text('noSecuritySettings') }}
    </p>
    <ProfileSecuritySection
      v-if="publicOptions?.email_enabled"
      ref="emailSection"
      v-model:open="emailOpen"
      data-testid="profile-email"
      icon="lucide:mail"
      :title="text('emailBinding')"
      :busy="emailBusy"
    >
      <template #status>
        <ElTag :type="email ? 'success' : 'warning'">
          {{ text(email ? 'verifiedEmail' : 'unbound') }}
        </ElTag>
      </template>
      <template v-if="email" #summary>
        <p class="email-address">{{ masked }}</p>
        <p v-if="store.info.emailVerifiedAt">
          {{
            $t('securityMethods.linkedOn', {
              date: adminDate(store.info.emailVerifiedAt, timezone)
            })
          }}
        </p>
      </template>
      <template #actions="{ contentId }">
        <template v-if="email && frozenUntil && (has('change_email') || allowedUnlink)">
          <ElTooltip v-if="has('change_email')" :content="frozenTooltip" placement="top">
            <span class="email-frozen-trigger" data-testid="profile-change-email-frozen">
              <ElButton disabled>
                <ArtSvgIcon icon="lucide:arrow-right-left" class="mr-1.5" aria-hidden="true" />
                {{ text('rebind') }}
              </ElButton>
            </span>
          </ElTooltip>
          <ElTooltip v-if="allowedUnlink" :content="frozenTooltip" placement="top">
            <span class="email-frozen-trigger" data-testid="profile-unlink-email-frozen">
              <ElButton disabled>
                <ArtSvgIcon icon="lucide:unlink-2" class="mr-1.5" aria-hidden="true" />
                {{ text('unlink') }}
              </ElButton>
            </span>
          </ElTooltip>
        </template>
        <template v-else-if="email">
          <EmailChangeDialog
            v-if="has('change_email')"
            :email="email"
            :masked="masked"
            :disabled="busy"
            @complete="refreshAfterEmailChange"
          />
          <ElButton v-if="allowedUnlink" :disabled="busy" @click="openUnlink()">
            <ArtSvgIcon icon="lucide:unlink-2" class="mr-1.5" aria-hidden="true" />
            {{ text('unlink') }}
          </ElButton>
        </template>
        <ElButton
          v-else-if="has('bind_email')"
          :disabled="emailBusy"
          :aria-expanded="emailOpen"
          :aria-controls="contentId"
          @click="emailOpen = !emailOpen"
        >
          {{ emailOpen ? text('collapse') : $t('gate.email') }}
        </ElButton>
      </template>
      <EnrollmentForm
        v-if="!email && has('bind_email')"
        :key="`${store.info.userId}:${emailFormKey}`"
        step="email"
        @complete="completeEmailBinding"
        @busy="emailBusy = $event"
        @cancel="cancelEmail"
      />
    </ProfileSecuritySection>
    <VerificationDialog
      :model-value="dialog === 'unlink'"
      :title="text('unlink')"
      icon="unlink"
      :show-close="!busy"
      :close-on-click-modal="!busy"
      :close-on-press-escape="!busy"
      @update:model-value="!$event && closeDialog()"
    >
      <div v-if="unlinkLoading && !unlink" class="unlink-recipient" :aria-busy="true">
        <span class="unlink-recipient-icon" aria-hidden="true">
          <ArtSvgIcon icon="lucide:mail" aria-hidden="true" />
        </span>
        <div>
          <div class="unlink-recipient-label">{{ $t('verificationDesign.sendTo') }}</div>
          <div v-if="masked" class="unlink-recipient-address">{{ masked }}</div>
          <ElSkeleton v-else :rows="1" animated />
        </div>
      </div>
      <div v-else-if="unlink && unlinkStep === 'method'" class="verification-methods">
        <p class="verification-intro">{{ $t('verificationDesign.receiveQuestion') }}</p>
        <SecurityMethodCard
          v-if="canSendUnlinkMail"
          action
          icon="lucide:mail"
          :title="text('canReceive')"
          :description="
            unlink.email
              ? $t('verificationDesign.sendLinkHint', { email: masked || '—' })
              : $t('verificationDesign.sendUnavailable')
          "
          :disabled="busy || !unlink.email"
          @click="unlinkStep = 'email'"
        />
        <SecurityMethodCard
          v-if="canUseUnlinkFallback"
          action
          :icon="unlinkFallbackIcon"
          :title="text('noMail')"
          :description="unlinkFallbackHint"
          :disabled="busy"
          @click="unlinkStep = 'identity'"
        />
      </div>
      <div v-else-if="unlink && unlinkStep === 'email'">
        <SecurityMethodCard
          icon="lucide:mail"
          :title="$t('verificationDesign.verifyByEmail')"
          :description="$t('verificationDesign.sendLinkHint', { email: masked || '—' })"
        />
        <p class="verification-note">
          <ArtSvgIcon icon="lucide:info" aria-hidden="true" />
          <span>{{ text('pendingHelp') }}</span>
        </p>
      </div>
      <ElAlert
        v-else-if="unlink && unlinkStep === 'identity' && unlinkFallback === 'enroll'"
        type="warning"
        show-icon
        :closable="false"
        :title="text('enrollHint')"
      />
      <ElForm
        v-else-if="unlink && unlinkStep === 'identity'"
        :id="unlinkFormId"
        class="dialog-form"
        label-position="top"
        @submit.prevent="unlinkNow"
      >
        <SecurityMethodCard
          :icon="unlinkFallbackIcon"
          :title="
            $t(
              unlinkFallback === 'password'
                ? 'verificationDesign.verifyPassword'
                : 'verificationDesign.verifyFactor'
            )
          "
          :description="$t('verificationDesign.unlinkEffect', { email: masked || '—' })"
        />
        <ElFormItem
          class="mt-4"
          :label="
            unlinkFallback === 'password' ? $t('profile.password.oldPassword') : $t('gate.code')
          "
        >
          <ElInput
            v-if="unlinkFallback === 'password'"
            id="unlink-proof"
            v-model="code"
            type="password"
            autocomplete="current-password"
            size="large"
            show-password
            :disabled="busy"
          />
          <VerificationCodeInput
            v-else
            id="unlink-proof"
            v-model="code"
            :label="$t('gate.code')"
            :failures="failures"
            :verified="codeVerified"
            :disabled="busy || codeVerified"
          />
        </ElFormItem>
      </ElForm>
      <ElAlert v-if="error" class="mt-3" :title="error" type="error" :closable="false" />
      <template #footer>
        <ElButton v-if="unlink && unlinkStep !== 'method'" :disabled="busy" @click="backUnlink">
          {{ $t('verificationDesign.chooseAnother') }}
        </ElButton>
        <ElButton v-else :disabled="busy" @click="closeDialog">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          v-if="!unlink && unlinkStatusFailed"
          type="primary"
          :loading="unlinkLoading"
          @click="loadUnlinkStatus()"
        >
          {{ text('retry') }}
        </ElButton>
        <ElButton
          v-if="unlink && unlinkStep === 'email' && canSendUnlinkMail"
          type="primary"
          :loading="busy"
          :disabled="!unlink.email || unlinkClock.remaining.value > 0"
          @click="sendUnlinkLink"
        >
          {{
            unlinkClock.remaining.value
              ? $t('gate.resend', { seconds: unlinkClock.remaining.value })
              : text('sendLink')
          }}
        </ElButton>
        <ElButton
          v-if="unlink && unlinkStep === 'identity' && unlinkFallback !== 'enroll'"
          native-type="submit"
          :form="unlinkFormId"
          type="danger"
          :loading="busy"
        >
          {{ text('confirmUnlink') }}
        </ElButton>
      </template>
    </VerificationDialog>
    <slot name="password" />
    <ProfileSecuritySection
      v-if="publicOptions?.totp_enabled"
      ref="totpSection"
      v-model:open="totpOpen"
      data-testid="profile-totp"
      icon="lucide:shield-check"
      :title="text('authenticator')"
      :action="
        !loading && !totpError && bound === false && has('enroll_totp')
          ? $t('gate.totp')
          : undefined
      "
      :busy="totpBusy || totpStage === 'recovery'"
    >
      <template v-if="!loading && !totpError && (bound !== undefined || savingRecovery)" #status>
        <ElTag :type="bound || savingRecovery ? 'success' : 'warning'">
          {{ text(bound || savingRecovery ? 'bound' : 'unbound') }}
        </ElTag>
      </template>
      <template v-if="loading || totpError" #summary>
        <ElSkeleton v-if="loading" :rows="1" animated />
        <ElAlert v-else-if="totpError" type="error" show-icon :closable="false" :title="totpError">
          <ElButton size="small" @click="loadTotp">{{ text('retry') }}</ElButton>
        </ElAlert>
      </template>
      <template v-if="bound && !loading && !totpError && !savingRecovery" #actions>
        <ElButton
          v-if="has('test_totp')"
          data-testid="totp-test"
          :disabled="busy"
          @click="openTest"
        >
          {{ text('test') }}
        </ElButton>
        <ElButton
          v-if="has('recover_totp')"
          data-testid="totp-restart-recovery"
          :disabled="busy"
          @click="openRecovery"
        >
          {{ text('recover') }}
        </ElButton>
      </template>
      <EnrollmentForm
        v-if="totpStarted && has('enroll_totp')"
        step="totp"
        :completing="totpCompleting"
        @complete="completeTotpBinding"
        @busy="totpBusy = $event"
        @stage="totpStage = $event"
        @cancel="cancelTotp"
      />
    </ProfileSecuritySection>
    <VerificationDialog
      :model-value="dialog === 'test' || dialog === 'recover'"
      :title="factorDialogTitle"
      :icon="dialog === 'test' ? 'shield' : 'shield-badge'"
      :verified="dialog === 'test' && testVerified"
      :show-close="!busy"
      :close-on-click-modal="!busy"
      :close-on-press-escape="!busy"
      @update:model-value="!$event && closeDialog()"
    >
      <div v-if="dialog === 'recover' && !recoveryChoice" class="verification-methods">
        <p class="verification-intro">{{ $t('verificationDesign.resetMethod') }}</p>
        <SecurityMethodCard
          action
          icon="lucide:shield-check"
          :title="$t('gate.useRecovery')"
          :description="$t('verificationDesign.savedRecoveryHint')"
          :disabled="busy"
          @click="
            () => {
              recoveryEmail = false
              recoveryChoice = true
              code = ''
              error = ''
            }
          "
        />
        <ElSkeleton v-if="recoveryLoading" :rows="1" animated />
        <SecurityMethodCard
          v-else-if="has('recover_totp_by_email') && recoveryAddress"
          action
          icon="lucide:mail"
          :title="$t('verificationDesign.resetAuthenticator')"
          :description="$t('verificationDesign.sendToEmail', { email: recoveryAddress })"
          :disabled="busy"
          @click="selectEmailRecovery"
        />
      </div>
      <ElForm
        v-else
        class="dialog-form"
        label-position="top"
        :id="verifyFormId"
        @submit.prevent="dialog === 'test' ? testCode() : awaitingSend ? sendRecovery() : recover()"
      >
        <VerificationMailAddress v-if="awaitingSend" :address="recoveryAddress" />
        <ElFormItem
          v-else
          :label="$t(dialog === 'recover' && !recoveryEmail ? 'gate.recoveryCode' : 'gate.code')"
        >
          <template v-if="recoveryEmail" #label>
            <span class="verification-code-label-row code-label-row">
              <span>{{ $t('gate.code') }}</span>
              <span v-if="recoveryAddress" class="verification-code-email">{{
                recoveryAddress
              }}</span>
            </span>
          </template>
          <VerificationCodeInput
            v-model="code"
            name="verification_code"
            :recovery="dialog === 'recover' && !recoveryEmail"
            :disabled="
              busy || (dialog === 'test' && testVerified) || (recoveryEmail && codeVerified)
            "
            :verified="(dialog === 'test' && testVerified) || (recoveryEmail && codeVerified)"
            :label="$t(dialog === 'recover' && !recoveryEmail ? 'gate.recoveryCode' : 'gate.code')"
            :failures="failures"
          />
        </ElFormItem>
        <span v-if="dialog === 'test' && testVerified" role="status" class="sr-only">
          {{ text('verified') }}
        </span>
        <VerificationMailDelivery
          v-if="recoveryEmail && !awaitingSend"
          :address="recoveryAddress"
          :remaining="remaining"
          :busy="busy"
          @resend="sendRecovery"
        />
        <p v-if="recoveryEmail && !awaitingSend" class="verification-intro mt-2.5">
          {{ $t('verificationDesign.resetWarning') }}
        </p>
      </ElForm>
      <ElAlert v-if="error" class="mt-3" :title="error" type="error" :closable="false" />
      <template #footer>
        <ElButton
          v-if="dialog === 'recover' && recoveryChoice"
          :disabled="busy"
          @click="backToRecoveryMethods"
          >{{ $t('verificationDesign.chooseAnother') }}</ElButton
        >
        <ElButton
          v-else-if="!(dialog === 'test' && testVerified)"
          :disabled="busy"
          @click="closeDialog"
          >{{ $t('common.cancel') }}</ElButton
        >
        <ElButton
          v-if="dialog === 'recover' && !recoveryChoice && recoveryOptionsFailed"
          type="primary"
          data-testid="recovery-retry-methods"
          :loading="recoveryLoading"
          @click="loadRecoveryMethods"
        >
          {{ text('retry') }}
        </ElButton>
        <ElButton
          v-if="dialog === 'test' || recoveryChoice"
          native-type="submit"
          :form="verifyFormId"
          :disabled="awaitingSend && !!remaining"
          type="primary"
          :loading="busy"
          >{{
            dialog === 'test'
              ? testVerified
                ? text('done')
                : $t('gate.verify')
              : awaitingSend
                ? remaining
                  ? $t('gate.resend', { seconds: remaining })
                  : $t('gate.confirmSend')
                : $t('gate.confirmReset')
          }}</ElButton
        >
      </template>
    </VerificationDialog>
  </div>
</template>
<style scoped>
  .empty-security-settings {
    padding: 24px 26px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }
  .email-address {
    font-weight: 500;
  }
  .email-frozen-trigger {
    display: inline-flex;
    cursor: not-allowed;
  }
  .unlink-pending-alert {
    margin-top: 12px;
  }
  .unlink-pending-actions {
    display: flex;
    gap: 12px;
    margin-top: 6px;
  }
  .unlink-recipient {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 68px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--el-border-radius-base) + 4px);
  }
  .unlink-recipient-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border-radius: calc(var(--el-border-radius-base) + 4px);
  }
  .unlink-recipient-icon :deep(svg) {
    width: 18px;
    height: 18px;
  }
  .unlink-recipient-label {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
  .unlink-recipient-address {
    margin-top: 2px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
  .el-form {
    max-width: 440px;
    margin-top: 16px;
  }
  .el-form.dialog-form {
    max-width: none;
    margin-top: 0;
  }
</style>
