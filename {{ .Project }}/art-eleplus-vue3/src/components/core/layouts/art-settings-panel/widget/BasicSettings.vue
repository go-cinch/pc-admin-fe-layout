<template>
  <div>
    <div
      v-if="group === 'extension'"
      data-testid="default-page-size"
      class="flex items-center justify-between gap-4"
    >
      <span class="text-sm">{{ $t('setting.basics.defaultTableSize') }}</span>
      <ElInputNumber
        :model-value="defaultPageSize"
        :min="10"
        :max="200"
        :step="10"
        :aria-label="$t('setting.basics.defaultTableSize')"
        @update:model-value="setDefaultPageSize"
      />
    </div>
    <TimezonePicker v-if="group === 'general'" settings />
    <div v-for="item in desktopChoices[group]" :key="item.key" class="flex-cb mb-4 gap-3">
      <span>{{ $t(item.label) }}</span>
      <button
        type="button"
        role="switch"
        class="desktop-choice"
        :aria-label="$t(item.label)"
        :aria-checked="desktopOptions[item.key]"
        @click="desktopOptions[item.key] = !desktopOptions[item.key]"
      />
    </div>
    <SettingItem
      v-for="config in groupedSettings"
      :key="config.key"
      :config="config"
      :model-value="getSettingValue(config.key)"
      @change="handleSettingChange(config.handler, $event)"
    />
  </div>
</template>

<script setup lang="ts">
  import TimezonePicker from '@/components/business/auth/TimezonePicker.vue'
  import { desktopOptions } from '@/store/art-preferences'
  import { useDefaultPageSize, setDefaultPageSize } from '@/utils/admin/preferences'
  import SettingItem from './SettingItem.vue'
  import { useSettingStore } from '@/store/modules/setting'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsHandlers } from '../composables/useSettingsHandlers'
  import { storeToRefs } from 'pinia'

  type Group = 'appearance' | 'layout' | 'footer' | 'general' | 'extension'
  const props = defineProps<{ group: Group }>()
  const desktopChoices = {
    appearance: [],
    layout: [
      { key: 'sidebarCollapseButton', label: 'setting.sidebarControls.showCollapse' },
      { key: 'sidebarPinButton', label: 'setting.sidebarControls.showPin' },
      { key: 'persistTabs', label: 'gate.persistTabs' }
    ],
    footer: [{ key: 'showFooter', label: 'gate.showFooter' }],
    general: [],
    extension: [{ key: 'fullscreenForms', label: 'gate.fullscreenForms' }]
  } as const
  const settingGroups: Record<Group, string[]> = {
    appearance: ['customRadius', 'colorWeak'],
    layout: [
      'showWorkTab',
      'uniqueOpened',
      'showMenuButton',
      'showCrumbs',
      'menuOpenWidth',
      'tabStyle'
    ],
    footer: [],
    general: [
      'showFastEnter',
      'showLanguage',
      'showNprogress',
      'watermarkVisible',
      'pageTransition'
    ],
    extension: []
  }
  const defaultPageSize = useDefaultPageSize()
  const settingStore = useSettingStore()
  const { basicSettingsConfig } = useSettingsConfig()
  const { basicHandlers } = useSettingsHandlers()
  const groupedSettings = computed(() =>
    basicSettingsConfig.value.filter(({ key }) => settingGroups[props.group].includes(key))
  )

  // 获取store的响应式状态
  const {
    uniqueOpened,
    showMenuButton,
    showFastEnter,
    showCrumbs,
    showWorkTab,
    showLanguage,
    showNprogress,
    colorWeak,
    watermarkVisible,
    menuOpenWidth,
    tabStyle,
    pageTransition,
    customRadius
  } = storeToRefs(settingStore)

  // 创建设置值映射
  const settingValueMap = {
    uniqueOpened,
    showMenuButton,
    showFastEnter,
    showCrumbs,
    showWorkTab,
    showLanguage,
    showNprogress,
    colorWeak,
    watermarkVisible,
    menuOpenWidth,
    tabStyle,
    pageTransition,
    customRadius
  }

  // 获取设置值的方法
  const getSettingValue = (key: string) => {
    const settingRef = settingValueMap[key as keyof typeof settingValueMap]
    return settingRef?.value ?? null
  }

  // 统一的设置变更处理
  const handleSettingChange = (handlerName: string, value: any) => {
    const handler = (basicHandlers as any)[handlerName]
    if (typeof handler === 'function') {
      handler(value)
    } else {
      console.warn(`Handler "${handlerName}" not found in basicHandlers`)
    }
  }
</script>

<style scoped>
  .desktop-choice {
    display: inline-flex;
    flex: none;
    align-items: center;
    width: 40px;
    height: 22px;
    padding: 2px;
    border: 0;
    border-radius: 11px;
    background: var(--el-border-color);
    cursor: pointer;
  }
  .desktop-choice::before {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--el-color-white);
    content: '';
  }
  .desktop-choice[aria-checked='true'] {
    justify-content: end;
    background: var(--el-color-primary);
  }
  .desktop-choice:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
</style>
