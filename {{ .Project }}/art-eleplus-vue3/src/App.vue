<template>
  <ElConfigProvider
    size="default"
    :locale="language === 'zh' ? zh : en"
    :z-index="3000"
    :card="{
      shadow: 'never'
    }"
  >
    <main v-if="userStore.restoreUnavailable" class="session-restore" role="alert">
      <ElResult icon="warning" :title="$t('gate.restoreUnavailable')">
        <template #extra
          ><ElButton type="primary" @click="retryRestore">{{
            $t('mailTemplate.retry')
          }}</ElButton></template
        >
      </ElResult>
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

  function retryRestore() {
    window.location.reload()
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
  .session-restore {
    min-height: 100dvh;
    display: grid;
    place-items: center;
  }
</style>
