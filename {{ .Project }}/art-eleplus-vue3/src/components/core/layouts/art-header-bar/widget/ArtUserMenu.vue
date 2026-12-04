<!-- 用户菜单 -->
<template>
  <ElPopover
    ref="userMenuPopover"
    placement="bottom-end"
    :width="240"
    :hide-after="0"
    :offset="10"
    trigger="click"
    :show-arrow="false"
    popper-class="user-menu-popover"
    popper-style="padding: 0;"
  >
    <template #reference>
      <button
        type="button"
        data-testid="user-avatar"
        class="mr-5 rounded-full max-sm:mr-4"
        :aria-label="userInfo.userName || $t('msg.account')"
        ><ElAvatar :size="34" :src="userInfo.avatar" class="user-text-avatar">{{
          userInfo.userName?.trim().slice(0, 2).toUpperCase()
        }}</ElAvatar></button
      >
    </template>
    <template #default>
      <div class="p-1">
        <div class="flex-c px-2 py-2">
          <ElAvatar :size="48" :src="userInfo.avatar" class="user-text-avatar mr-2 shrink-0">{{
            userInfo.userName?.trim().slice(0, 2).toUpperCase()
          }}</ElAvatar>
          <div class="w-[calc(100%-60px)] h-full">
            <span class="block text-sm font-medium text-g-800 truncate">{{
              userInfo.userName
            }}</span>
            <span class="block mt-0.5 text-xs text-g-500 truncate">{{
              AppConfig.systemInfo.name
            }}</span>
          </div>
        </div>
        <div class="border-t border-g-300/80 py-1">
          <button type="button" class="btn-item w-full" @click="goPage('/profile')">
            <ArtSvgIcon icon="lucide:user" />
            {{ $t('profile.title') }}
          </button>
          <button
            v-if="showPreferences"
            type="button"
            class="btn-item w-full"
            data-testid="open-preferences"
            @click="openPreferences"
          >
            <ArtSvgIcon icon="lucide:settings" />
            {{ $t('gate.preferences') }}
          </button>
        </div>
        <div class="border-t border-g-300/80 pt-1">
          <button
            type="button"
            class="btn-item w-full"
            :aria-keyshortcuts="shortcutEnabled('global_logout') ? 'Alt+Q' : undefined"
            @click="loginOut"
          >
            <ArtSvgIcon icon="lucide:log-out" />
            {{ $t('topBar.user.logout') }}
          </button>
        </div>
      </div>
    </template>
  </ElPopover>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import { useUserStore } from '@/store/modules/user'
  import { shortcutEnabled } from '@/store/art-preferences'
  import AppConfig from '@/config'

  defineOptions({ name: 'ArtUserMenu' })
  defineProps<{ showPreferences: boolean }>()
  const emit = defineEmits<{ preferences: [] }>()

  const router = useRouter()
  const { t } = useI18n()
  const userStore = useUserStore()

  const { getUserInfo: userInfo } = storeToRefs(userStore)
  const userMenuPopover = ref()
  const logoutPending = ref(false)

  /**
   * 页面跳转
   * @param {string} path - 目标路径
   */
  const goPage = (path: string): void => {
    closeUserMenu()
    router.push(path)
  }

  /**
   * 用户登出确认
   */
  async function loginOut() {
    if (logoutPending.value) return
    closeUserMenu()
    logoutPending.value = true
    try {
      await ElMessageBox.confirm(t('common.logOutTips'), t('topBar.user.logout'), {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        closeOnPressEscape: shortcutEnabled('global_escape'),
        customClass: 'login-out-dialog'
      })
      await userStore.logOut()
    } catch {
      // The confirmation was dismissed or the request layer displayed the error.
    } finally {
      logoutPending.value = false
    }
  }

  defineExpose({ loginOut })

  function openPreferences() {
    closeUserMenu()
    emit('preferences')
  }

  /**
   * 关闭用户菜单弹出层
   */
  const closeUserMenu = (): void => {
    userMenuPopover.value?.hide()
  }
</script>

<style scoped>
  @reference '@styles/core/tailwind.css';

  @layer components {
    .btn-item {
      @apply flex items-center gap-2 px-2 py-1.5 text-sm text-left select-none rounded-md cursor-pointer;

      .art-svg-icon {
        @apply text-base;
      }

      &:hover {
        background-color: var(--art-gray-200);
      }
    }
  }
</style>

<style scoped>
  .user-text-avatar {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 500;
  }
</style>
