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

  watch(
    () => settingStore.isDark,
    (dark) => {
      document
        .querySelector('link[rel="icon"][type="image/svg+xml"]')
        ?.setAttribute(
          'href',
          `${import.meta.env.BASE_URL}${dark ? 'go-cinch-white.svg' : 'go-cinch.svg'}`
        )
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
