<script setup lang="ts">
  import { useStatisticsWarning } from '@/utils/admin/statistics-warning'
  import { vSkeleton } from '@/directives/skeleton'
  import { computed, ref, watch, onBeforeUnmount } from 'vue'
  import { $t, catalogLabel } from '@/locales'
  import { catalogGroupWords } from '@/locales/catalog'
  import { getAdminSummary } from '@/utils/admin/service'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import type { AdminResource, AdminSummary, AdminQuery, SummaryDay } from '@/utils/admin/model'
  const props = defineProps<{
    resource: AdminResource
    allowed: boolean
    canQuery: boolean
    canDetail: boolean
    revision: number
    filters: AdminQuery
  }>()
  const emit = defineEmits<{ filter: [AdminQuery]; group: [number] }>()
  const timezone = useAdminTimezone(),
    days = ref(14),
    summary = ref<AdminSummary>(),
    loading = ref(false),
    error = ref(false),
    retry = ref(0)
  let run = 0
  watch(
    () => [props.resource, props.allowed, props.revision, days.value, timezone.value, retry.value],
    async () => {
      const current = ++run
      if (!props.allowed) return
      loading.value = true
      error.value = false
      try {
        const value = await getAdminSummary(
          props.resource,
          props.resource === 'user' ? { days: days.value, time_zone: timezone.value } : {}
        )
        if (run === current) summary.value = value
      } catch {
        if (run === current) {
          summary.value = undefined
          error.value = true
        }
      } finally {
        if (run === current) loading.value = false
      }
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    run++
  })
  const count = (key: string) => summary.value?.counts[key] ?? 0
  const text = (key: string) => $t(`pc.system-insights.${key}`)
  const total = computed(() => summary.value?.total ?? 0)
  const statusItems = [
    { key: 'active', value: 1, color: 'var(--el-color-success)' },
    { key: 'pending', value: 0, color: 'var(--el-color-warning)' },
    { key: 'locked', value: 2, color: 'var(--el-color-danger)' }
  ]
  const percent = (key: string) => (total.value ? (100 * count(key)) / total.value : 0)
  const donut = computed(() => {
    if (!total.value) return 'var(--el-fill-color)'
    let start = 0
    const stops = statusItems.map(({ key, color }) => {
      const end = start + percent(key)
      const stop = `${color} ${start}% ${end}%`
      start = end
      return stop
    })
    return `conic-gradient(${stops.join(', ')}, var(--el-fill-color) ${start}% 100%)`
  })
  const roleMetrics = computed(() => [
    {
      key: 'total',
      label: text(props.resource === 'role' ? 'roles' : 'groups'),
      count: total.value
    },
    {
      key: 'with-permissions',
      label: text('withPermissions'),
      count: count('with_permissions'),
      filter: true
    },
    {
      key: 'without-permissions',
      label: text('withoutPermissions'),
      count: count('without_permissions'),
      filter: false
    }
  ])
  const actionMetrics = computed(() => [
    { key: 'total', label: text('actionTotal'), count: total.value },
    {
      key: 'groups',
      label: text('businessGroups'),
      count: new Set([
        ...distributionGroups.value.map((group) => group.name),
        ...catalogGroupWords()
      ]).size
    },
    ...['resource', 'menu', 'button'].map((key) => ({
      key,
      label: text(`${key}Configured`),
      count: count(key)
    }))
  ])
  const newUsers = computed(() => summary.value?.trend.reduce((n, day) => n + day.count, 0) ?? 0)
  const maximum = computed(() =>
    Math.max(
      1,
      ...(summary.value?.trend.flatMap((day) => [day.count, day.recent_logged_in_users]) ?? [])
    )
  )
  const groupMaximum = computed(() =>
    Math.max(1, ...(summary.value?.groups.map((group) => group.count) ?? []))
  )
  const distributionGroups = computed(() => {
    // Catalog refreshes can change names without changing the summary's raw keys.
    void catalogGroupWords()
    const mapped = (summary.value?.groups ?? []).map((group) => ({
      ...group,
      label: group.name
        ? props.resource === 'user-group'
          ? group.name
          : catalogLabel('groups', group.name)
        : text('ungrouped')
    }))
    if (props.resource === 'user-group') return mapped
    const labelCounts = new Map<string, number>()
    for (const item of mapped) {
      labelCounts.set(item.label, (labelCounts.get(item.label) ?? 0) + 1)
    }
    return mapped.map((item) =>
      (labelCounts.get(item.label) ?? 0) > 1 && item.name && item.name !== item.label
        ? { ...item, label: `${item.label} (${item.name})` }
        : item
    )
  })
  const groupKey = computed(() => (props.resource === 'role' ? 'groups_all' : 'groups_exact'))
  const groups = computed<string[]>(() => {
    try {
      return JSON.parse(String(props.filters[groupKey.value] ?? '[]'))
    } catch {
      return []
    }
  })
  function metricFilter(key: string, value: string | number | boolean | undefined) {
    if (props.canQuery && key)
      emit('filter', {
        [key]: String(props.filters[key] ?? '') === String(value ?? '') ? undefined : value
      })
  }
  function dayFilter(day: SummaryDay, login: boolean) {
    if (!props.canQuery) return
    const key = login ? 'last_logged_in' : 'created'
    const same = Number(props.filters[`${key}_from`]) === day.from
    emit('filter', {
      [`${key}_from`]: same ? undefined : day.from,
      [`${key}_to`]: same ? undefined : day.to
    })
  }
  function groupFilter(group: { id?: number; name: string }) {
    if (props.resource === 'user-group') {
      if (props.canDetail && group.id) emit('group', group.id)
      return
    }
    if (!props.canQuery) return
    const next = groups.value.includes(group.name)
      ? groups.value.filter((value) => value !== group.name)
      : [...groups.value, group.name]
    emit('filter', { [groupKey.value]: next.length ? JSON.stringify(next) : undefined })
  }
  const showDateTick = (index: number, length: number) => {
    if (length <= 1 || index === 0 || index === length - 1) return true
    const step = days.value >= 30 ? 6 : 2
    const minTailGap = days.value >= 30 ? 4 : 2
    return index % step === 0 && length - 1 - index >= minTailGap
  }
  const trendSkeletonHeights = [34, 62, 48, 78, 52, 86, 40, 68, 58, 74, 44, 82, 50, 64]
  const showWarning = useStatisticsWarning(error)
</script>

<template>
  <section
    v-if="allowed && (!error || showWarning)"
    class="overview"
    data-testid="management-overview"
    :aria-label="text('overview')"
    :aria-busy="loading"
  >
    <ElAlert v-if="error" :title="text('overviewError')" type="warning" :closable="false">
      <ElButton text @click="retry++">{{ text('retry') }}</ElButton>
    </ElAlert>
    <div v-else-if="resource === 'user'" class="overview-grid user-grid">
      <ElCard shadow="never" class="overview-panel status-panel">
        <h2>{{ text('accountStatus') }}</h2>
        <div v-skeleton="loading" class="status-layout">
          <div class="status-donut" :style="{ background: donut }">
            <div class="donut-value">
              <strong data-testid="management-stat-total">{{ total }}</strong>
              <span>{{ text('userTotal') }}</span>
            </div>
          </div>
          <div class="status-legend">
            <button
              v-for="item in statusItems"
              :key="item.key"
              type="button"
              :disabled="loading || !canQuery"
              :aria-label="
                $t('pc.system-insights.filterStatus', { status: $t('system.status.' + item.key) })
              "
              :aria-pressed="String(filters.status ?? '') === String(item.value)"
              :data-testid="'management-status-' + item.key"
              @click="metricFilter('status', item.value)"
            >
              <i :style="{ background: item.color }" />
              <span>{{ $t('system.status.' + item.key) }}</span>
              <strong :data-testid="'management-stat-' + item.key">{{ count(item.key) }}</strong>
              <small>{{ percent(item.key).toFixed(1) }}%</small>
            </button>
          </div>
        </div>
      </ElCard>
      <ElCard shadow="never" class="overview-panel trend-panel">
        <div class="overview-heading">
          <h2>{{ text('userTrend') }}</h2>
          <ElSelect v-model="days" :disabled="loading" :aria-label="text('period')">
            <ElOption
              v-for="value in [14, 30]"
              :key="value"
              :label="$t('pc.system-insights.lastDays', { count: value })"
              :value="value"
            />
          </ElSelect>
        </div>
        <div v-skeleton="loading" class="trend-metrics">
          <div>
            <strong data-testid="management-stat-new-users">{{ newUsers }}</strong>
            <span>{{ text('newUsers') }}</span>
          </div>
          <div>
            <strong data-testid="management-stat-recent-logged-in-users">
              {{ count('recent_logged_in_users') }}
            </strong>
            <span>{{ text('recentLoginUsers') }}</span>
          </div>
        </div>
        <div class="trend-legend">
          <span
            ><i class="trend-new" data-testid="management-legend-new-users" />{{
              text('newUsers')
            }}</span
          >
          <span
            ><i class="trend-login" data-testid="management-legend-recent-logins" />{{
              text('recentLoginUsers')
            }}</span
          >
        </div>
        <div class="trend-chart">
          <div class="trend-axis" aria-hidden="true"
            ><span>{{ maximum }}</span
            ><span>0</span></div
          >
          <div class="trend-viewport">
            <div
              v-if="!summary && loading"
              class="trend-plot trend-plot-skeleton"
              :style="{ '--trend-days': days }"
              aria-hidden="true"
            >
              <div v-for="idx in days" :key="idx" class="trend-day">
                <div class="trend-bars">
                  <span
                    class="trend-bar-placeholder"
                    :style="{ height: trendSkeletonHeights[idx % trendSkeletonHeights.length] + '%' }"
                  />
                  <span
                    class="trend-bar-placeholder"
                    :style="{
                      height: trendSkeletonHeights[(idx + 5) % trendSkeletonHeights.length] + '%'
                    }"
                  />
                </div>
                <span class="trend-date">&nbsp;</span>
              </div>
            </div>
            <div
              v-else
              v-skeleton="loading"
              class="trend-plot"
              :style="{ '--trend-days': summary?.trend.length || days }"
              data-testid="management-user-trend"
            >
              <div v-for="(day, index) in summary?.trend" :key="day.date" class="trend-day">
                <div class="trend-bars">
                  <ElTooltip
                    v-for="login in [false, true]"
                    :key="String(login)"
                    :trigger="['hover', 'focus']"
                    :disabled="loading"
                    :hide-after="0"
                  >
                    <template #content>
                      <div>{{ day.date }}</div>
                      <div>{{ text('newUsers') }}: {{ day.count }}</div>
                      <div>{{ text('recentLoginUsers') }}: {{ day.recent_logged_in_users }}</div>
                    </template>
                    <button
                      type="button"
                      :disabled="loading || !canQuery"
                      :aria-label="
                        $t('pc.system-insights.' + (login ? 'recentLoginDay' : 'newUserDay'), {
                          date: day.date,
                          count: login ? day.recent_logged_in_users : day.count
                        })
                      "
                      :aria-pressed="
                        Number(filters[login ? 'last_logged_in_from' : 'created_from']) === day.from
                      "
                      :data-testid="'management-' + (login ? 'login-' : '') + 'day-' + day.date"
                      @click="dayFilter(day, login)"
                    >
                      <span
                        :class="login ? 'trend-login' : 'trend-new'"
                        :style="{
                          height:
                            (100 * (login ? day.recent_logged_in_users : day.count)) / maximum + '%'
                        }"
                        :data-testid="
                          'management-' + (login ? 'login' : 'new') + '-bar-' + day.date
                        "
                      />
                    </button>
                  </ElTooltip>
                </div>
                <span class="trend-date">
                  {{
                    showDateTick(index, summary?.trend.length ?? 0) ? day.date.slice(5) : ''
                  }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </ElCard>
    </div>
    <div v-else-if="resource === 'role' || resource === 'user-group'" class="overview-grid">
      <ElCard shadow="never" class="overview-panel">
        <h2>{{ text(resource === 'role' ? 'roleDistribution' : 'membersByGroup') }}</h2>
        <div
          v-if="distributionGroups.length"
          v-skeleton="loading"
          class="group-bars"
          data-testid="management-group-distribution"
        >
          <button
            v-for="group in distributionGroups"
            :key="group.id ?? group.name"
            type="button"
            :disabled="loading || (resource === 'user-group' ? !canDetail : !canQuery)"
            :aria-pressed="resource === 'role' ? groups.includes(group.name) : undefined"
            :aria-label="
              $t(
                'pc.system-insights.' +
                  (resource === 'user-group' ? 'groupMembers' : 'selectGroup'),
                {
                  name: group.label,
                  count: group.count
                }
              )
            "
            :data-testid="resource === 'role' ? 'management-role-group' : undefined"
            @click="groupFilter(group)"
          >
            <span :title="group.label">{{ group.label }}</span>
            <span class="group-track"
              ><i :style="{ width: (100 * group.count) / groupMaximum + '%' }"
            /></span>
            <strong>{{ group.count }}</strong>
          </button>
        </div>
        <div v-else-if="loading" class="group-bars group-bars-skeleton" aria-hidden="true">
          <div v-for="idx in 4" :key="idx" class="group-bar-skeleton-row">
            <ElSkeleton animated style="display: contents">
              <template #template>
                <ElSkeletonItem variant="text" style="width: 72%; height: 14px" />
                <ElSkeletonItem variant="rect" style="width: 100%; height: 6px; border-radius: 4px" />
                <ElSkeletonItem variant="text" style="width: 24px; height: 14px; justify-self: end" />
              </template>
            </ElSkeleton>
          </div>
        </div>
        <ElEmpty v-else :description="text('noSummary')" :image-size="42" />
      </ElCard>
      <ElCard shadow="never" class="overview-panel">
        <h2>{{ text(resource === 'role' ? 'roleOverview' : 'groupOverview') }}</h2>
        <div v-skeleton="loading" class="summary-metrics">
          <div v-for="metric in roleMetrics" :key="metric.key">
            <strong :data-testid="'management-stat-' + metric.key">{{ metric.count }}</strong>
            <button
              type="button"
              :disabled="loading || !canQuery"
              :aria-pressed="String(filters.has_permissions ?? '') === String(metric.filter ?? '')"
              :data-testid="'management-' + resource + '-filter-' + metric.key"
              @click="metricFilter('has_permissions', metric.filter)"
            >
              {{ metric.label }}
            </button>
          </div>
          <div v-if="resource === 'user-group'">
            <strong data-testid="management-stat-empty-groups">{{
              count('empty_groups')
            }}</strong>
            <button
              type="button"
              :disabled="loading || !canQuery"
              :aria-pressed="String(filters.has_members) === 'false'"
              data-testid="management-user-group-filter-empty"
              @click="metricFilter('has_members', false)"
            >
              {{ text('withoutMembers') }}
            </button>
          </div>
        </div>
      </ElCard>
    </div>
    <ElCard v-else-if="resource === 'action'" shadow="never" class="overview-panel">
      <div v-skeleton="loading" class="summary-metrics">
        <div v-for="metric in actionMetrics" :key="metric.key">
          <span>{{ metric.label }}</span>
          <strong :data-testid="'management-stat-' + metric.key">{{ metric.count }}</strong>
        </div>
      </div>
    </ElCard>
    <ElCard v-else-if="resource === 'whitelist'" shadow="never" class="overview-panel">
      <div v-skeleton="loading" class="summary-metrics">
        <div
          v-for="item in [
            { key: 'all', label: text('all'), count: total, value: undefined },
            {
              key: 'permission',
              label: $t('system.category.permission'),
              count: count('permission'),
              value: 0
            },
            { key: 'jwt', label: $t('system.category.jwt'), count: count('jwt'), value: 1 }
          ]"
          :key="item.key"
        >
          <strong :data-testid="'management-stat-' + item.key">{{ item.count }}</strong>
          <button
            type="button"
            :aria-pressed="filters.category === item.value"
            :disabled="loading || !canQuery"
            @click="metricFilter('category', item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </ElCard>
  </section>
</template>

<style scoped>
  .overview-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(290px, 1fr);
    gap: 16px;
  }

  .user-grid {
    grid-template-columns: minmax(310px, 1fr) minmax(0, 1.45fr);
  }

  .overview-panel {
    min-width: 0;
  }

  .overview-panel :deep(.el-card__body) {
    height: 100%;
    padding: 18px 20px;
  }

  .overview-panel h2 {
    margin: 0 0 16px;
    font-size: 15px;
    font-weight: 600;
  }

  .status-panel :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .status-layout {
    display: flex;
    flex: 1;
    gap: 24px;
    align-items: center;
    min-height: 180px;
  }

  .status-donut {
    display: grid;
    flex: none;
    place-items: center;
    width: 130px;
    height: 130px;
    border-radius: 50%;
  }

  .donut-value {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 104px;
    height: 104px;
    background: var(--el-bg-color);
    border-radius: 50%;
  }

  .donut-value strong {
    font-size: 29px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .donut-value span {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .status-legend {
    display: grid;
    flex: 1;
    gap: 9px;
    min-width: 0;
  }

  .status-legend button,
  .group-bars button {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    padding: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    text-align: start;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: var(--el-border-radius-base);
  }

  .status-legend button[aria-pressed='true'],
  .group-bars button[aria-pressed='true'],
  .status-legend button:not(:disabled):hover,
  .group-bars button:not(:disabled):hover,
  .summary-metrics button:not(:disabled):hover,
  .summary-metrics button[aria-pressed='true'] {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  .status-legend i,
  .trend-legend i {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .status-legend button > span {
    white-space: nowrap;
  }

  .status-legend strong {
    margin-inline-start: auto;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--el-text-color-primary);
  }

  .status-legend small {
    min-width: 38px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-align: end;
  }

  .overview-heading {
    display: flex;
    gap: 14px;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .overview-heading h2 {
    margin: 0;
  }

  .overview-heading :deep(.el-select) {
    width: 128px;
  }

  .trend-metrics,
  .summary-metrics {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
  }

  .trend-metrics > div,
  .summary-metrics > div {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    min-width: min(88px, 100%);
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .trend-metrics > div + div {
    padding-inline-start: 20px;
    border-inline-start: 1px solid var(--el-border-color);
  }

  .trend-metrics strong,
  .summary-metrics strong {
    font-size: 26px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
  }

  .summary-metrics button {
    padding: 4px 6px;
    margin-inline-start: -6px;
    color: var(--el-text-color-secondary);
    text-align: start;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: var(--el-border-radius-base);
  }

  .overview button:disabled {
    cursor: default;
  }

  .trend-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin-top: 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .trend-legend span {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .trend-new {
    background: var(--el-color-primary);
  }

  .trend-login {
    background: var(--el-color-success);
  }

  .trend-chart {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }

  .trend-axis {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 102px;
    font-size: 10px;
    color: var(--el-text-color-secondary);
  }

  .trend-viewport {
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  .trend-plot {
    display: grid;
    grid-template-columns: repeat(var(--trend-days, 1), minmax(0, 1fr));
    gap: 2px;
    min-height: 130px;
  }

  .trend-bar-placeholder {
    align-self: flex-end;
    width: min(80%, 10px);
    background: var(--el-fill-color-darker, rgba(148, 163, 184, 0.28));
    border-radius: 3px 3px 0 0;
    animation: overview-pulse 1.5s ease-in-out infinite;
  }

  @keyframes overview-pulse {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 0.85;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .trend-bar-placeholder {
      animation: none;
    }
  }

  .trend-day {
    min-width: 0;
    text-align: center;
  }

  .trend-bars {
    display: flex;
    gap: 2px;
    justify-content: center;
    height: 102px;
    border-bottom: 1px solid var(--el-border-color);
  }

  .trend-bars button {
    display: flex;
    flex: 1;
    align-items: flex-end;
    justify-content: center;
    max-width: 24px;
    padding: 0;
    cursor: pointer;
    background: transparent;
    border: 0;
  }

  .trend-bars button[aria-pressed='true'],
  .trend-bars button:hover {
    background: var(--el-fill-color-light);
  }

  .trend-bars span {
    width: min(80%, 12px);
    min-height: 2px;
    border-radius: 3px 3px 0 0;
  }

  .trend-date {
    display: block;
    font-size: 10px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }

  .group-bars {
    display: grid;
    gap: 6px;
    max-height: 200px;
    overflow: auto;
  }

  .group-bars button,
  .group-bar-skeleton-row {
    display: grid;
    grid-template-columns: minmax(105px, 1fr) minmax(40px, 2fr) minmax(24px, auto);
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .group-bar-skeleton-row {
    padding: 6px;
  }

  .group-bars button > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group-track,
  .group-track i {
    display: block;
    height: 6px;
    background: var(--el-fill-color);
    border-radius: 4px;
  }

  .group-track i {
    background: var(--el-color-primary);
  }

  .group-bars strong {
    font-variant-numeric: tabular-nums;
    text-align: end;
  }

  @media (max-width: 1100px) {
    .overview-grid,
    .user-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 420px) {
    .status-layout {
      gap: 10px;
    }

    .status-donut {
      width: 100px;
      height: 100px;
    }

    .donut-value {
      width: 80px;
      height: 80px;
    }
  }
</style>
