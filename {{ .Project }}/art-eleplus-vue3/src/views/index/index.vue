<!-- 布局容器 -->
<template>
  <div
    data-layout-region="layout"
    :data-layout="desktopOptions.fullContent ? 'full-content' : menuLayout[settings.menuType]"
    class="app-layout"
    :class="{ 'full-content': desktopOptions.fullContent }"
  >
    <aside v-if="!desktopOptions.fullContent && !maximized" id="app-sidebar" :inert="user.isLock">
      <ArtSidebarMenu />
    </aside>

    <div id="app-main" :inert="user.isLock">
      <header v-if="!desktopOptions.fullContent" id="app-header" role="banner">
        <ArtHeaderBar v-model:maximized="maximized" :preferences-position="preferencesPosition" />
      </header>
      <main id="app-content">
        <ArtPageContent />
      </main>
    </div>

    <ElButton
      v-if="preferencesPosition === 'fixed' && !user.isLock"
      class="floating-preferences"
      data-testid="open-preferences"
      :aria-label="$t('gate.preferences')"
      circle
      @click="mittBus.emit('openSetting')"
      ><ArtSvgIcon icon="lucide:settings"
    /></ElButton>
    <div id="app-global">
      <ArtGlobalComponent />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { desktopOptions } from '@/store/art-preferences'
  import { menuLayout } from '@/utils/art-preferences'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useWindowSize } from '@vueuse/core'
  const settings = useSettingStore()
  const user = useUserStore()
  const maximized = ref(false)
  const { width } = useWindowSize()
  const preferencesPosition = computed(() => {
    if (desktopOptions.preferencesButtonPosition !== 'auto')
      return desktopOptions.preferencesButtonPosition
    return desktopOptions.fullContent || maximized.value || width.value < 768 ? 'fixed' : 'header'
  })
  watch(
    () => desktopOptions.fullContent || !settings.showWorkTab,
    (hidden) => {
      if (hidden) maximized.value = false
    }
  )
  import { mittBus } from '@/utils/sys'
  defineOptions({ name: 'AppLayout' })
</script>

<style lang="scss" scoped>
  @use './style';
  .full-content #app-main {
    width: 100%;
    margin-inline-start: 0;
  }
  .floating-preferences {
    position: fixed;
    right: 20px;
    bottom: 24px;
    z-index: 10;
  }
</style>
