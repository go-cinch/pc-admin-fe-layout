<template>
  <div>
    <SectionTitle :title="$t('setting.color.title')" class="mt-10" />
    <div class="grid grid-cols-3 gap-2">
      <button
        v-for="preset in colorPresets"
        :key="preset.color"
        type="button"
        class="color-card"
        :class="{ 'is-active': isPresetActive(preset.color) }"
        :aria-pressed="isPresetActive(preset.color)"
        @click="colorHandlers.selectColor(preset.color)"
      >
        <span class="color-swatch" :style="{ backgroundColor: preset.color }">
          <ArtSvgIcon
            v-if="isPresetActive(preset.color)"
            icon="ri:check-fill"
            class="text-xs"
            :style="{ color: pickReadableForeground(preset.color) }"
          />
        </span>
        <span class="color-name">{{ $t(`setting.color.presets.${preset.key}`) }}</span>
      </button>

      <button
        type="button"
        class="color-card"
        :class="{ 'is-active': isCustomActive }"
        :aria-pressed="isCustomActive"
        @click="openCustomColor"
      >
        <span
          class="color-swatch"
          :class="{ 'color-swatch-custom': !isCustomActive }"
          :style="isCustomActive ? { backgroundColor: normalizedCurrent } : undefined"
        >
          <ArtSvgIcon
            v-if="isCustomActive"
            icon="ri:check-fill"
            class="text-xs"
            :style="{ color: pickReadableForeground(normalizedCurrent) }"
          />
          <ArtSvgIcon v-else icon="lucide:palette" class="text-sm" />
        </span>
        <span class="color-name">{{ $t('setting.color.presets.custom') }}</span>
        <input
          ref="customInput"
          type="color"
          class="sr-only"
          :value="normalizedCurrent"
          :aria-label="$t('setting.color.presets.custom')"
          @click.stop
          @input="handleCustomInput"
        />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import SectionTitle from './SectionTitle.vue'
  import { useSettingStore } from '@/store/modules/setting'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsHandlers } from '../composables/useSettingsHandlers'
  import { pickReadableForeground } from '@/utils/ui/colors'
  import { storeToRefs } from 'pinia'

  const COLOR_KEYS = [
    'default',
    'royalBlue',
    'violet',
    'sky',
    'teal',
    'emerald',
    'green',
    'amber',
    'orange',
    'rose',
    'pink'
  ] as const

  const settingStore = useSettingStore()
  const { systemThemeColor } = storeToRefs(settingStore)
  const { configOptions } = useSettingsConfig()
  const { colorHandlers } = useSettingsHandlers()
  const customInput = ref<HTMLInputElement>()

  const colorPresets = computed(() =>
    configOptions.mainColors.map((color, index) => ({
      color,
      key: COLOR_KEYS[index] ?? 'default'
    }))
  )

  const normalizedCurrent = computed(() => (systemThemeColor.value || '#5D87FF').toUpperCase())

  const isPresetActive = (color: string) => normalizedCurrent.value === color.toUpperCase()

  const isCustomActive = computed(
    () => !colorPresets.value.some((preset) => isPresetActive(preset.color))
  )

  let throttleTimer: ReturnType<typeof setTimeout> | undefined
  onBeforeUnmount(() => {
    if (throttleTimer) clearTimeout(throttleTimer)
  })

  const openCustomColor = () => {
    customInput.value?.click()
  }

  const handleCustomInput = (event: Event) => {
    const value = (event.target as HTMLInputElement).value
    if (!value) return
    if (throttleTimer) clearTimeout(throttleTimer)
    throttleTimer = setTimeout(() => {
      colorHandlers.selectColor(value.toUpperCase())
    }, 120)
  }
</script>

<style scoped>
  .color-card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 9px 6px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--custom-radius) / 2 + 4px);
    background: transparent;
    color: var(--el-text-color-regular);
    font-size: 12px;
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .color-card:hover {
    background: var(--art-hover-color);
  }

  .color-card.is-active {
    border-color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    color: var(--art-primary-text, var(--el-color-primary));
    font-weight: 500;
  }

  .color-swatch {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    box-shadow: 0 1px 2px rgb(0 0 0 / 12%);
  }

  .color-swatch-custom {
    background: var(--el-fill-color);
    color: var(--el-text-color-regular);
    box-shadow: none;
  }

  .color-name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
