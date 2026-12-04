<script setup lang="ts">
  import { desktopShortcuts } from '@/store/art-preferences'
  import SectionTitle from './SectionTitle.vue'

  const isMac = /Mac/i.test(navigator.platform)
  const alternate = isMac ? '⌥' : 'Alt'
  const shortcuts = [
    { key: 'global_search', label: 'setting.shortcuts.search', keys: isMac ? '⌘ K' : 'Ctrl K' },
    { key: 'global_logout', label: 'topBar.user.logout', keys: `${alternate} Q` },
    { key: 'global_lock_screen', label: 'topBar.user.lockScreen', keys: `${alternate} L` },
    { key: 'global_escape', label: 'setting.shortcuts.escape', keys: 'Esc' }
  ] as const
</script>

<template>
  <SectionTitle :title="$t('setting.shortcuts.global')" />
  <div class="shortcut-setting">
    <span>{{ $t('setting.shortcuts.title') }}</span>
    <ElSwitch v-model="desktopShortcuts.enable" :aria-label="$t('setting.shortcuts.title')" />
  </div>
  <div v-for="item in shortcuts" :key="item.key" class="shortcut-setting">
    <span>{{ $t(item.label) }}</span>
    <kbd aria-hidden="true">{{ item.keys }}</kbd>
    <ElSwitch
      v-model="desktopShortcuts[item.key]"
      :aria-label="$t(item.label)"
      :disabled="!desktopShortcuts.enable"
    />
  </div>
</template>

<style scoped>
  .shortcut-setting {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
    font-size: 14px;
  }
  .shortcut-setting span {
    flex: 1;
  }
  .shortcut-setting kbd {
    padding: 2px 5px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    color: var(--el-text-color-secondary);
    font-size: 12px;
    white-space: nowrap;
  }
</style>
