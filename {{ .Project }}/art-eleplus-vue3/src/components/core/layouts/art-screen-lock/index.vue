<!-- 锁屏 -->
<template>
  <div class="layout-lock-screen">
    <!-- 开发者工具警告覆盖层 -->
    <div
      v-if="showDevToolsWarning"
      class="fixed top-0 left-0 z-[999999] flex-cc w-full h-full text-white bg-gradient-to-br from-[#1e1e1e] to-black animate-fade-in"
    >
      <div class="p-5 text-center select-none">
        <div class="mb-7.5 text-5xl">🔒</div>
        <h1 class="m-0 mb-5 text-3xl font-semibold text-danger">系统已锁定</h1>
        <p class="max-w-125 m-0 text-lg leading-relaxed text-white">
          检测到开发者工具已打开<br />
          为了系统安全，请关闭开发者工具后继续使用
        </p>
        <div class="mt-7.5 text-sm text-gray-400">Security Lock Activated</div>
      </div>
    </div>

    <!-- 锁屏弹窗 -->
    <div v-if="!isLock">
      <ElDialog
        v-model="visible"
        :title="$t('lockScreen.lock.title')"
        :close-on-press-escape="shortcutEnabled('global_escape')"
        width="min(500px, 92vw)"
        @open="handleDialogOpen"
        @closed="formData.password = ''"
      >
        <div class="flex-c flex-col">
          <img class="w-16 h-16 rounded-full" src="@imgs/user/avatar.webp" alt="用户头像" />
          <div class="mt-7.5 mb-3.5 text-base font-medium">{{ userInfo.userName }}</div>
          <ElForm
            ref="formRef"
            :model="formData"
            :rules="rules"
            class="w-[90%]"
            @submit.prevent="handleLock"
          >
            <ElFormItem prop="password">
              <ElInput
                v-model="formData.password"
                type="password"
                :placeholder="$t('lockScreen.lock.inputPlaceholder')"
                :show-password="true"
                autocomplete="new-password"
                ref="lockInputRef"
                class="w-full"
              />
            </ElFormItem>
            <ElButton type="primary" native-type="submit" class="w-full mt-0.5" v-ripple>
              {{ $t('lockScreen.lock.btnText') }}
            </ElButton>
          </ElForm>
        </div>
      </ElDialog>
    </div>

    <!-- 解锁界面 -->
    <div v-else class="unlock-content" :aria-label="$t('lockScreen.lock.title')">
      <template v-if="!showUnlockForm">
        <button type="button" class="unlock-trigger" @click="toggleUnlockForm">
          <ArtSvgIcon icon="lucide:lock-keyhole" />
          {{ $t('lockScreen.unlock.open') }}
        </button>
        <div class="lock-clock" aria-hidden="true">
          <div>{{ clock.hour }}</div>
          <div>{{ clock.minute }}</div>
        </div>
      </template>
      <div v-else class="flex-c flex-col unlock-form">
        <img class="w-16 h-16 mt-5 rounded-full" src="@imgs/user/avatar.webp" alt="用户头像" />
        <div class="mt-3 mb-3.5 text-base font-medium">
          {{ userInfo.userName }}
        </div>
        <ElForm
          ref="unlockFormRef"
          :model="unlockForm"
          :rules="rules"
          class="w-full !px-2.5"
          @submit.prevent="handleUnlock"
        >
          <ElFormItem prop="password" :error="unlockError">
            <ElInput
              v-model="unlockForm.password"
              name="password"
              type="password"
              :placeholder="$t('lockScreen.unlock.inputPlaceholder')"
              :aria-label="$t('auth.password')"
              :aria-invalid="!!unlockError"
              :show-password="true"
              autocomplete="new-password"
              ref="unlockInputRef"
              class="mt-5"
              @input="unlockError = ''"
            />
          </ElFormItem>

          <ElButton type="primary" native-type="submit" class="w-full mt-2" v-ripple>
            {{ $t('lockScreen.unlock.btnText') }}
          </ElButton>
          <div class="w-full text-center">
            <ElButton
              text
              class="mt-2.5 !text-g-600 hover:!text-theme hover:!bg-transparent"
              @click="toLogin"
            >
              {{ $t('lockScreen.unlock.backBtnText') }}
            </ElButton>
          </div>
          <div class="w-full text-center">
            <ElButton text @click="toggleUnlockForm">{{ $t('lockScreen.unlock.back') }}</ElButton>
          </div>
        </ElForm>
      </div>
      <div class="lock-date">
        <div v-if="showUnlockForm">{{ clock.hour }}:{{ clock.minute }}</div>
        {{ lockDate }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useNow } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import CryptoJS from 'crypto-js'
  import { localeTag } from '@/locales/choices'
  import { useUserStore } from '@/store/modules/user'
  import { shortcutEnabled } from '@/store/art-preferences'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { mittBus } from '@/utils/sys'

  // 国际化
  const { t, locale } = useI18n()

  // 环境变量
  const ENCRYPT_KEY = import.meta.env.VITE_LOCK_ENCRYPT_KEY

  // Store
  const userStore = useUserStore()
  const { info: userInfo, lockPassword, isLock } = storeToRefs(userStore)

  // 响应式数据
  const visible = ref<boolean>(false)
  const lockInputRef = ref<any>(null)
  const unlockInputRef = ref<any>(null)
  const showDevToolsWarning = ref<boolean>(false)
  const showUnlockForm = ref(false)
  const unlockError = ref('')
  const {
    now,
    pause: pauseClock,
    resume: resumeClock
  } = useNow({ interval: 1000, controls: true, immediate: false })
  const timeZone = useAdminTimezone()
  const clockFormatter = computed(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: timeZone.value
      })
  )
  const clock = computed(() => {
    const parts = clockFormatter.value.formatToParts(now.value)
    return {
      hour: parts.find(({ type }) => type === 'hour')?.value,
      minute: parts.find(({ type }) => type === 'minute')?.value
    }
  })
  const dateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(localeTag(locale.value), {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'long',
        timeZone: timeZone.value
      })
  )
  const lockDate = computed(() => dateFormatter.value.format(now.value))

  // 表单相关
  const formRef = ref<FormInstance>()
  const unlockFormRef = ref<FormInstance>()

  const formData = reactive({
    password: ''
  })

  const unlockForm = reactive({
    password: ''
  })

  // 表单验证规则
  const rules = computed<FormRules>(() => ({
    password: [
      {
        required: true,
        message: t('lockScreen.lock.inputPlaceholder'),
        trigger: 'blur'
      }
    ]
  }))

  // 检测是否为移动设备
  const isMobile = () => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    )
  }

  // 添加禁用控制台的函数
  const disableDevTools = () => {
    // 禁用右键菜单
    const handleContextMenu = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        e.stopPropagation()
        return false
      }
    }
    document.addEventListener('contextmenu', handleContextMenu, true)

    // 禁用开发者工具相关快捷键
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isLock.value) return

      // 禁用 F12
      if (e.key === 'F12') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+Shift+I/J/C/K (开发者工具)
      if (e.ctrlKey && e.shiftKey) {
        const key = e.key.toLowerCase()
        if (['i', 'j', 'c', 'k'].includes(key)) {
          e.preventDefault()
          e.stopPropagation()
          return false
        }
      }

      // 禁用 Ctrl+U (查看源代码)
      if (e.ctrlKey && e.key.toLowerCase() === 'u') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+S (保存页面)
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+A (全选)
      if (e.ctrlKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+P (打印)
      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+F (查找)
      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Alt+Tab (切换窗口)
      if (e.altKey && e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+Tab (切换标签页)
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+W (关闭标签页)
      if (e.ctrlKey && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+R 和 F5 (刷新页面)
      if ((e.ctrlKey && e.key.toLowerCase() === 'r') || e.key === 'F5') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }

      // 禁用 Ctrl+Shift+R (强制刷新)
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        e.stopPropagation()
        return false
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)

    // 禁用选择文本
    const handleSelectStart = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        return false
      }
    }
    document.addEventListener('selectstart', handleSelectStart, true)

    // 禁用拖拽
    const handleDragStart = (e: Event) => {
      if (isLock.value) {
        e.preventDefault()
        return false
      }
    }
    document.addEventListener('dragstart', handleDragStart, true)

    // 监听开发者工具打开状态（仅在桌面端启用）
    let devtools = { open: false }
    const threshold = 160
    let devToolsInterval: ReturnType<typeof setInterval> | null = null

    const checkDevTools = () => {
      if (!isLock.value || isMobile()) return

      const isDevToolsOpen =
        window.outerHeight - window.innerHeight > threshold ||
        window.outerWidth - window.innerWidth > threshold

      if (isDevToolsOpen && !devtools.open) {
        devtools.open = true
        showDevToolsWarning.value = true
      } else if (!isDevToolsOpen && devtools.open) {
        devtools.open = false
        showDevToolsWarning.value = false
      }
    }

    // 仅在桌面端启用开发者工具检测
    if (!isMobile()) {
      devToolsInterval = setInterval(checkDevTools, 500)
    }

    // 返回清理函数
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true)
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('selectstart', handleSelectStart, true)
      document.removeEventListener('dragstart', handleDragStart, true)
      if (devToolsInterval) {
        clearInterval(devToolsInterval)
      }
    }
  }

  // 工具函数
  const verifyPassword = (inputPassword: string, storedPassword: string): boolean => {
    try {
      const decryptedPassword = CryptoJS.AES.decrypt(storedPassword, ENCRYPT_KEY).toString(
        CryptoJS.enc.Utf8
      )
      return inputPassword === decryptedPassword
    } catch (error) {
      console.error('密码解密失败:', error)
      return false
    }
  }

  // 事件处理函数
  const handleKeydown = (event: KeyboardEvent) => {
    if (!isLock.value && event.altKey && event.key.toLowerCase() === '¬') {
      event.preventDefault()
      visible.value = true
    }
  }

  const handleDialogOpen = () => {
    setTimeout(() => {
      lockInputRef.value?.input?.focus()
    }, 100)
  }

  const handleLock = async () => {
    if (!formRef.value) return

    await formRef.value.validate((valid, fields) => {
      if (valid) {
        const encryptedPassword = CryptoJS.AES.encrypt(formData.password, ENCRYPT_KEY).toString()
        userStore.setLockPassword(encryptedPassword)
        userStore.setLockStatus(true)
        visible.value = false
        formData.password = ''
      } else {
        console.error('表单验证失败:', fields)
      }
    })
  }

  const handleUnlock = async () => {
    if (!unlockFormRef.value) return

    await unlockFormRef.value.validate((valid, fields) => {
      if (valid) {
        const isValid = verifyPassword(unlockForm.password, lockPassword.value)

        if (isValid) {
          try {
            userStore.setLockStatus(false)
            userStore.setLockPassword('')
            unlockForm.password = ''
            visible.value = false
            showDevToolsWarning.value = false
          } catch (error) {
            console.error('更新store失败:', error)
          }
        } else {
          // 触发抖动动画
          const inputElement = unlockInputRef.value?.$el
          if (inputElement) {
            inputElement.classList.add('shake-animation')
            setTimeout(() => {
              inputElement.classList.remove('shake-animation')
            }, 300)
          }
          unlockForm.password = ''
          unlockError.value = t('lockScreen.pwdError')
        }
      } else {
        console.error('表单验证失败:', fields)
      }
    })
  }

  const toLogin = () => {
    userStore.logOut()
  }

  const openLockScreen = () => {
    if (!isLock.value) visible.value = true
  }

  async function toggleUnlockForm() {
    showUnlockForm.value = !showUnlockForm.value
    unlockForm.password = ''
    unlockError.value = ''
    if (showUnlockForm.value) {
      await nextTick()
      unlockInputRef.value?.input?.focus()
    }
  }

  // 存储清理函数
  let cleanupDevTools: (() => void) | null = null

  const stopDevToolsProtection = () => {
    if (cleanupDevTools) {
      cleanupDevTools()
      cleanupDevTools = null
    }
  }

  // 监听锁屏状态变化
  watch(
    isLock,
    (newValue) => {
      showUnlockForm.value = false
      unlockError.value = ''
      if (newValue) {
        document.body.style.overflow = 'hidden'
        resumeClock()
        if (!cleanupDevTools) {
          cleanupDevTools = disableDevTools()
        }
      } else {
        document.body.style.overflow = 'auto'
        showDevToolsWarning.value = false
        pauseClock()
        stopDevToolsProtection()
      }
    },
    { immediate: true }
  )

  // 生命周期钩子
  onMounted(() => {
    mittBus.on('openLockScreen', openLockScreen)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    mittBus.off('openLockScreen', openLockScreen)
    document.removeEventListener('keydown', handleKeydown)
    document.body.style.overflow = 'auto'
    pauseClock()
    // 清理禁用开发者工具的事件监听器
    stopDevToolsProtection()
  })
</script>

<style lang="scss" scoped>
  .layout-lock-screen :deep(.el-dialog) {
    border-radius: 10px;
  }

  .unlock-content {
    position: fixed;
    inset: 0;
    z-index: 2500;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background-color: #fff;
    background-image: url('@imgs/lock/bg_light.webp');
    background-size: cover;
    transition: transform 0.3s ease-in-out;
  }

  .unlock-trigger {
    position: absolute;
    top: 24px;
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 8px 16px;
    border-radius: 8px;
    color: var(--el-text-color-primary);
    font-size: 20px;
    font-weight: 600;
    cursor: pointer;
  }

  .unlock-trigger:hover {
    background: var(--el-fill-color-light);
  }

  .lock-clock {
    display: flex;
    gap: clamp(12px, 3vw, 32px);
    font-size: clamp(36px, 6vw, 72px);
    font-variant-numeric: tabular-nums;
  }

  .lock-clock > div {
    display: grid;
    place-items: center;
    width: min(30vw, 200px);
    aspect-ratio: 1;
    border-radius: 12px;
    background: var(--el-fill-color);
  }

  .lock-date {
    position: absolute;
    bottom: 20px;
    text-align: center;
    font-size: clamp(16px, 3vw, 28px);
  }

  .unlock-form {
    width: min(90vw, 300px);
    padding-bottom: 40px;
  }

  .dark {
    .unlock-content {
      background-image: url('@imgs/lock/bg_dark.webp');
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
      transform: scale(0.9);
    }

    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .animate-fade-in {
    animation: fade-in 0.3s ease-in-out;
  }

  @keyframes shake {
    0%,
    100% {
      transform: translateX(0);
    }

    10%,
    30%,
    50%,
    70%,
    90% {
      transform: translateX(-10px);
    }

    20%,
    40%,
    60%,
    80% {
      transform: translateX(10px);
    }
  }

  .shake-animation {
    animation: shake 0.5s ease-in-out;
  }
</style>
