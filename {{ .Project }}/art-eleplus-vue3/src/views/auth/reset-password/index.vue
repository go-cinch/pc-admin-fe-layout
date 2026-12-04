<script setup lang="ts">
  import type { FormInstance, FormRules } from 'element-plus'
  import { invalidateOnboarding, requirements, skipStep } from '@/api/onboarding'
  import { localDestination } from '@/utils/onboarding'
  import { resetPassword } from '@/api/auth-service'
  import { $t } from '@/locales'
  import { useUserStore } from '@/store/modules/user'
  import { isValidUserPassword } from '@/utils/auth-validation'

  defineOptions({ name: 'ResetPassword' })
  const formRef = ref<FormInstance>()
  const store = useUserStore()
  const router = useRouter()
  const description = computed(() => {
    const state = requirements.value
    if (state?.password_reset_reason === 'admin_reset')
      return state.password_reset_skip_allowed ? 'adminOptional' : 'adminRequired'
    return state?.password_reset_skip_allowed ? 'optionalDescription' : 'description'
  })
  const route = useRoute()
  const loading = ref(false)
  async function advance() {
    invalidateOnboarding()
    await router.replace(localDestination(route.query.redirect))
  }
  async function skip() {
    if (!requirements.value?.password_reset_skip_allowed || loading.value) return
    loading.value = true
    try {
      await skipStep('password')
      await advance()
    } finally {
      loading.value = false
    }
  }
  const form = reactive({ password: '', confirmPassword: '' })
  const rules = computed<FormRules>(() => ({
    password: [
      { required: true, message: $t('auth.passwordRequired'), trigger: 'blur' },
      {
        validator: (_rule, value, callback) =>
          isValidUserPassword(value) ? callback() : callback(new Error($t('auth.passwordLength'))),
        trigger: 'blur'
      }
    ],
    confirmPassword: [
      {
        validator: (_rule, value, callback) =>
          value === form.password ? callback() : callback(new Error($t('auth.passwordMismatch'))),
        trigger: 'blur'
      }
    ]
  }))
  async function submit() {
    if (loading.value || !(await formRef.value?.validate().catch(() => false))) return
    loading.value = true
    try {
      store.acceptSession(await resetPassword(form.password))
      ElMessage.success($t('auth.resetSuccess'))
      await advance()
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : $t('auth.resetFailed'))
    } finally {
      loading.value = false
    }
  }
</script>

<template>
  <div class="auth-page flex w-full h-screen">
    <LoginLeftView />
    <div class="relative flex-1"
      ><AuthTopBar /><div class="auth-right-wrap"
        ><div class="form password-reset">
          <h1 class="password-reset-heading">{{ $t('auth.resetTitle') }}</h1>
          <p class="sub-title">{{ $t('passwordGate.' + description) }}</p>
          <ElForm
            ref="formRef"
            :model="form"
            :rules="rules"
            label-position="top"
            @submit.prevent="submit"
          >
            <ElFormItem :label="$t('auth.newPassword')" prop="password"
              ><ElInput
                v-model="form.password"
                type="password"
                autocomplete="new-password"
                show-password
                size="large"
            /></ElFormItem>
            <ElFormItem :label="$t('auth.confirmPassword')" prop="confirmPassword"
              ><ElInput
                v-model="form.confirmPassword"
                type="password"
                autocomplete="new-password"
                show-password
                size="large"
            /></ElFormItem>
            <ElButton
              class="w-full"
              type="primary"
              size="large"
              :loading="loading"
              native-type="submit"
              >{{ $t('gate.resetContinue') }}</ElButton
            >
            <ElButton
              v-if="requirements?.password_reset_skip_allowed"
              class="password-reset-skip w-full"
              link
              :disabled="loading"
              @click="skip"
              >{{ $t('gate.skip') }}</ElButton
            >
          </ElForm>
          <div class="password-reset-sign-out">
            <ElButton text :disabled="loading" @click="store.logOut()">{{
              $t('gate.logout')
            }}</ElButton>
          </div>
        </div></div
      ></div
    >
  </div>
</template>

<style scoped src="../login/style.css" />

<style scoped>
  .password-reset-heading {
    margin: 0 0 12px;
    font-size: 24px;
    font-weight: 700;
  }
  .password-reset .sub-title {
    margin: 0 0 22px;
  }
  .password-reset-skip {
    margin-top: 12px;
  }
  .password-reset-sign-out {
    display: flex;
    justify-content: center;
    margin-top: 18px;
  }
  .password-reset-sign-out .el-button {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
