<script setup lang="ts">
  import { AxiosError } from 'axios'
  import { login, loginVerification, refreshLoginCaptcha, verifyLoginCaptcha } from '@/api/auth-service'
  import type { PointCaptchaChallenge, SessionResult } from '@/api/auth-service'
  import {
    browserId,
    invalidateOnboarding,
    loadOptions,
    publicOptions,
    sendCode
  } from '@/api/onboarding'
  import { $t } from '@/locales'
  import { useUserStore } from '@/store/modules/user'
  import { localDestination } from '@/utils/onboarding'
  import { consumeRegistrationLogin } from '@/utils/registration-login'
  import { recordLoginAccount } from '@/utils/login-account-history'
  import LoginFactor from '@/components/business/auth/LoginFactor.vue'
  import { useAddressCode } from '@/components/business/auth/use-mail-code'
  import {
    useCodeFeedback,
    waitVerificationSuccessCue
  } from '@/components/business/auth/use-verification-code'
  import EmailCodeField from '@/components/business/auth/EmailCodeField.vue'
  import LoginAccountInput from '@/components/business/auth/LoginAccountInput.vue'
  import { beginRouteLoading, closeRouteLoading } from '@/router/guards/beforeEach'

  const router = useRouter(),
    route = useRoute(),
    store = useUserStore()
  const initial = consumeRegistrationLogin()
  const username = ref(initial?.username ?? ''),
    password = ref(initial?.password ?? '')
  const emailMode = ref(false),
    code = ref(''),
    proof = ref(''),
    points = ref<{ x: number; y: number }[]>([])
  const captcha = ref<PointCaptchaChallenge>(),
    verifying = ref(false),
    busy = ref(false),
    completing = ref(false),
    error = ref('')
  const identifierError = ref('')
  const passwordInvalid = ref(false)
  const passwordFeedback = computed(() =>
    passwordInvalid.value && !error.value ? $t('auth.passwordRequired') : ''
  )
  const identifierLabel = computed(() =>
    $t(
      emailMode.value
        ? 'gate.address'
        : publicOptions.value?.email_enabled
          ? 'gate.identifier'
          : 'auth.username'
    )
  )
  const ticket = ref('')
  const codeVerified = ref(false)
  const mailbox = useAddressCode('login', username, () => emailMode.value)
  const { failures, clearFailure, failCode, captureInvalidCode } = useCodeFeedback(code)
  let cueAbort: AbortController | undefined
  function editAddress() {
    mailbox.editAddress()
    code.value = ''
    clearFailure()
    error.value = ''
  }
  let generation = 0
  onMounted(() => loadOptions().catch(showError))
  function showError(cause: unknown) {
    error.value =
      cause instanceof AxiosError
        ? cause.response?.data?.msg || cause.message
        : cause instanceof Error
          ? cause.message
          : $t('auth.loginFailed')
  }
  function resetChallenge() {
    verifying.value = false
    captcha.value = undefined
    points.value = []
    proof.value = ''
  }
  watch(
    [username, emailMode],
    () => {
      generation++
      cueAbort?.abort()
      password.value = ''
      code.value = ''
      codeVerified.value = false
      ticket.value = ''
      error.value = ''
      identifierError.value = ''
      passwordInvalid.value = false
      resetChallenge()
    },
    { flush: 'sync' }
  )
  watch(password, () => (passwordInvalid.value = false), { flush: 'sync' })
  onBeforeUnmount(() => {
    generation++
    cueAbort?.abort()
    password.value = ''
    ticket.value = ''
  })

  async function finish(result: SessionResult) {
    completing.value = true
    beginRouteLoading()
    try {
      invalidateOnboarding()
      store.acceptSession(result, true)
      recordLoginAccount(username.value)
      password.value = ''
      ticket.value = ''
      await router.replace(localDestination(route.query.redirect))
    } catch (cause) {
      closeRouteLoading()
      throw cause
    } finally {
      completing.value = false
    }
  }
  async function guarded(action: () => Promise<void>) {
    if (busy.value) return
    const current = generation
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (cause) {
      if (current !== generation) return
      if (emailMode.value && mailbox.codeStage.value && captureInvalidCode(cause)) return
      const headers = cause instanceof AxiosError && cause.response?.headers
      if (
        cause instanceof AxiosError &&
        cause.response?.status === 403 &&
        cause.response.data?.error_code === 'AUTH_LOGIN_MFA_REQUIRED' &&
        headers &&
        headers['x-mfa-ticket']
      ) {
        ticket.value = String(headers['x-mfa-ticket'])
      } else {
        if (!emailMode.value && cause instanceof AxiosError && cause.config?.url === '/pub/login') {
          password.value = ''
          passwordInvalid.value = true
        }
        showError(cause)
      }
    } finally {
      busy.value = false
    }
  }
  function beginVerification() {
    if (busy.value || verifying.value || (emailMode.value && mailbox.remaining.value > 0)) return
    error.value = ''
    identifierError.value = ''
    if (!username.value.trim()) {
      identifierError.value = $t(emailMode.value ? 'gate.emailInvalid' : 'auth.usernameRequired')
    } else if (emailMode.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username.value.trim())) {
      identifierError.value = $t('gate.emailInvalid')
    }
    passwordInvalid.value = !emailMode.value && !password.value.trim()
    if (identifierError.value || passwordInvalid.value) return
    const current = generation
    return guarded(async () => {
      const status = await loginVerification(username.value.trim())
      if (current !== generation) return
      captcha.value = status.captcha
      verifying.value = true
    })
  }
  async function verified() {
    if (busy.value || !verifying.value) return
    if (captcha.value ? points.value.length !== captcha.value.target_count : !proof.value) return
    const current = generation
    const verification = {
      slider_proof: captcha.value ? undefined : proof.value,
      captcha_id: captcha.value?.captcha_id,
      captcha_points: captcha.value ? points.value : undefined
    }
    await guarded(async () => {
      if (emailMode.value) {
        const data = await sendCode('login', username.value.trim(), verification)
        if (generation === current) mailbox.accept(data)
      } else {
        const result = await login({
          username: username.value,
          password: password.value,
          ...verification
        })
        if (generation === current) await finish(result)
      }
    })
    if (current === generation) resetChallenge()
  }
  watch([proof, points], verified)
  watch(code, (value) => {
    codeVerified.value = false
    if (
      emailMode.value &&
      !ticket.value &&
      !busy.value &&
      /^\d{6}$/.test(value) &&
      mailbox.ticket.value?.verification_id
    )
      void submit()
  })
  function submit() {
    if (busy.value || verifying.value) return
    if (!emailMode.value || !mailbox.codeStage.value) return beginVerification()
    const verification_id = mailbox.ticket.value?.verification_id
    if (!verification_id || !/^\d{6}$/.test(code.value)) {
      failCode()
      return
    }
    const current = generation
    return guarded(async () => {
      const result = await login({
        username: username.value,
        method: 'email_code',
        browser_uuid: browserId(),
        verification_id,
        verification_code: code.value
      })
      if (current !== generation) return
      codeVerified.value = true
      cueAbort = new AbortController()
      await waitVerificationSuccessCue(cueAbort.signal)
      if (current === generation && !cueAbort.signal.aborted) await finish(result)
    })
  }

  function cancelFactor() {
    ticket.value = ''
    password.value = ''
    editAddress()
  }
</script>
<template>
  <div class="auth-page flex w-full h-screen">
    <LoginLeftView />
    <div class="relative flex-1">
      <AuthTopBar />
      <div class="auth-right-wrap login-wrap">
        <div class="form login-form">
          <LoginFactor
            v-if="ticket"
            :key="ticket"
            :ticket="ticket"
            :username="username"
            :password="password"
            :completing="completing"
            @success="finish"
            @cancel="cancelFactor"
          />
          <template v-else>
            <h1 class="login-heading"
              >{{ $t('auth.loginTitle') }} <span aria-hidden="true">👋🏻</span></h1
            >
            <ElForm
              class="login-credentials"
              label-position="top"
              novalidate
              @submit.prevent="submit"
            >
              <ElFormItem
                v-if="!emailMode || !mailbox.codeStage.value"
                for="login-identifier"
                :label="identifierLabel"
                :error="identifierError"
              >
                <LoginAccountInput
                  id="login-identifier"
                  v-model="username"
                  :email="emailMode"
                  :allow-email="publicOptions?.email_enabled"
                  :disabled="busy"
                  :invalid="Boolean(identifierError)"
                  @select="password = ''"
                />
                <template #error="{ error: message }">
                  <span id="login-identifier-error" class="el-form-item__error" role="alert">{{
                    message
                  }}</span>
                </template>
              </ElFormItem>
              <EmailCodeField
                v-if="emailMode && mailbox.codeStage.value"
                v-model="code"
                :address="username"
                :busy="busy"
                :verifying="verifying"
                :verified="codeVerified"
                :valid="mailbox.valid.value"
                :remaining="mailbox.remaining.value"
                :failures="failures"
                @edit="editAddress"
                @send="beginVerification"
              />
              <ElFormItem
                v-if="!emailMode"
                for="login-password"
                :label="$t('auth.password')"
                :error="passwordFeedback"
                :class="{ 'is-error': passwordInvalid }"
              >
                <ElInput
                  id="login-password"
                  v-model="password"
                  :aria-label="$t('auth.password')"
                  :aria-invalid="passwordInvalid || undefined"
                  :aria-describedby="passwordFeedback ? 'login-password-error' : undefined"
                  :placeholder="$t('auth.password')"
                  :disabled="busy"
                  name="password"
                  type="password"
                  autocomplete="current-password"
                  show-password
                  size="large"
                />
                <template #error="{ error: message }">
                  <span id="login-password-error" class="el-form-item__error" role="alert">{{
                    message
                  }}</span>
                </template>
              </ElFormItem>
              <div v-if="verifying" class="login-human">
                <PointCaptcha
                  v-if="captcha"
                  v-model="points"
                  :captcha="captcha"
                  :refresh="refreshLoginCaptcha"
                  :verify="(id, selected) => verifyLoginCaptcha(username.trim(), id, selected)"
                  :disabled="busy"
                  auto-open
                  @update="captcha = $event"
                />
                <ServerSliderCaptcha
                  v-else
                  v-model="proof"
                  :key="`${emailMode}:${username}`"
                  :purpose="emailMode ? 'email_login' : 'login'"
                  :username="username.trim()"
                />
              </div>
              <ElButton
                v-else
                class="login-primary w-full"
                native-type="submit"
                size="large"
                type="primary"
                :loading="busy"
                :disabled="
                  emailMode &&
                  (mailbox.codeStage.value ? !mailbox.valid.value : mailbox.remaining.value > 0)
                "
                >{{
                  !emailMode
                    ? $t('auth.login')
                    : mailbox.codeStage.value
                      ? $t('gate.continue')
                      : mailbox.remaining.value
                        ? $t('gate.resend', { seconds: mailbox.remaining.value })
                        : $t('gate.send')
                }}</ElButton
              >
              <p v-if="error" class="login-error" role="alert">{{ error }}</p>
              <ElButton
                v-if="publicOptions?.email_enabled"
                class="login-mode-switch w-full"
                link
                :disabled="busy"
                @click="emailMode = !emailMode"
                >{{ $t(emailMode ? 'gate.passwordMode' : 'gate.emailMode') }}</ElButton
              >
            </ElForm>
            <div
              v-if="publicOptions?.registration_enabled && !mailbox.codeStage.value"
              class="login-register"
            >
              <span>{{ $t('auth.noAccount') }}</span>
              <RouterLink :to="{ path: '/auth/register', query: route.query }">{{
                $t('auth.createAccount')
              }}</RouterLink>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped src="./style.css" />
