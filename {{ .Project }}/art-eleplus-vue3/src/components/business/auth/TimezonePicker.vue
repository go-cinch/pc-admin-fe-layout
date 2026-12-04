<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { authPublicClient } from '@/api/auth-service'
  import { saveAccountSetting } from '@/store/art-preferences'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { $t } from '@/locales'
  interface Zone {
    value: string
    name: Record<string, string>
    enabled: boolean
  }
  const zone = useAdminTimezone(),
    options = ref<Zone[]>([]),
    loading = ref(false),
    error = ref(false)
  defineProps<{ settings?: boolean }>()
  const visible = ref(false),
    query = ref(''),
    selected = ref('')
  function open() {
    query.value = ''
    selected.value = zone.value
    visible.value = true
    void load()
  }
  const { locale } = useI18n()
  const zoneGroup = useId()
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const choices = computed(() => {
    const list = options.value.filter((item) => item.enabled)
    return [...new Set([local, zone.value, ...list.map((item) => item.value)])].map((value) => ({
      value,
      label:
        list.find((item) => item.value === value)?.name?.[
          locale.value === 'zh' ? 'zh-CN' : 'en-US'
        ] || value
    }))
  })
  async function load() {
    if (loading.value || options.value.length) return
    loading.value = true
    error.value = false
    try {
      options.value = (await authPublicClient.get<{ items: Zone[] }>('/pub/timezones')).data.items
    } catch {
      error.value = true
    } finally {
      loading.value = false
    }
  }
  function choose(value: string) {
    saveAccountSetting('timezone', value)
    localStorage.setItem('art-timezone', value)
    window.dispatchEvent(new CustomEvent('art-timezone-change', { detail: value }))
    visible.value = false
  }
</script>
<template>
  <button
    type="button"
    class="timezone-trigger"
    :class="{ wide: settings }"
    :data-testid="settings ? 'settings-timezone' : undefined"
    :aria-label="settings ? $t('gate.zoneValue', { zone }) : $t('gate.timezone')"
    :title="$t('gate.timezone')"
    @click="open"
  >
    <ArtSvgIcon icon="lucide:earth" /><span v-if="settings">{{ zone }}</span>
  </button>
  <ElDialog
    v-model="visible"
    :title="$t('gate.timezone')"
    width="min(480px,95vw)"
    append-to-body
    destroy-on-close
  >
    <ElInput
      v-model="query"
      :aria-label="$t('gate.findZone')"
      :placeholder="$t('gate.findZone')"
      clearable
    />
    <ElAlert v-if="error" :title="$t('mailTemplate.loadFailed')" type="error" :closable="false"
      ><ElButton link @click="load">{{ $t('mailTemplate.retry') }}</ElButton></ElAlert
    >
    <div v-loading="loading" role="radiogroup" :aria-label="$t('gate.timezone')" class="zones">
      <label
        v-for="entry in choices.filter((entry) =>
          (entry.label + ' ' + entry.value).toLowerCase().includes(query.trim().toLowerCase())
        )"
        :key="entry.value"
        class="zone-option"
      >
        <input v-model="selected" type="radio" :name="zoneGroup" :value="entry.value" />
        <span>{{ entry.label }}<small v-if="entry.label !== entry.value">{{ entry.value }}</small></span>
      </label>
    </div>
    <template #footer
      ><ElButton @click="visible = false">{{ $t('mailTemplate.cancel') }}</ElButton
      ><ElButton
        type="primary"
        :disabled="!selected || selected === zone"
        @click="choose(selected)"
        >{{ $t('system.common.save') }}</ElButton
      ></template
    >
  </ElDialog>
</template>
<style scoped>
  .timezone-trigger {
    display: grid;
    place-items: center;
    width: 32px;
    height: 34px;
    border-radius: 6px;
    color: var(--el-text-color-regular);
    font-size: 16px;
    cursor: pointer;
  }
  .timezone-trigger:hover {
    background: var(--el-fill-color-light);
  }
  .timezone-trigger.wide {
    display: inline-flex;
    width: auto;
    gap: 8px;
    padding: 0 8px;
    font-size: 14px;
  }
  .zones {
    display: flex;
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    max-height: 340px;
    min-height: 120px;
    overflow: auto;
    margin: 14px 0;
  }
  .zone-option {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 8px;
    cursor: pointer;
  }
  .zone-option input {
    flex: none;
    width: 14px;
    height: 14px;
    accent-color: var(--el-color-primary);
  }
  .zones small {
    display: block;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
