<template>
  <div>
    <SectionTitle :title="$t('setting.menuType.title')" />
    <div class="setting-box-wrap">
      <template v-if="width > 1000">
        <button
          type="button"
          class="setting-item"
          v-for="(item, index) in configOptions.menuLayoutList"
          :key="item.value"
          :aria-pressed="!desktopOptions.fullContent && item.value === menuType"
          @click="chooseMenuLayout(item.value)"
        >
          <div
            class="box"
            :class="{
              'is-active': !desktopOptions.fullContent && item.value === menuType,
              'mt-16': index > 2
            }"
          >
            <img :src="item.img" alt="" />
          </div>
          <p class="name">{{ $t(`setting.menuType.list[${index}]`) }}</p>
        </button>
      </template>
      <button
        type="button"
        role="switch"
        class="setting-item"
        :aria-checked="desktopOptions.fullContent"
        @click="desktopOptions.fullContent = !desktopOptions.fullContent"
      >
        <div
          class="box content-preview mt-16"
          :class="{ 'is-active': desktopOptions.fullContent }"
          aria-hidden="true"
        >
          <span />
        </div>
        <p class="name">{{ $t('gate.fullContent') }}</p>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import SectionTitle from './SectionTitle.vue'
  import { useSettingStore } from '@/store/modules/setting'
  import { desktopOptions } from '@/store/art-preferences'
  import type { MenuTypeEnum } from '@/enums/appEnum'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsState } from '../composables/useSettingsState'

  const { width } = useWindowSize()
  const settingStore = useSettingStore()
  const { menuType } = storeToRefs(settingStore)
  const { configOptions } = useSettingsConfig()
  const { switchMenuLayouts } = useSettingsState()

  function chooseMenuLayout(value: MenuTypeEnum) {
    switchMenuLayouts(value)
    desktopOptions.fullContent = false
  }
</script>

<style scoped>
  .content-preview {
    padding: 6px;
    background: var(--el-bg-color);
  }
  .content-preview span {
    width: 100%;
    border: 1px dashed var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
  }
</style>
