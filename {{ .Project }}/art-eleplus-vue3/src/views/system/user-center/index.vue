<script setup lang="ts">
  import type { FormInstance, FormRules } from 'element-plus'
  import type { PointCaptchaChallenge } from '@/api/auth-service'

  import { AxiosError } from 'axios'
  import { changePassword, refreshPasswordCaptcha, verifyPasswordCaptcha } from '@/api/auth-service'
  import { fetchGetUserInfo } from '@/api/auth'
  import PasswordStrength from '@/components/business/auth/PasswordStrength.vue'
  import PointCaptcha from '@/components/business/auth/PointCaptcha.vue'
  import { useUserStore } from '@/store/modules/user'
  import { usePermissions } from '@/composables/use-permissions'
  import { $t } from '@/locales'
  import SecurityMethods from './SecurityMethods.vue'
  import ProfileCenter from './ProfileCenter.vue'
  import ProfileSecuritySection from './ProfileSecuritySection.vue'
  import { isValidUserPassword } from '@/utils/auth-validation'

  defineOptions({ name: 'Profile' })

  const store = useUserStore()
  const { hasButton, hasProfileAction } = usePermissions()
  const formRef = ref<FormInstance>()
  const passwordSection = ref<InstanceType<typeof ProfileSecuritySection>>()
  const submitting = ref(false)
  const captcha = ref<PointCaptchaChallenge>()
  const passwordOpen = ref(false)
  const canChangePassword = computed(
    () =>
      hasButton('admin:btn:account:profile:change-password') && hasProfileAction('change_password')
  )
  const form = reactive({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
    points: [] as Array<{ x: number; y: number }>
  })

  const rules = computed<FormRules>(() => ({
    oldPassword: [
      { required: true, message: $t('profile.password.oldPasswordRequired'), trigger: 'blur' }
    ],
    newPassword: [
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
          value === form.newPassword
            ? callback()
            : callback(new Error($t('profile.password.passwordMismatch'))),
        trigger: 'blur'
      }
    ]
  }))

  async function loadProfile() {
    store.setUserInfo(await fetchGetUserInfo())
  }

  function resetPasswordForm() {
    form.oldPassword = ''
    form.newPassword = ''
    form.confirmPassword = ''
    form.points = []
    captcha.value = undefined
    formRef.value?.clearValidate()
  }

  async function cancelPassword() {
    passwordOpen.value = false
    resetPasswordForm()
    await nextTick()
    passwordSection.value?.focusAction()
  }

  async function submitPassword() {
    if (submitting.value || !(await formRef.value?.validate().catch(() => false))) return
    if (captcha.value && form.points.length !== captcha.value.target_count) {
      ElMessage.warning($t('auth.captchaRequired'))
      return
    }
    submitting.value = true
    try {
      await changePassword(
        form.oldPassword,
        form.newPassword,
        captcha.value ? { captchaId: captcha.value.captcha_id, points: form.points } : undefined
      )
      resetPasswordForm()
      ElMessage.success($t('profile.password.success'))
      await store.logOut(false)
    } catch (error) {
      const data =
        error instanceof AxiosError
          ? (error.response?.data as {
              captcha_required?: boolean
              captcha?: PointCaptchaChallenge
              msg?: string
            })
          : undefined
      if (data?.captcha_required && data.captcha) {
        captcha.value = data.captcha
        form.points = []
      } else if (data) {
        captcha.value = undefined
        form.points = []
      }
    } finally {
      submitting.value = false
    }
  }

  onMounted(loadProfile)
</script>

<template>
  <div class="profile-page">
    <ProfileCenter>
      <SecurityMethods :can-change-password="canChangePassword">
        <template #password>
          <ProfileSecuritySection
            v-if="canChangePassword"
            ref="passwordSection"
            v-model:open="passwordOpen"
            icon="lucide:lock-keyhole"
            :title="$t('profile.tabs.changePassword')"
            :action="$t('profile.tabs.changePassword')"
            :busy="submitting"
          >
            <ElAlert
              :title="$t('pc.profile-center.passwordNotice')"
              type="warning"
              show-icon
              :closable="false"
              class="password-notice"
            />
            <ElForm
              ref="formRef"
              class="profile-password-form"
              data-testid="profile-password"
              :model="form"
              :rules="rules"
              label-position="top"
              @submit.prevent="submitPassword"
            >
              <ElFormItem :label="$t('profile.password.oldPassword')" prop="oldPassword">
                <ElInput
                  v-model="form.oldPassword"
                  type="password"
                  show-password
                  autocomplete="current-password"
                  :placeholder="$t('profile.password.oldPasswordPlaceholder')"
                />
              </ElFormItem>
              <ElFormItem :label="$t('profile.password.newPassword')" prop="newPassword">
                <ElInput
                  v-model="form.newPassword"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="$t('profile.password.newPasswordPlaceholder')"
                />
                <PasswordStrength :password="form.newPassword" />
              </ElFormItem>
              <ElFormItem :label="$t('profile.password.confirmPassword')" prop="confirmPassword">
                <ElInput
                  v-model="form.confirmPassword"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="$t('profile.password.confirmPasswordPlaceholder')"
                />
              </ElFormItem>
              <ElFormItem v-if="captcha">
                <PointCaptcha
                  v-model="form.points"
                  :captcha="captcha"
                  :refresh="refreshPasswordCaptcha"
                  :verify="verifyPasswordCaptcha"
                  :disabled="submitting"
                  @update="captcha = $event"
                />
              </ElFormItem>
              <ElButton native-type="submit" type="primary" :loading="submitting">
                {{ $t('profile.password.update') }}
              </ElButton>
              <ElButton text :disabled="submitting" @click="cancelPassword">
                {{ $t('common.cancel') }}
              </ElButton>
            </ElForm>
          </ProfileSecuritySection>
        </template>
      </SecurityMethods>
    </ProfileCenter>
  </div>
</template>
<style scoped>
  .profile-page {
    min-width: 0;
  }

  .password-notice {
    width: max-content;
    max-width: 100%;
    margin-bottom: 20px;
  }
  .profile-password-form :deep(.el-form-item__error) {
    position: static;
    width: 100%;
    margin-top: 4px;
  }
</style>
