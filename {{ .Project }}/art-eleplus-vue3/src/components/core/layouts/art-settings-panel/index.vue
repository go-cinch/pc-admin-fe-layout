<!-- 设置面板 -->
<template>
  <div class="layout-settings">
    <SettingDrawer v-model="showDrawer" @open="handleOpen" @close="handleClose">
      <template #header="{ titleId }">
        <SettingHeader :title-id="titleId" @close="closeDrawer" @reset="actions?.reset()" />
      </template>
      <nav
        ref="navigation"
        class="preferences-sections"
        :class="{ 'preferences-sections-sticky': desktopOptions.stickyPreferencesNavigation }"
        :aria-label="$t('gate.preferences')"
      >
        <button
          v-for="section in sections"
          :key="section"
          type="button"
          :aria-current="currentSection === section ? 'true' : undefined"
          :aria-controls="`art-settings-${section}`"
          @click="goToSection(section)"
        >
          {{ $t(`setting.sections.${section}`) }}
        </button>
      </nav>
      <section id="art-settings-appearance" data-settings-section="appearance">
        <ThemeSettings />
        <ColorSettings />
        <BasicSettings group="appearance" />
        <MenuStyleSettings />
        <BoxStyleSettings />
      </section>
      <section id="art-settings-layout" data-settings-section="layout">
        <MenuLayoutSettings />
        <ContainerSettings />
        <BasicSettings group="layout" />
        <WidgetSettings />
        <SectionTitle :title="$t('setting.sections.footer')" />
        <BasicSettings group="footer" />
        <div data-settings-section="copyright">
          <CopyrightSettings :open="showDrawer" />
        </div>
      </section>
      <section id="art-settings-shortcuts" data-settings-section="shortcuts">
        <ShortcutSettings />
      </section>
      <section id="art-settings-general" data-settings-section="general">
        <SectionTitle :title="$t('setting.sections.general')" />
        <BasicSettings group="general" />
      </section>
      <section id="art-settings-extension" data-settings-section="extension">
        <SectionTitle :title="$t('setting.sections.extension')" />
        <BasicSettings group="extension" />
      </section>
      <template #footer>
        <SettingActions ref="actions" />
      </template>
    </SettingDrawer>
  </div>
</template>

<script setup lang="ts">
  import { useEventListener } from '@vueuse/core'
  import { desktopOptions } from '@/store/art-preferences'
  import { useSettingsPanel } from './composables/useSettingsPanel'

  import SettingDrawer from './widget/SettingDrawer.vue'
  import SettingHeader from './widget/SettingHeader.vue'
  import ThemeSettings from './widget/ThemeSettings.vue'
  import MenuLayoutSettings from './widget/MenuLayoutSettings.vue'
  import MenuStyleSettings from './widget/MenuStyleSettings.vue'
  import ColorSettings from './widget/ColorSettings.vue'
  import BoxStyleSettings from './widget/BoxStyleSettings.vue'
  import ContainerSettings from './widget/ContainerSettings.vue'
  import BasicSettings from './widget/BasicSettings.vue'
  import CopyrightSettings from './widget/CopyrightSettings.vue'
  import SettingActions from './widget/SettingActions.vue'
  import SectionTitle from './widget/SectionTitle.vue'
  import WidgetSettings from './widget/WidgetSettings.vue'
  import ShortcutSettings from './widget/ShortcutSettings.vue'

  defineOptions({ name: 'ArtSettingsPanel' })

  interface Props {
    /** 是否打开 */
    open?: boolean
  }

  const props = defineProps<Props>()
  const actions = ref<InstanceType<typeof SettingActions>>()
  const navigation = ref<HTMLElement>()
  const sections = ['appearance', 'layout', 'shortcuts', 'general', 'extension'] as const
  const sectionsInReverseOrder = [...sections].reverse()
  type Section = (typeof sections)[number]
  const currentSection = ref<Section>('appearance')
  const drawerBody = computed(() => navigation.value?.closest<HTMLElement>('.el-drawer__body'))

  function goToSection(section: Section) {
    currentSection.value = section
    document.getElementById(`art-settings-${section}`)?.scrollIntoView({ block: 'start' })
  }

  function updateCurrentSection() {
    const body = drawerBody.value
    if (!body || !navigation.value) return
    const threshold = body.getBoundingClientRect().top + navigation.value.offsetHeight + 20
    const lastSection = sections.at(-1)!
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 1) {
      currentSection.value = lastSection
      return
    }
    currentSection.value =
      sectionsInReverseOrder.find((section) => {
        const top = document.getElementById(`art-settings-${section}`)?.getBoundingClientRect().top
        return top !== undefined && top <= threshold
      }) ?? sections[0]
  }
  useEventListener(drawerBody, 'scroll', updateCurrentSection, { passive: true })

  // 使用设置面板逻辑
  const settingsPanel = useSettingsPanel()
  const { showDrawer } = settingsPanel

  // 获取各种处理器
  const { handleOpen, handleClose, closeDrawer } = settingsPanel.useDrawerControl()
  const { initializeSettings, cleanupSettings } = settingsPanel.useSettingsInitializer()

  // 监听 props 变化
  settingsPanel.usePropsWatcher(props)

  onMounted(() => {
    initializeSettings()
  })

  onUnmounted(() => {
    cleanupSettings()
  })
</script>

<style lang="scss">
  @use './style';
</style>
<style scoped>
  .preferences-sections {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
  }
  .preferences-sections-sticky {
    position: sticky;
    top: 0;
  }
  .preferences-sections button {
    min-width: 0;
    padding: 6px 2px;
    border-radius: var(--el-border-radius-base);
    color: var(--el-text-color-secondary);
    font-size: 12px;
    cursor: pointer;
  }
  .preferences-sections button[aria-current='true'] {
    color: var(--el-text-color-primary);
    background: var(--el-bg-color);
  }
  .preferences-sections ~ section {
    scroll-margin-top: 42px;
  }
  .preferences-sections ~ section:last-child {
    padding-bottom: 16px;
  }
</style>
