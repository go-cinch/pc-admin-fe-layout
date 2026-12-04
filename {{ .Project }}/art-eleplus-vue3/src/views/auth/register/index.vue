<script setup lang="ts">
  import type { FormInstance, FormRules } from 'element-plus'
  import { isAxiosError } from 'axios'
  import { register, usernameAvailable } from '@/api/auth-service'
  import PasswordStrength from '@/components/business/auth/PasswordStrength.vue'
  import { $t } from '@/locales'
  import { isValidUsername, isValidUserPassword } from '@/utils/auth-validation'
  import { clearRegistrationLogin, stageRegistrationLogin } from '@/utils/registration-login'

  defineOptions({ name: 'Register' })
  const router = useRouter()
  const route = useRoute()
  const formRef = ref<FormInstance>()
  const loading = ref(false)
  const availabilityError = ref(false)
  const pending = ref<{ username: string; password: string }>()
  const form = reactive({ username: '', password: '', confirmPassword: '' })
  const availabilityChecks = new Map<string, ReturnType<typeof usernameAvailable>>()
  let generation = 0

  watch(
    () => [form.username, form.password, form.confirmPassword],
    () => {
      generation++
      pending.value = undefined
    },
    { flush: 'sync' }
  )
  watch(
    () => form.username,
    () => (availabilityError.value = false)
  )
  onBeforeUnmount(() => {
    generation++
    pending.value = undefined
  })

  const rules = computed<FormRules>(() => ({
    username: [
      { required: true, message: $t('auth.usernameRequired'), trigger: 'blur' },
      {
        validator: (_rule, value, callback) =>
          isValidUsername(value) ? callback() : callback(new Error($t('auth.usernameLength'))),
        trigger: 'blur'
      }
    ],
    password: [
      { required: true, message: $t('auth.passwordRequired'), trigger: 'blur' },
      {
        validator: (_rule, value, callback) =>
          isValidUserPassword(value) ? callback() : callback(new Error($t('auth.passwordLength'))),
        trigger: 'blur'
      }
    ],
    confirmPassword: [
      { required: true, message: $t('auth.passwordRequired'), trigger: 'blur' },
      {
        validator: (_rule, value, callback) =>
          value === form.password ? callback() : callback(new Error($t('auth.passwordMismatch'))),
        trigger: 'blur'
      }
    ]
  }))

  async function checkAvailable(username: string) {
    let check = availabilityChecks.get(username)
    if (!check) {
      check = usernameAvailable(username).catch((error) => {
        availabilityChecks.delete(username)
        throw error
      })
      availabilityChecks.set(username, check)
    }
    const { available } = await check
    if (username === form.username.trim()) availabilityError.value = !available
    return available
  }

  function checkUsername() {
    const username = form.username.trim()
    if (isValidUsername(username)) void checkAvailable(username).catch(() => {})
  }

  function registrationFailure(error: unknown) {
    const failure = isAxiosError<{ error_code?: string; msg?: string }>(error)
      ? error.response?.data
      : undefined
    if (failure?.error_code === 'AUTH_USERNAME_EXISTS') {
      availabilityError.value = true
      return
    }
    ElMessage.error(
      failure?.msg || (error instanceof Error ? error.message : '') || $t('auth.registerFailed')
    )
  }

  async function submit() {
    if (loading.value || pending.value) return
    loading.value = true
    const current = generation
    try {
      if (!(await formRef.value?.validate().catch(() => false))) return
      if (current !== generation) return
      const username = form.username.trim()
      const password = form.password.trim()
      if (!(await checkAvailable(username)) || current !== generation) return
      pending.value = { username, password }
    } catch (error) {
      if (current === generation) registrationFailure(error)
    } finally {
      loading.value = false
    }
  }

  async function completeRegistration(proof: string) {
    if (!proof || !pending.value || loading.value) return
    const current = generation
    const { username, password } = pending.value
    loading.value = true
    try {
      await register(username, password, proof)
      if (current !== generation) return
      stageRegistrationLogin({ username, password })
      form.password = ''
      form.confirmPassword = ''
      ElMessage.success($t('auth.registerSuccess'))
      await router.replace({ path: '/auth/login', query: route.query })
    } catch (error) {
      availabilityChecks.delete(username)
      if (current !== generation) return
      clearRegistrationLogin()
      registrationFailure(error)
    } finally {
      if (current === generation) pending.value = undefined
      loading.value = false
    }
  }
</script>

<template>
  <div class="auth-page flex w-full h-screen">
    <LoginLeftView />
    <div class="relative flex-1">
      <AuthTopBar />
      <div class="auth-right-wrap login-wrap">
        <div class="form login-form register-form">
          <header class="register-heading">
            <h1>{{ $t('auth.registerTitle') }} <span aria-hidden="true">🚀</span></h1>
            <p>{{ $t('auth.registerSubtitle') }}</p>
          </header>
          <ElForm ref="formRef" :model="form" :rules="rules" novalidate @submit.prevent="submit">
            <ElFormItem
              prop="username"
              :error="availabilityError ? $t('auth.usernameUnavailable') : ''"
            >
              <ElInput
                v-model="form.username"
                name="username"
                autocomplete="username"
                :aria-label="$t('auth.username')"
                :placeholder="$t('auth.username')"
                :disabled="loading"
                size="large"
                @blur="checkUsername"
              />
            </ElFormItem>
            <ElFormItem prop="password">
              <ElInput
                v-model="form.password"
                name="password"
                autocomplete="new-password"
                :aria-label="$t('auth.password')"
                :placeholder="$t('auth.password')"
                :disabled="loading"
                type="password"
                show-password
                size="large"
              />
              <PasswordStrength :password="form.password" />
            </ElFormItem>
            <ElFormItem prop="confirmPassword">
              <ElInput
                v-model="form.confirmPassword"
                name="confirmPassword"
                autocomplete="new-password"
                :aria-label="$t('auth.confirmPassword')"
                :placeholder="$t('auth.confirmPassword')"
                :disabled="loading"
                type="password"
                show-password
                size="large"
              />
            </ElFormItem>
            <ServerSliderCaptcha
              v-if="pending"
              purpose="register"
              :username="pending.username"
              @update:model-value="completeRegistration"
            />
            <ElButton
              v-else
              class="login-primary w-full"
              size="large"
              type="primary"
              :loading="loading"
              aria-label="register"
              native-type="submit"
              >{{ $t('auth.register') }}</ElButton
            >
          </ElForm>
          <p class="login-register">
            {{ $t('auth.alreadyHaveAccount') }}
            <RouterLink :to="{ path: '/auth/login', query: route.query }">{{
              $t('auth.backToLogin')
            }}</RouterLink>
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="../login/style.css" />
<style scoped>
  .register-heading {
    margin-bottom: 28px;
  }

  .register-heading h1 {
    margin-bottom: 12px;
    font-size: clamp(30px, 4vw, 36px);
    line-height: 1;
    font-weight: 700;
    letter-spacing: -0.5px;
  }

  .register-heading p {
    color: var(--el-text-color-secondary);
    font-size: 14px;
  }
</style>
