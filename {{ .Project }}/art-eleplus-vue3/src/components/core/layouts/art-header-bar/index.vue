<!-- 顶部栏 -->
<template>
  <div
    class="w-full bg-[var(--default-bg-color)]"
    :class="[
      tabStyle === 'tab-card' || tabStyle === 'tab-google' ? 'mb-5 max-sm:mb-3 !bg-box' : ''
    ]"
  >
    <div
      v-if="!maximized"
      class="relative box-border flex-b h-15 leading-15 select-none"
      :class="[
        tabStyle === 'tab-card' || tabStyle === 'tab-google'
          ? 'border-b border-[var(--art-card-border)]'
          : ''
      ]"
    >
      <div class="flex-c flex-1 min-w-0 leading-15" style="display: flex">
        <!-- 系统信息  -->
        <div class="flex-c c-p" @click="toHome" v-if="isTopMenu">
          <ArtLogo class="pl-4.5" />
          <p v-if="width >= 1400" class="my-0 mx-2 ml-2 text-lg">{{ AppConfig.systemInfo.name }}</p>
        </div>

        <ArtLogo
          class="!hidden pl-3.5 overflow-hidden align-[-0.15em] fill-current"
          @click="toHome"
        />

        <!-- 菜单按钮 -->
        <ArtIconButton
          v-if="isLeftMenu && shouldShowMenuButton"
          icon="lucide:panel-left"
          :aria-expanded="menuOpen"
          :aria-label="$t('setting.sidebarControls.toggle')"
          class="ml-3 max-sm:ml-[7px]"
          @click="visibleMenu"
        />

        <!-- 快速入口 -->
        <ArtFastEnter v-if="shouldShowFastEnter && width >= headerBarFastEnterMinWidth">
          <ArtIconButton icon="ri:function-line" class="ml-3" />
        </ArtFastEnter>

        <!-- 面包屑 -->
        <ArtBreadcrumb
          v-if="(shouldShowBreadcrumb && isLeftMenu) || (shouldShowBreadcrumb && isDualMenu)"
        />

        <!-- 顶部菜单 -->
        <ArtHorizontalMenu v-if="isTopMenu" :list="menuList" />

        <!-- 混合菜单-顶部 -->
        <ArtMixedMenu v-if="isTopLeftMenu" :list="menuList" />
      </div>

      <div class="flex-c gap-1">
        <!-- 搜索 -->
        <button
          type="button"
          data-testid="global-search-trigger"
          :aria-label="$t('topBar.search.title')"
          :aria-keyshortcuts="
            shortcutEnabled('global_search') ? (isMac ? 'Meta+K' : 'Control+K') : undefined
          "
          v-if="shouldShowGlobalSearch"
          class="flex-cb w-32 h-8 px-2.5 c-p border border-g-400 rounded-custom-sm max-md:!hidden"
          @click="openSearchDialog"
        >
          <div class="flex-c">
            <ArtSvgIcon icon="lucide:search" class="text-sm text-g-500" />
            <span class="ml-1 text-xs font-normal text-g-500">{{ $t('topBar.search.title') }}</span>
          </div>
          <div
            v-if="shortcutEnabled('global_search')"
            class="flex-c h-5 px-1.5 text-g-500/80 border border-g-400 rounded"
            aria-hidden="true"
          >
            <span class="text-xs">{{ isMac ? '⌘' : 'Ctrl' }}</span>
            <span class="ml-0.5 text-xs">K</span>
          </div>
        </button>

        <!-- 高级配置 -->
        <div v-if="shouldShowSettings && preferencesPosition === 'header'" class="action-settings">
          <ElPopover :visible="showSettingGuide" placement="bottom-start" :width="190" :offset="0">
            <template #reference>
              <div class="flex-cc">
                <ArtIconButton
                  icon="lucide:settings"
                  data-testid="open-preferences"
                  :aria-label="$t('gate.preferences')"
                  class="setting-btn"
                  @click="openSetting"
                />
              </div>
            </template>
            <template #default>
              <ElButton
                text
                size="small"
                :aria-label="$t('topBar.guide.close')"
                @click="settingStore.showSettingGuide = false"
                ><ArtSvgIcon icon="ri:close-line"
              /></ElButton>
              <p
                >{{ $t('topBar.guide.title')
                }}<span :style="{ color: systemThemeColor }"> {{ $t('topBar.guide.theme') }} </span
                >、 <span :style="{ color: systemThemeColor }"> {{ $t('topBar.guide.menu') }} </span
                >{{ $t('topBar.guide.description') }}
              </p>
            </template>
          </ElPopover>
        </div>

        <!-- 主题切换按钮 -->
        <ArtIconButton
          v-if="shouldShowThemeToggle"
          class="action-theme"
          @click="themeAnimation"
          :icon="isDark ? 'lucide:sun' : 'lucide:moon'"
          :aria-label="$t('auth.colorScheme')"
        />

        <ArtIconButton
          v-if="shouldShowRefreshButton"
          icon="lucide:refresh-cw"
          class="action-refresh refresh-btn max-sm:!hidden"
          :aria-label="$t('mailTemplate.refresh')"
          @click="reload()"
        />

        <!-- 国际化按钮 -->
        <ElDropdown
          @command="changeLanguage"
          popper-class="langDropDownStyle"
          v-if="shouldShowLanguage"
          class="action-language"
        >
          <ArtIconButton
            :aria-label="$t('auth.language')"
            icon="lucide:languages"
            icon-class="lucide-languages"
            class="language-btn text-[19px]"
          />
          <template #dropdown>
            <ElDropdownMenu>
              <div v-for="item in languageOptions" :key="item.value" class="lang-btn-item">
                <ElDropdownItem
                  :command="item.value"
                  :class="{ 'is-selected': locale === item.value }"
                >
                  <span class="menu-txt">{{ item.label }}</span>
                  <ArtSvgIcon icon="ri:check-fill" v-if="locale === item.value" />
                </ElDropdownItem>
              </div>
            </ElDropdownMenu>
          </template>
        </ElDropdown>

        <!-- 时区 -->
        <div class="action-timezone"><TimezonePicker /></div>

        <!-- 全屏按钮 -->
        <ArtIconButton
          v-if="shouldShowFullscreen"
          :icon="isFullscreen ? 'lucide:minimize' : 'lucide:maximize'"
          :class="isFullscreen ? 'exit-full-screen-btn' : 'full-screen-btn'"
          :aria-label="
            $t(isFullscreen ? 'pc.system.table.exitFullscreen' : 'system.table.fullscreen')
          "
          class="action-fullscreen max-md:!hidden"
          @click="toggleFullScreen"
        />

        <!-- 消息 -->
        <ArtIconButton
          v-if="shouldShowNotification"
          icon="lucide:bell"
          ref="noticeAnchor"
          class="action-messages notice-button relative"
          data-testid="notification-trigger"
          :aria-expanded="showNotice"
          :title="$t('msg.inbox')"
          :aria-label="$t('msg.inbox')"
          @click="visibleNotice"
        >
          <span
            v-if="(unreadCount ?? 0) > 0"
            data-testid="message-unread-dot"
            class="absolute top-2 right-2 size-2 rounded-full"
            style="background: var(--el-color-primary)"
          ></span>
        </ArtIconButton>

        <!-- 锁屏 -->
        <ArtIconButton
          class="action-lock"
          icon="lucide:lock-keyhole"
          icon-class="lucide-lock-keyhole"
          :title="$t('topBar.user.lockScreen')"
          :aria-label="$t('topBar.user.lockScreen')"
          :aria-keyshortcuts="shortcutEnabled('global_lock_screen') ? 'Alt+L' : undefined"
          @click="openLockScreen"
        />

        <!-- 用户头像、菜单 -->
        <div class="action-avatar">
          <ArtUserMenu
            ref="userMenu"
            :show-preferences="shouldShowSettings && preferencesPosition === 'user-dropdown'"
            @preferences="openSetting"
          />
        </div>
      </div>
    </div>

    <!-- 标签页 -->
    <ArtWorkTab v-model:maximized="maximized" />

    <!-- 通知 -->
    <ArtNotification v-model:value="showNotice" :anchor="noticeAnchor?.$el" ref="notice" />
  </div>
</template>

<script setup lang="ts">
  import TimezonePicker from '@/components/business/auth/TimezonePicker.vue'
  import { localeTag } from '@/locales/choices'
  import { saveAccountSetting, shortcutEnabled } from '@/store/art-preferences'
  import { visitMessages } from '@/utils/message-attention'
  import { useMsgCount } from '@/composables/useMsgCount'
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { useEventListener, useFullscreen, useWindowSize } from '@vueuse/core'
  import { LanguageEnum, MenuTypeEnum } from '@/enums/appEnum'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useMenuStore } from '@/store/modules/menu'
  import AppConfig from '@/config'
  import { languageOptions } from '@/locales'
  import { mittBus } from '@/utils/sys'
  import { themeAnimation } from '@/utils/ui/animation'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useHeaderBar } from '@/hooks/core/useHeaderBar'
  import ArtUserMenu from './widget/ArtUserMenu.vue'

  defineOptions({ name: 'ArtHeaderBar' })
  defineProps<{ preferencesPosition: string }>()
  const maximized = defineModel<boolean>('maximized', { required: true })

  const isMac = /Mac/i.test(navigator.platform)

  const router = useRouter()
  const { locale, t } = useI18n()
  const { width } = useWindowSize()

  const settingStore = useSettingStore()
  const userStore = useUserStore()
  const menuStore = useMenuStore()
  const userMenu = ref<InstanceType<typeof ArtUserMenu>>()

  // 顶部栏功能配置
  const {
    shouldShowMenuButton,
    shouldShowRefreshButton,
    shouldShowFastEnter,
    shouldShowBreadcrumb,
    shouldShowGlobalSearch,
    shouldShowFullscreen,
    shouldShowNotification,
    shouldShowLanguage,
    shouldShowSettings,
    shouldShowThemeToggle,
    fastEnterMinWidth: headerBarFastEnterMinWidth
  } = useHeaderBar()

  const { menuOpen, systemThemeColor, showSettingGuide, menuType, isDark, tabStyle } =
    storeToRefs(settingStore)

  const { language } = storeToRefs(userStore)
  const { menuList } = storeToRefs(menuStore)

  const unreadCount = useMsgCount()
  const noticeAnchor = ref<{ $el: HTMLElement }>()
  const showNotice = ref(false)
  const notice = ref(null)
  // 菜单类型判断
  const isLeftMenu = computed(() => menuType.value === MenuTypeEnum.LEFT)
  const isDualMenu = computed(() => menuType.value === MenuTypeEnum.DUAL_MENU)
  const isTopMenu = computed(() => menuType.value === MenuTypeEnum.TOP)
  const isTopLeftMenu = computed(() => menuType.value === MenuTypeEnum.TOP_LEFT)

  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

  onMounted(() => {
    initLanguage()
    document.addEventListener('click', bodyCloseNotice)
  })

  onUnmounted(() => {
    document.removeEventListener('click', bodyCloseNotice)
  })

  /**
   * 切换全屏状态
   */
  const toggleFullScreen = (): void => {
    toggleFullscreen()
  }

  /**
   * 切换菜单显示/隐藏状态
   */
  const visibleMenu = (): void => {
    settingStore.setMenuOpen(!menuOpen.value)
  }

  const { homePath } = useCommon()
  const { refresh } = useCommon()

  /**
   * 跳转到首页
   */
  const toHome = (): void => {
    router.push(homePath.value)
  }

  /**
   * 刷新页面
   * @param {number} time - 延迟时间，默认为0毫秒
   */
  const reload = (time: number = 0): void => {
    setTimeout(() => {
      refresh()
    }, time)
  }

  /**
   * 初始化语言设置
   */
  const initLanguage = (): void => {
    locale.value = language.value
  }

  /**
   * 切换系统语言
   * @param {LanguageEnum} lang - 目标语言类型
   */
  const changeLanguage = (lang: string): void => {
    if (locale.value === lang) return
    locale.value = lang
    userStore.setLanguage(lang)
    saveAccountSetting('language', localeTag(lang))
    reload(50)
  }

  /**
   * 打开设置面板
   */
  const openSetting = (): void => {
    mittBus.emit('openSetting')

    // 隐藏设置引导提示
    if (showSettingGuide.value) {
      settingStore.hideSettingGuide()
    }
  }

  const openLockScreen = (): void => {
    mittBus.emit('openLockScreen')
  }

  useEventListener(document, 'keydown', (event) => {
    if (
      maximized.value ||
      userStore.isLock ||
      event.defaultPrevented ||
      event.repeat ||
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    if (event.code === 'KeyL' && shortcutEnabled('global_lock_screen')) {
      event.preventDefault()
      openLockScreen()
    } else if (event.code === 'KeyQ' && shortcutEnabled('global_logout')) {
      event.preventDefault()
      void userMenu.value?.loginOut()
    }
  })

  /**
   * 打开全局搜索对话框
   */
  const openSearchDialog = (): void => {
    mittBus.emit('openSearchDialog')
  }

  /**
   * 点击页面其他区域关闭通知面板
   * @param {Event} e - 点击事件对象
   */
  const bodyCloseNotice = (e: any): void => {
    if (!showNotice.value) return

    const target = e.target as HTMLElement

    // 检查是否点击了通知按钮或通知面板内部
    const isNoticeButton = target.closest('.notice-button')
    const isNoticePanel = target.closest('.art-notification-panel')

    if (!isNoticeButton && !isNoticePanel) {
      showNotice.value = false
    }
  }

  /**
   * 切换通知面板显示状态
   */
  const visibleNotice = (): void => {
    if (!showNotice.value) visitMessages(userStore.info.userId)
    showNotice.value = !showNotice.value
  }

  /**
   * 打开聊天窗口
   */
</script>

<style lang="scss" scoped>
  .action-settings {
    order: 2;
  }
  .action-theme {
    order: 3;
  }
  .action-language {
    order: 4;
  }
  .action-timezone {
    order: 5;
  }
  .action-fullscreen {
    order: 6;
  }
  .action-refresh {
    order: 7;
  }
  .action-messages {
    order: 8;
  }
  .action-lock {
    order: 9;
  }
  .action-avatar {
    order: 10;
  }

  /* Custom animations */
  @keyframes rotate180 {
    0% {
      transform: rotate(0);
    }

    100% {
      transform: rotate(180deg);
    }
  }

  @keyframes shake {
    0% {
      transform: rotate(0);
    }

    25% {
      transform: rotate(-5deg);
    }

    50% {
      transform: rotate(5deg);
    }

    75% {
      transform: rotate(-5deg);
    }

    100% {
      transform: rotate(0);
    }
  }

  @keyframes expand {
    0% {
      transform: scale(1);
    }

    50% {
      transform: scale(1.1);
    }

    100% {
      transform: scale(1);
    }
  }

  @keyframes shrink {
    0% {
      transform: scale(1);
    }

    50% {
      transform: scale(0.9);
    }

    100% {
      transform: scale(1);
    }
  }

  @keyframes moveUp {
    0% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-3px);
    }

    100% {
      transform: translateY(0);
    }
  }

  @keyframes breathing {
    0% {
      opacity: 0.4;
      transform: scale(0.9);
    }

    50% {
      opacity: 1;
      transform: scale(1.1);
    }

    100% {
      opacity: 0.4;
      transform: scale(0.9);
    }
  }

  /* Hover animation classes */
  .refresh-btn:hover :deep(.art-svg-icon) {
    animation: rotate180 0.5s;
  }

  .language-btn:hover :deep(.art-svg-icon) {
    animation: moveUp 0.4s;
  }

  .setting-btn:hover :deep(.art-svg-icon) {
    animation: rotate180 0.5s;
  }

  .full-screen-btn:hover :deep(.art-svg-icon) {
    animation: expand 0.6s forwards;
  }

  .exit-full-screen-btn:hover :deep(.art-svg-icon) {
    animation: shrink 0.6s forwards;
  }

  .notice-button:hover :deep(.art-svg-icon) {
    animation: shake 0.5s ease-in-out;
  }

  .chat-button:hover :deep(.art-svg-icon) {
    animation: shake 0.5s ease-in-out;
  }

  /* Breathing animation for chat dot */
  .breathing-dot {
    animation: breathing 1.5s ease-in-out infinite;
  }

  /* iPad breakpoint adjustments */
  @media screen and (width <= 768px) {
    .logo2 {
      display: block !important;
    }
  }

  @media screen and (width <= 640px) {
    .btn-box {
      width: 40px;
    }
  }
</style>
