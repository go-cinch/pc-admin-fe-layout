<script setup lang="ts">
  import { useId } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { authPublicClient } from '@/api/auth-service'
  import { localeTag } from '@/locales/choices'
  import { saveAccountSetting } from '@/store/art-preferences'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { $t } from '@/locales'

  interface Zone {
    value: string
    name: Record<string, string>
    region?: string
    sort?: number
    enabled: boolean
  }

  const REGIONS = ['All', 'Asia', 'Europe', 'Americas', 'Oceania', 'Africa', 'Other'] as const

  let cachedZonesPromise: Promise<Zone[]> | undefined
  let cachedZonesList: Zone[] = []

  async function fetchTimezones(force = false): Promise<Zone[]> {
    if (force) cachedZonesPromise = undefined
    cachedZonesPromise ??= authPublicClient
      .get<{ items: Zone[] }>('/pub/timezones')
      .then((res) => {
        const items = (res.data.items ?? [])
          .filter((item) => item.enabled !== false)
          .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
        cachedZonesList = items
        return items
      })
      .catch((err) => {
        cachedZonesPromise = undefined
        throw err
      })
    return cachedZonesPromise
  }

  function formatTimezoneOffset(zoneValue: string, at: Date): string {
    try {
      const offset = new Intl.DateTimeFormat('en-US', {
        timeZone: zoneValue,
        timeZoneName: 'longOffset'
      })
        .formatToParts(at)
        .find((part) => part.type === 'timeZoneName')?.value
      return !offset || offset === 'GMT' ? 'UTC+00:00' : offset.replace('GMT', 'UTC')
    } catch {
      return ''
    }
  }

  function formatTimezoneTime(zoneValue: string, at: Date): string {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: zoneValue,
          hourCycle: 'h23',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })
          .formatToParts(at)
          .map((part) => [part.type, part.value])
      )
      return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
    } catch {
      return ''
    }
  }

  const props = defineProps<{ settings?: boolean; header?: boolean }>()

  const { locale } = useI18n()
  const zone = useAdminTimezone()
  const uid = useId()

  const visible = ref(false)
  const query = ref('')
  const region = ref<(typeof REGIONS)[number]>('All')
  const selected = ref('')
  const options = ref<Zone[]>(cachedZonesList)
  const loading = ref(false)
  const error = ref(false)
  const now = ref(new Date())

  let clockTimer: ReturnType<typeof setInterval> | undefined
  let requestVersion = 0

  const stopClock = () => {
    if (clockTimer) {
      clearInterval(clockTimer)
      clockTimer = undefined
    }
  }

  const ensureCurrentIncluded = (items: Zone[], currentZone: string): Zone[] => {
    if (!currentZone || items.some((item) => item.value === currentZone)) return items
    return [
      ...items,
      {
        value: currentZone,
        name: { 'en-US': currentZone, 'zh-CN': currentZone },
        region: 'Other',
        sort: 9999,
        enabled: true
      }
    ]
  }

  const displayName = (item: Pick<Zone, 'value' | 'name'>) => {
    const tag = localeTag(locale.value)
    return item.name?.[tag] || item.name?.['en-US'] || item.value
  }

  const offsetOf = (value: string) => formatTimezoneOffset(value, now.value)

  const choices = computed(() => ensureCurrentIncluded(options.value, zone.value))

  const currentItem = computed<Pick<Zone, 'value' | 'name'>>(
    () =>
      choices.value.find((item) => item.value === zone.value) ?? {
        value: zone.value,
        name: { 'en-US': zone.value, 'zh-CN': zone.value }
      }
  )

  const selectedItem = computed(() => choices.value.find((item) => item.value === selected.value))

  const filteredChoices = computed(() => {
    const keyword = query.value.trim().toLowerCase()
    return choices.value.filter((item) => {
      const itemRegion = item.region || 'Other'
      if (region.value !== 'All' && itemRegion !== region.value) return false
      if (!keyword) return true
      return [item.value, itemRegion, ...Object.values(item.name || {}), offsetOf(item.value)]
        .join(' ')
        .toLowerCase()
        .includes(keyword)
    })
  })

  async function load(force = false) {
    const version = ++requestVersion
    loading.value = true
    error.value = false
    try {
      const items = await fetchTimezones(force)
      if (version === requestVersion) {
        options.value = items
      }
    } catch {
      if (version === requestVersion) {
        error.value = true
      }
    } finally {
      if (version === requestVersion) {
        loading.value = false
      }
    }
  }

  onMounted(() => {
    if (props.settings && options.value.length === 0) {
      void load(false)
    }
  })

  watch(visible, (isOpen) => {
    stopClock()
    if (!isOpen) {
      requestVersion++
      return
    }
    query.value = ''
    region.value = 'All'
    selected.value = zone.value
    now.value = new Date()
    clockTimer = setInterval(() => {
      now.value = new Date()
    }, 1000)
    void load(false)
  })

  onBeforeUnmount(() => {
    requestVersion++
    stopClock()
  })

  function open() {
    visible.value = true
  }

  function choose(value: string) {
    if (!value || loading.value || error.value || value === zone.value) return
    saveAccountSetting('timezone', value)
    localStorage.setItem('art-timezone', value)
    window.dispatchEvent(new CustomEvent('art-timezone-change', { detail: value }))
    visible.value = false
  }
</script>

<template>
  <button
    v-if="settings"
    type="button"
    class="timezone-settings-entry"
    data-testid="settings-timezone"
    :aria-label="`${$t('topBar.timezone')}: ${displayName(currentItem)} ${offsetOf(currentItem.value)}`"
    @click="open"
  >
    <span class="text-sm">{{ $t('topBar.timezone') }}</span>
    <span class="timezone-settings-value">
      <span class="timezone-settings-meta">
        <span class="timezone-settings-name">{{ displayName(currentItem) }}</span>
        <span class="timezone-settings-offset">{{ offsetOf(currentItem.value) }}</span>
      </span>
      <ArtSvgIcon icon="lucide:chevron-right" class="timezone-settings-chevron" />
    </span>
  </button>

  <ArtIconButton
    v-else-if="header"
    icon="lucide:globe-2"
    :aria-label="$t('gate.timezone')"
    :title="`${$t('gate.timezone')} · ${displayName(currentItem)} (${offsetOf(currentItem.value)})`"
    @click="open"
  />

  <button
    v-else
    type="button"
    class="timezone-trigger"
    :aria-label="$t('gate.timezone')"
    :title="`${$t('gate.timezone')} · ${displayName(currentItem)} (${offsetOf(currentItem.value)})`"
    @click="open"
  >
    <ArtSvgIcon icon="lucide:globe-2" />
  </button>

  <ElDialog
    v-model="visible"
    :title="$t('gate.timezone')"
    width="min(620px, calc(100vw - 2rem))"
    align-center
    append-to-body
    destroy-on-close
    class="timezone-dialog"
  >
    <ElInput
      v-model="query"
      :aria-label="$t('gate.findZone')"
      :placeholder="$t('gate.findZone')"
      clearable
      size="large"
    >
      <template #prefix>
        <ArtSvgIcon icon="lucide:search" class="text-g-500" />
      </template>
    </ElInput>

    <div class="zone-regions" role="group" :aria-label="$t('gate.zoneRegion')">
      <button
        v-for="item in REGIONS"
        :key="item"
        type="button"
        class="zone-region-btn"
        :class="{ 'is-active': region === item }"
        :aria-pressed="region === item"
        @click="region = item"
      >
        {{ $t(`gate.zoneRegions.${item}`) }}
      </button>
    </div>

    <div class="zone-list-header">
      <span>
        {{ $t('gate.zoneCommon') }}
        <template v-if="!loading && !error"> · {{ filteredChoices.length }}</template>
      </span>
      <span>{{ $t('gate.zoneOffset') }}</span>
    </div>

    <div class="zones-scroll" :aria-busy="loading">
      <div v-if="loading && options.length === 0" class="zones-skeleton" role="status">
        <ElSkeleton animated>
          <template #template>
            <div v-for="n in 5" :key="n" class="zone-skeleton-row">
              <ElSkeletonItem variant="circle" style="width: 16px; height: 16px; flex: none" />
              <div class="zone-skeleton-copy">
                <ElSkeletonItem variant="text" style="width: 44%; height: 14px" />
                <ElSkeletonItem variant="text" style="width: 58%; height: 11px" />
              </div>
              <ElSkeletonItem variant="text" style="width: 76px; height: 14px; flex: none" />
            </div>
          </template>
        </ElSkeleton>
      </div>

      <div v-else-if="error" class="zones-state" role="alert">
        <span>{{ $t('mailTemplate.loadFailed') }}</span>
        <ElButton plain type="primary" size="small" @click="load(true)">
          {{ $t('mailTemplate.retry') }}
        </ElButton>
      </div>

      <div v-else-if="filteredChoices.length === 0" class="zones-state" role="status">
        {{ $t('gate.zoneEmpty') }}
      </div>

      <div v-else role="radiogroup" :aria-label="$t('gate.zoneCommon')" class="zones-list">
        <label
          v-for="entry in filteredChoices"
          :key="entry.value"
          :for="`${uid}-${entry.value}`"
          class="zone-row"
          :class="{ 'is-selected': selected === entry.value }"
        >
          <input
            :id="`${uid}-${entry.value}`"
            v-model="selected"
            type="radio"
            :name="`${uid}-tz`"
            :value="entry.value"
            class="sr-only"
          />
          <span
            aria-hidden="true"
            class="zone-radio-dot"
            :class="{ 'is-checked': selected === entry.value }"
          />
          <span class="zone-copy">
            <span class="zone-name">{{ displayName(entry) }}</span>
            <span class="zone-id">{{ entry.value }}</span>
          </span>
          <span class="zone-offset" :class="{ 'is-selected': selected === entry.value }">
            {{ offsetOf(entry.value) }}
          </span>
        </label>
      </div>
    </div>

    <div v-if="selectedItem && !loading && !error" class="zone-preview" aria-live="polite">
      <div>
        <div class="zone-preview-label">{{ $t('gate.zoneSelected') }}</div>
        <div class="zone-preview-value">
          {{ displayName(selectedItem) }} ·
          <span class="tabular-nums">{{ offsetOf(selected) }}</span>
        </div>
      </div>
      <span class="zone-preview-clock tabular-nums" aria-live="off">
        {{ formatTimezoneTime(selected, now) }}
      </span>
    </div>

    <template #footer>
      <div class="zone-footer">
        <span class="zone-dst">{{ $t('gate.zoneDst') }}</span>
        <div class="zone-footer-actions">
          <ElButton @click="visible = false">{{ $t('mailTemplate.cancel') }}</ElButton>
          <ElButton
            type="primary"
            :disabled="loading || error || !selected || selected === zone"
            @click="choose(selected)"
          >
            {{ $t('system.common.save') }}
          </ElButton>
        </div>
      </div>
    </template>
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
    transition: background-color 0.15s ease;
  }

  .timezone-trigger:hover {
    background: var(--el-fill-color-light);
  }

  .timezone-settings-entry {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    margin-bottom: 14px;
    padding: 8px 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--custom-radius) / 2 + 4px);
    background: transparent;
    color: var(--el-text-color-primary);
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }

  .timezone-settings-entry:hover {
    border-color: var(--el-border-color);
    background: var(--art-hover-color);
  }

  .timezone-settings-value {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .timezone-settings-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    min-width: 0;
  }

  .timezone-settings-name {
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
  }

  .timezone-settings-offset {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .timezone-settings-chevron {
    flex: none;
    color: var(--el-text-color-secondary);
    font-size: 15px;
  }

  .zone-regions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 12px 0;
  }

  .zone-region-btn {
    padding: 6px 12px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .zone-region-btn:hover {
    background: var(--art-hover-color);
    color: var(--el-text-color-primary);
  }

  .zone-region-btn.is-active {
    background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
    color: var(--el-color-primary);
    font-weight: 500;
  }

  .zone-list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
    padding: 0 12px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .zones-scroll {
    height: 324px;
    overflow-y: auto;
    padding-right: 4px;
  }

  .zones-skeleton {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .zone-skeleton-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--el-fill-color-lighter);
  }

  .zone-skeleton-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
  }

  .zones-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    height: 100%;
    color: var(--el-text-color-secondary);
    font-size: 14px;
  }

  .zones-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .zone-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 8px 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  .zone-row:hover {
    background: var(--art-hover-color);
  }

  .zone-row.is-selected {
    border-color: color-mix(in srgb, var(--el-color-primary) 35%, transparent);
    background: color-mix(in srgb, var(--el-color-primary) 7%, transparent);
  }

  .zone-radio-dot {
    position: relative;
    flex: none;
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--el-border-color-darker);
    border-radius: 50%;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }

  .zone-radio-dot.is-checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
  }

  .zone-radio-dot.is-checked::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #fff;
    transform: translate(-50%, -50%);
  }

  .zone-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .zone-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 500;
    line-height: 1.4;
  }

  .zone-id {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.35;
    word-break: break-all;
  }

  .zone-offset {
    flex: none;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }

  .zone-offset.is-selected {
    color: var(--el-color-primary);
    font-weight: 500;
  }

  .zone-preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 8px;
    background: var(--el-fill-color-light);
  }

  .zone-preview-label {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .zone-preview-value {
    margin-top: 2px;
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 500;
  }

  .zone-preview-clock {
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 500;
  }

  .zone-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
  }

  .zone-dst {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .zone-footer-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
</style>
