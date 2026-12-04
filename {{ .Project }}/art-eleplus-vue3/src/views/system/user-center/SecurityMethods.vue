<script setup lang="ts">
  import VerificationMailAddress from '@/components/business/auth/VerificationMailAddress.vue'
  import VerificationMailDelivery from '@/components/business/auth/VerificationMailDelivery.vue'
  import { useCodeFeedback } from '@/components/business/auth/use-verification-code'
  import { useMailCode } from '@/components/business/auth/use-mail-code'
  import VerificationDialog from '@/components/business/auth/VerificationDialog.vue'
  import VerificationCodeInput from '@/components/business/auth/VerificationCodeInput.vue'

  import { ArrowRight, Key, Message } from '@element-plus/icons-vue'
  const verifyFormId = useId()
  const unlinkFormId = useId()
  import { authClient, encryptCredential, type SessionResult } from '@/api/auth-service'
  import { adminDate } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { fetchGetUserInfo } from '@/api/auth'
  import {
    browserId,
    emailStatus,
    invalidateOnboarding,
    loadOptions,
    publicOptions
  } from '@/api/onboarding'
  import EnrollmentForm from '@/components/business/auth/EnrollmentForm.vue'
  import ProfileSecuritySection from './ProfileSecuritySection.vue'
  import { useUserStore } from '@/store/modules/user'
  import { $t } from '@/locales'
  const store = useUserStore(),
    router = useRouter(),
    route = useRoute()
  const has = (action: string) => store.info.permission?.profile_actions?.includes(action) ?? false
  const showUnlinkProof = ref(false),
    recoveryChoice = ref(false)
  const timezone = useAdminTimezone()
  const panel = ref<'' | 'email' | 'totp' | 'test' | 'recover' | 'unlink'>('')
  const bound = ref(false),
    loading = ref(true),
    busy = ref(false),
    error = ref(''),
    code = ref('')
  const enrollmentBusy = ref(false)
  const actionBusy = computed(() => busy.value || enrollmentBusy.value)
  const emailSection = ref<InstanceType<typeof ProfileSecuritySection>>()
  const totpSection = ref<InstanceType<typeof ProfileSecuritySection>>()
  const dialogOpen = computed(
    () => panel.value === 'unlink' || panel.value === 'recover' || panel.value === 'test'
  )
  watch(code, () => {
    if (dialogOpen.value && !busy.value) error.value = ''
  })
  const { ticket: mailTicket, valid: validMail, remaining, accept: acceptMail } = useMailCode()
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  const confirmResend = ref(false)
  const recoveryEmail = ref(false),
    recoveryAddress = ref(''),
    linkSent = ref(false)
  const awaitingSend = computed(
    () => recoveryEmail.value && (confirmResend.value || !validMail.value)
  )
  const unlink = shallowRef<{ totp: boolean; email: boolean; fallback?: string }>()
  const email = computed(() => store.info.email ?? '')
  const masked = computed(() => {
    const at = email.value.lastIndexOf('@')
    return at >= 0 ? `${email.value.slice(0, Math.min(at, 2))}***${email.value.slice(at)}` : ''
  })
  const allowedUnlink = computed(() =>
    ['unlink_by_email', 'unlink_by_password', 'unlink_by_factor'].some(has)
  )
  const text = (key: string) => $t('securityMethods.' + key)
  const emailOpen = computed(() => panel.value === 'email')
  const totpOpen = computed({
    get: () => panel.value === 'totp',
    set: (open) => select(open ? 'totp' : '')
  })
  function select(value: typeof panel.value) {
    enrollmentBusy.value = false
    panel.value = value
    showUnlinkProof.value = false
    recoveryChoice.value = false
    error.value = ''
    code.value = ''
    acceptMail()
    clearFailure()
    confirmResend.value = false
    linkSent.value = false
    recoveryEmail.value = false
  }
  async function cancelEnrollment(section: 'email' | 'totp') {
    select('')
    await nextTick()
    const target = section === 'email' ? emailSection.value : totpSection.value
    target?.focusAction()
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
  async function load() {
    loading.value = true
    try {
      const options = publicOptions.value ?? (await loadOptions())
      if (options.totp_enabled && ['enroll_totp', 'test_totp', 'recover_totp'].some(has)) {
        const { data } = await authClient.get('/info', { params: { f: 'totp' } })
        bound.value = data.totp.bound
      }
      if (options.email_enabled && !email.value && has('bind_email')) await emailStatus('bind', '')
    } catch (cause: any) {
      error.value = cause?.response?.data?.msg || cause.message
    } finally {
      loading.value = false
    }
  }
  onMounted(load)
  watch(
    [() => route.query.focus, () => publicOptions.value?.email_enabled, email, loading],
    async ([focus, emailEnabled, currentEmail, pending]) => {
      if (route.path !== '/profile' || focus !== 'email' || !emailEnabled || pending) return
      if (!currentEmail && has('bind_email')) select('email')
      const { focus: _focus, ...query } = route.query
      await router.replace({ query })
    },
    { immediate: true }
  )
  async function refresh() {
    select('')
    store.setUserInfo(await fetchGetUserInfo())
    await load()
  }
  function testCode() {
    return run(async () => {
      if (!/^\d{6}$/.test(code.value)) return failCode()
      await authClient.post('/totp/test', { verification_code: code.value })
      select('')
      ElMessage.success(text('verified'))
    })
  }
  function openRecovery() {
    return run(async () => {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'totp_recovery', f: 'methods' }
      })
      recoveryAddress.value = data.methods.email ? data.methods.address : ''
      select('recover')
    })
  }
  function recover() {
    return run(async () => {
      if (!code.value.trim() || (recoveryEmail.value && !/^\d{6}$/.test(code.value)))
        return failCode()
      const body = recoveryEmail.value
        ? {
            browser_uuid: browserId(),
            verification_id: mailTicket.value?.verification_id,
            verification_code: code.value
          }
        : {}
      const { data } = await authClient.post<SessionResult>(
        '/totp/recovery/confirm',
        body,
        recoveryEmail.value ? {} : { headers: { 'X-Recovery-Code': code.value.trim() } }
      )
      select('')
      invalidateOnboarding()
      store.acceptSession(data)
      await router.replace('/auth/bind-totp')
    })
  }
  function selectEmailRecovery() {
    return run(async () => {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'totp_recovery', f: 'email_code', browser_uuid: browserId() }
      })
      if (panel.value !== 'recover') return
      acceptMail({ ...data.email_code, server_time: data.server_time })
      confirmResend.value = false
      recoveryEmail.value = true
      recoveryChoice.value = true
    })
  }
  function sendRecovery() {
    return run(async () => {
      const { data } = await authClient.post('/totp/recovery/email-code', {
        browser_uuid: browserId()
      })
      acceptMail(data)
      confirmResend.value = false
    })
  }
  function openUnlink() {
    return run(async () => {
      const { data } = await authClient.get('/status', {
        params: { purpose: 'email_unbind', f: 'methods,email_code', browser_uuid: browserId() }
      })
      unlink.value = data.methods
      select('unlink')
    })
  }
  function sendLink() {
    return run(async () => {
      await authClient.post('/email/unbind/request', { browser_uuid: browserId() })
      linkSent.value = true
    })
  }
  function unlinkNow() {
    return run(async () => {
      const method = unlink.value?.fallback
      if (!code.value.trim()) {
        if (method === 'password') throw Error($t('auth.passwordRequired'))
        return failCode()
      }
      if (method === 'password' && has('unlink_by_password'))
        await authClient.post(
          '/email/unbind',
          await encryptCredential('email_unbind', { password: code.value })
        )
      else if ((method === 'totp' || method === 'verification') && has('unlink_by_factor'))
        await authClient.post('/email/unbind', {}, { headers: { 'X-TOTP-Code': code.value } })
      else return
      await refresh()
    })
  }
  function requestResend() {
    confirmResend.value = true
    code.value = ''
    clearFailure()
  }
</script>
<template>
  <div class="security-methods" :aria-busy="loading">
    <ElAlert v-if="error && !dialogOpen" type="error" :title="error" :closable="false" />
    <ProfileSecuritySection
      v-if="publicOptions?.email_enabled && (has('bind_email') || allowedUnlink)"
      ref="emailSection"
      data-testid="profile-email"
      icon="lucide:mail"
      :title="text('emailBinding')"
      :open="emailOpen"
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
        <ElButton v-if="email && allowedUnlink" :disabled="actionBusy" @click="openUnlink">
          {{ text('unlink') }}
        </ElButton>
        <ElButton
          v-else-if="!email && has('bind_email')"
          :disabled="actionBusy"
          :aria-expanded="emailOpen"
          :aria-controls="contentId"
          @click="select(emailOpen ? '' : 'email')"
        >
          {{ emailOpen ? text('collapse') : $t('gate.email') }}
        </ElButton>
      </template>
      <EnrollmentForm
        v-if="emailOpen"
        step="email"
        @complete="refresh"
        @busy="enrollmentBusy = $event"
        @cancel="cancelEnrollment('email')"
      />
    </ProfileSecuritySection>
    <VerificationDialog
      :model-value="panel === 'unlink'"
      :title="text('unlink')"
      icon="mail"
      :description="$t('verificationDesign.mailUnlinkHint')"
      @update:model-value="!$event && select('')"
    >
      <ElForm
        v-if="unlink"
        :id="unlinkFormId"
        label-position="top"
        @submit.prevent="showUnlinkProof && unlinkNow()"
      >
        <p class="verification-mailbox"
          ><ElIcon><Message /></ElIcon><span>{{ masked }}</span></p
        >
        <template v-if="!showUnlinkProof">
          <ElButton
            v-if="
              unlink.fallback === 'password'
                ? has('unlink_by_password')
                : ['totp', 'verification'].includes(unlink.fallback || '') &&
                  has('unlink_by_factor')
            "
            link
            type="primary"
            :disabled="busy"
            @click="showUnlinkProof = true"
            >{{ text('noMail') }}</ElButton
          >
          <ElButton
            v-if="unlink.fallback === 'enroll' && has('enroll_totp')"
            @click="select('totp')"
            >{{ $t('gate.totp') }}</ElButton
          >
        </template>
        <template v-else>
          <ElFormItem
            :label="
              unlink.fallback === 'password' ? $t('profile.password.oldPassword') : $t('gate.code')
            "
          >
            <ElInput
              v-if="unlink.fallback === 'password'"
              id="unlink-proof"
              v-model="code"
              type="password"
              autocomplete="current-password"
              size="large"
              show-password
            />
            <VerificationCodeInput
              v-else
              id="unlink-proof"
              v-model="code"
              :label="$t('gate.code')"
              :failures="failures"
            />
          </ElFormItem>
        </template>
        <ElAlert v-if="error" :title="error" type="error" :closable="false" />
      </ElForm>
      <template #footer>
        <ElButton :disabled="busy" @click="select('')">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          v-if="!showUnlinkProof && unlink?.email && has('unlink_by_email')"
          type="primary"
          :disabled="linkSent || busy"
          @click="sendLink"
          >{{ text(linkSent ? 'linkSent' : 'sendLink') }}</ElButton
        >
        <ElButton
          v-if="showUnlinkProof"
          native-type="submit"
          :form="unlinkFormId"
          type="primary"
          :loading="busy"
          >{{ text('confirmUnlink') }}</ElButton
        >
      </template>
    </VerificationDialog>
    <slot name="password" />
    <ProfileSecuritySection
      v-if="publicOptions?.totp_enabled && ['enroll_totp', 'test_totp', 'recover_totp'].some(has)"
      ref="totpSection"
      data-testid="profile-totp"
      v-model:open="totpOpen"
      icon="lucide:shield-check"
      :title="text('authenticator')"
      :action="!bound && !loading && has('enroll_totp') ? $t('gate.totp') : undefined"
      :busy="actionBusy"
    >
      <template v-if="!loading" #status>
        <ElTag :type="bound ? 'success' : 'warning'">{{ text(bound ? 'bound' : 'unbound') }}</ElTag>
      </template>
      <template v-if="loading" #summary>
        <ElSkeleton :rows="0" animated />
      </template>
      <template v-if="bound && !loading" #actions>
        <ElButton
          v-if="has('test_totp')"
          data-testid="totp-test"
          :disabled="actionBusy"
          @click="select('test')"
        >
          {{ text('test') }}
        </ElButton>
        <ElButton
          v-if="has('recover_totp')"
          data-testid="totp-restart-recovery"
          :disabled="actionBusy"
          @click="openRecovery"
        >
          {{ text('recover') }}
        </ElButton>
      </template>
      <EnrollmentForm
        v-if="totpOpen"
        step="totp"
        @complete="refresh"
        @busy="enrollmentBusy = $event"
        @cancel="cancelEnrollment('totp')"
      />
    </ProfileSecuritySection>
    <VerificationDialog
      :model-value="panel === 'test' || panel === 'recover'"
      :title="text(panel === 'test' ? 'test' : 'recover')"
      icon="shield"
      :description="panel === 'recover' ? $t('verificationDesign.recoveryConsequence') : undefined"
      @update:model-value="!$event && select('')"
    >
      <div v-if="panel === 'recover' && !recoveryChoice" class="verification-methods">
        <ElButton
          @click="
            () => {
              recoveryEmail = false
              recoveryChoice = true
            }
          "
          ><ElIcon><Key /></ElIcon>{{ $t('gate.useRecovery')
          }}<ElIcon class="method-arrow"><ArrowRight /></ElIcon
        ></ElButton>
        <ElButton
          v-if="has('recover_totp_by_email') && recoveryAddress"
          @click="selectEmailRecovery"
          ><ElIcon><Message /></ElIcon>{{ text('useMail')
          }}<ElIcon class="method-arrow"><ArrowRight /></ElIcon
        ></ElButton>
      </div>
      <ElForm
        v-else
        label-position="top"
        :id="verifyFormId"
        @submit.prevent="panel === 'test' ? testCode() : awaitingSend ? sendRecovery() : recover()"
      >
        <VerificationMailAddress v-if="awaitingSend" :address="recoveryAddress" />
        <ElFormItem
          v-else
          :label="$t(panel === 'recover' && !recoveryEmail ? 'gate.recoveryCode' : 'gate.code')"
        >
          <VerificationCodeInput
            v-model="code"
            name="verification_code"
            :recovery="panel === 'recover' && !recoveryEmail"
            :label="$t(panel === 'recover' && !recoveryEmail ? 'gate.recoveryCode' : 'gate.code')"
            :failures="failures"
          />
        </ElFormItem>
        <VerificationMailDelivery
          v-if="recoveryEmail && !awaitingSend"
          :address="recoveryAddress"
          :remaining="remaining"
          :busy="busy"
          @resend="requestResend"
        />
        <ElAlert v-if="error" :title="error" type="error" :closable="false" />
      </ElForm>
      <template #footer>
        <ElButton
          v-if="panel === 'recover' && recoveryChoice"
          :disabled="busy"
          @click="select('recover')"
          >{{ $t('verificationDesign.chooseAnother') }}</ElButton
        >
        <ElButton v-else :disabled="busy" @click="select('')">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          v-if="panel === 'test' || recoveryChoice"
          native-type="submit"
          :form="verifyFormId"
          :disabled="awaitingSend && !!remaining"
          type="primary"
          :loading="busy"
          >{{
            awaitingSend
              ? remaining
                ? $t('gate.resend', { seconds: remaining })
                : $t('gate.confirmSend')
              : $t(panel === 'test' ? 'gate.verify' : 'gate.confirmReset')
          }}</ElButton
        >
      </template>
    </VerificationDialog>
  </div>
</template>
<style scoped>
  .email-address {
    font-weight: 500;
  }
  .el-form {
    max-width: 440px;
    margin-top: 16px;
  }
</style>
