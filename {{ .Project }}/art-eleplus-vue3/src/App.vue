<template>
  <ElConfigProvider
    size="default"
    :locale="language === 'zh' ? zh : en"
    :z-index="3000"
    :card="{
      shadow: 'never'
    }"
  >
    <main
      v-if="userStore.restoreUnavailable"
      class="session-recovery-shell"
      role="alert"
      data-testid="session-recovery"
    >
      <div class="session-recovery-brand">
        <ArtLogo :size="36" />
        <span>{{ AppConfig.systemInfo.name }}</span>
      </div>
      <section class="session-recovery-card">
        <div class="session-icon session-icon--warn" aria-hidden="true">
          <ArtSvgIcon icon="lucide:triangle-alert" />
        </div>
        <h1 class="session-title">{{ $t('gate.restoreUnavailable') }}</h1>
        <div class="session-actions">
          <ElButton
            type="primary"
            size="large"
            class="session-action-btn w-full"
            data-testid="session-retry"
            :disabled="loggingOut"
            :loading="retrying"
            @click="retryRestore"
          >
            {{ $t('mailTemplate.retry') }}
          </ElButton>
          <ElButton
            size="large"
            class="session-action-btn w-full"
            data-testid="session-logout"
            :disabled="retrying"
            :loading="loggingOut"
            @click="logoutSession"
          >
            {{ $t('gate.logout') }}
          </ElButton>
        </div>
      </section>
    </main>
    <RouterView v-else></RouterView>
    <SensitiveOperation />
  </ElConfigProvider>
</template>

<script setup lang="ts">
  import SensitiveOperation from '@/components/business/auth/SensitiveOperation.vue'
  import { observePreferences } from './store/art-preferences'
  import { localeTag } from '@/locales/choices'
  import { useI18n } from 'vue-i18n'
  import { useAuthStore } from './components/catalog/runtime'
  import { usePermissions } from './composables/use-permissions'
  import { router } from './router'
  import { useUserStore } from './store/modules/user'
  import zh from 'element-plus/es/locale/lang/zh-cn'
  import en from 'element-plus/es/locale/lang/en'
  import { systemUpgrade } from './utils/sys'
  import { toggleTransition } from './utils/ui/animation'
  import {
    BRAND_FAVICON_CACHE_KEY,
    BRAND_LOGO_SRC,
    createTintedLogo,
    readCachedTintedLogo,
    writeCachedTintedLogo
  } from './utils/ui/tinted-logo'
  import { checkStorageCompatibility } from './utils/storage'
  import { initializeTheme } from './hooks/core/useTheme'
  import { useSettingStore } from './store/modules/setting'
  import AppConfig from './config'

  const retrying = ref(false)
  const loggingOut = ref(false)
  function retryRestore() {
    retrying.value = true
    window.location.reload()
  }
  async function logoutSession() {
    if (loggingOut.value) return
    loggingOut.value = true
    try {
      await userStore.logOut(false)
    } finally {
      loggingOut.value = false
    }
  }
  observePreferences()
  const userStore = useUserStore()
  const { hasPage } = usePermissions()
  let refreshingPermissions = false
  async function refreshPermissions() {
    if (
      refreshingPermissions ||
      !userStore.accessToken ||
      router.currentRoute.value.path.startsWith('/auth/') ||
      document.hidden
    )
      return
    refreshingPermissions = true
    try {
      await useAuthStore().fetchUserInfo({ fresh: true })
      const path = router.currentRoute.value.path
      if (
        !hasPage(path) &&
        path !== '/profile' &&
        path !== '/forbidden' &&
        path !== '/403' &&
        !path.startsWith('/auth/')
      )
        await router.replace('/forbidden')
    } catch {
      /* The Auth client owns session failures. */
    } finally {
      refreshingPermissions = false
    }
  }
  onMounted(() => {
    window.addEventListener('focus', refreshPermissions)
    window.addEventListener('auth-permissions-changed', refreshPermissions)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('focus', refreshPermissions)
    window.removeEventListener('auth-permissions-changed', refreshPermissions)
  })
  const { language } = storeToRefs(userStore)
  const { locale } = useI18n()
  watch(
    locale,
    (value) => {
      document.documentElement.lang = localeTag(value)
    },
    { immediate: true }
  )
  const settingStore = useSettingStore()

  let faviconRevision = 0
  watch(
    () => settingStore.systemThemeColor,
    async (color) => {
      if (!color) return
      const revision = ++faviconRevision
      // 命中缓存时跳过 Canvas 重绘，与 index.html 首屏同步恢复配合消除闪变
      const cached = readCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, color)
      let href = cached
      if (!href) {
        // favicon 是独立文档，读不到 CSS 变量，因此生成已着色的 PNG
        href = await createTintedLogo(BRAND_LOGO_SRC, color).catch(() => BRAND_LOGO_SRC)
        if (revision !== faviconRevision) return
        writeCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, color, href)
      }
      const icon = document.querySelector('link[rel="icon"]')
      icon?.setAttribute('type', 'image/png')
      icon?.setAttribute('href', href)
    },
    { immediate: true }
  )

  onBeforeMount(() => {
    toggleTransition(true)
    initializeTheme()
  })

  onMounted(() => {
    checkStorageCompatibility()
    toggleTransition(false)
    systemUpgrade()
  })
</script>

<style scoped>
  .session-recovery-shell {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 100dvh;
    padding: 24px;
    background: var(--el-bg-color-page);
    color: var(--el-text-color-primary);
  }
  .session-recovery-brand {
    position: fixed;
    top: 20px;
    left: 24px;
    display: flex;
    gap: 10px;
    align-items: center;
    font-size: 16px;
    font-weight: 600;
    user-select: none;
  }
  .session-recovery-card {
    width: 100%;
    max-width: 400px;
    padding: 36px 32px 32px;
    text-align: center;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 14px;
    box-shadow: 0 12px 36px rgb(15 23 42 / 7%);
  }
  .session-icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin: 0 auto 18px;
    font-size: 26px;
    border-radius: 50%;
  }
  .session-icon--warn {
    color: rgb(245 158 11);
    background: rgb(245 158 11 / 10%);
    border: 1px solid rgb(245 158 11 / 25%);
  }
  .session-title {
    margin: 0 0 24px;
    font-size: 20px;
    font-weight: 650;
    line-height: 1.4;
  }
  .session-actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .session-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
  .session-action-btn {
    height: 44px;
    font-size: 14px;
    font-weight: 550;
    border-radius: 8px;
  }
</style>
