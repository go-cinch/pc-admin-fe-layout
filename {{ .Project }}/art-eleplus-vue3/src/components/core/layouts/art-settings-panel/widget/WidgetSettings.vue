<template>
  <div>
    <SectionTitle :title="$t('setting.sections.widget')" />
    <div class="flex-cb mb-4 gap-3">
      <span class="text-sm">{{ $t('gate.preferences') }}</span>
      <ElSelect
        v-model="desktopOptions.preferencesButtonPosition"
        :aria-label="$t('gate.preferences')"
        class="!w-36"
      >
        <ElOption
          v-for="option in positions"
          :key="option"
          :label="$t(`setting.position.${option}`)"
          :value="option"
        />
      </ElSelect>
    </div>
    <div class="flex-cb mb-4 gap-3">
      <span class="text-sm">{{ $t('setting.basics.list.reloadPage') }}</span>
      <ElSwitch
        v-model="settings.showRefreshButton"
        :aria-label="$t('setting.basics.list.reloadPage')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { desktopOptions } from '@/store/art-preferences'
  import { useSettingStore } from '@/store/modules/setting'
  import SectionTitle from './SectionTitle.vue'

  const settings = useSettingStore()
  const positions = ['auto', 'header', 'fixed', 'user-dropdown', 'none'] as const
</script>
