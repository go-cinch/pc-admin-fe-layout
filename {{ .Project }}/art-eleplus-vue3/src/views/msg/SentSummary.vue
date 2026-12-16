<script setup lang="ts">
  import { useStatisticsWarning } from '@/utils/admin/statistics-warning'
  import { ref, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated } from 'vue'
  import { $t } from '@/locales'
  import { msgApi, type MsgSentSummary } from '@/api/msg'
  import { adminDate } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  const props = defineProps<{ allowed: boolean; revision: number }>(),
    data = ref<MsgSentSummary>(),
    loading = ref(true),
    error = ref(false),
    timezone = useAdminTimezone()
  const text = (key: string) => $t(`pc.msg.${key}`)
  const distributions = [
    ['type', 'notice', 'system'],
    ['scope', 'all', 'targeted']
  ] as const
  let generation = 0,
    active = true,
    timer: ReturnType<typeof setInterval>
  async function load() {
    if (!props.allowed || !active || document.hidden) return
    const run = ++generation
    loading.value = true
    error.value = false
    try {
      const value = await msgApi.sentSummary()
      if (active && run === generation) data.value = value
    } catch {
      if (run === generation) {
        data.value = undefined
        error.value = true
      }
    } finally {
      if (run === generation) loading.value = false
    }
  }
  function count(key: 'notice' | 'system' | 'all' | 'targeted') {
    return data.value?.counts[key] ?? 0
  }
  function percent(key: 'notice' | 'system' | 'all' | 'targeted') {
    return data.value?.total ? Math.round((100 * count(key)) / data.value.total) : 0
  }
  watch(() => [props.allowed, props.revision], load, { immediate: true })
  onMounted(() => {
    timer = setInterval(load, 30000)
    window.addEventListener('cinch-msg-changed', load)
    document.addEventListener('visibilitychange', load)
  })
  onActivated(() => {
    if (!active) {
      active = true
      void load()
    }
  })
  onDeactivated(() => {
    active = false
    generation++
  })
  onBeforeUnmount(() => {
    active = false
    generation++
    clearInterval(timer)
    window.removeEventListener('cinch-msg-changed', load)
    document.removeEventListener('visibilitychange', load)
  })
  const showWarning = useStatisticsWarning(error)
</script>
<template>
  <ElAlert
    v-if="allowed && showWarning"
    :title="text('summaryError')"
    type="warning"
    :closable="false"
    ><ElButton @click="load">{{ text('retry') }}</ElButton></ElAlert
  ><div
    v-if="allowed"
    v-skeleton="loading"
    class="sent-summary"
    data-testid="message-sent-summary"
    :aria-busy="loading"
    ><ElCard shadow="never"
      ><h2>{{ text('publishedCount') }}</h2
      ><strong>{{ error ? '—' : (data?.total ?? 0) }}</strong
      ><p class="summary-note">
        <span>{{ text('latestPublished') }}</span>
        <span>{{ adminDate(data?.counts.latest_published_at, timezone) }}</span>
      </p></ElCard
    ><ElCard
      v-for="[label, first, second] in distributions"
      :key="label"
      shadow="never"
      ><h2>{{ text(label) }}</h2
      ><div class="distribution-values"
        ><strong>{{ error ? '—' : count(first) }}</strong
        ><span>{{ text(first) }} / {{ error ? '—' : count(second) }} {{ text(second) }}</span></div
      ><div
        class="distribution"
        role="img"
        :aria-label="
          $t(`pc.msg.${label === 'type' ? 'typeDistribution' : 'scopeDistribution'}`, {
            [first]: count(first),
            [second]: count(second)
          })
        "
        ><i :style="{ width: `${percent(first)}%` }" />
        <i :style="{ width: `${percent(second)}%` }" />
      </div>
      <p v-if="label === 'type'" class="summary-note">
        <span>{{ text(first) }} {{ percent(first) }}%</span>
        <span>{{ text(second) }} {{ percent(second) }}%</span>
      </p>
    </ElCard
  ></div>
</template>
<style scoped>
  .sent-summary {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .sent-summary h2 {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
  .sent-summary strong {
    display: block;
    font-size: 28px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    margin: 10px 0;
  }
  .sent-summary p,
  .distribution-values span {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .distribution-values {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .distribution {
    display: flex;
    height: 7px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--el-fill-color);
    margin-top: 4px;
  }
  .summary-note {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 12px;
    margin: 10px 0 0;
  }
  .distribution i:first-child {
    background: var(--art-heatmap-primary, var(--el-color-primary));
  }
  .distribution i:last-child {
    background: var(--el-color-warning);
  }
  @media (max-width: 900px) {
    .sent-summary {
      grid-template-columns: 1fr;
    }
  }
</style>
