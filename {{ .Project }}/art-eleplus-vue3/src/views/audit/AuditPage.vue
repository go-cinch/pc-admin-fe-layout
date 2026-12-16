<script setup lang="ts">
  import { auditOutcome, auditTag } from '@/utils/admin/model'
  import { useStatisticsWarning } from '@/utils/admin/statistics-warning'
  import { computed, ref, useId, watch } from 'vue'
  import { useDebounceFn } from '@vueuse/core'
  import { $t } from '@/locales'
  import { useAudit, type AuditExactField } from './use-audit'
  import { adminDate, type AuditHeatCell, type AuditEvent, type AuditSummary } from '@/utils/admin/model'
  import AuditHeatmap from './AuditHeatmap.vue'
  import AuditTrend from './AuditTrend.vue'
  import AuditDetail from './AuditDetail.vue'
  import AuditPagination from './AuditPagination.vue'
  import ResultToolbar from '@/views/system/components/ResultToolbar.vue'
  const props = defineProps<{ kind: 'login' | 'operation' }>()
  const a = useAudit(props.kind)
  const {
    days,
    q,
    result,
    module,
    sort,
    exact,
    cell,
    heatmapDay,
    dayHeatmap,
    heatmapPlaceholder,
    overview,
    context,
    rows,
    page,
    size,
    total,
    loading,
    overviewLoading,
    scopeLoading,
    error,
    overviewError,
    scopeError,
    selected,
    selectedID,
    detailLoading,
    detailError,
    history,
    canRead,
    canExport,
    canControl,
    hasScope,
    scopeLabel,
    timezone
  } = a
  const text = (key: string, params: Record<string, string | number> = {}) =>
    $t(`pc.audit.${key}`, params)
  const expanded = ref(false),
    view = ref('heat'),
    operationView = ref<'time' | 'module'>('module'),
    level = ref<'day' | 'hour'>('day'),
    exporting = ref(false),
    exportError = ref(false)
  const defaultColumns = props.kind === 'login'
    ? ['operation', 'username', 'status', 'ip', 'user_agent']
    : ['module', 'path', 'operation', 'username', 'status', 'duration_ms']
  const root = ref<HTMLElement>(),
    fullscreen = ref(false),
    tableSize = ref<'small' | 'default' | 'large'>('default'),
    visible = ref([...defaultColumns]),
    bordered = ref(false),
    striped = ref(false)
  watch(
    visible,
    (keys) => {
      a.listFields.value = [
        ...new Set([
          'id',
          'occurred_at',
          ...(props.kind === 'operation'
            ? ['module', 'method', 'path', 'operation']
            : ['operation']),
          ...keys,
          ...(props.kind === 'login' && keys.includes('status') ? ['outcome'] : [])
        ])
      ].join(',')
    },
    { immediate: true, deep: true }
  )
  const fields = computed(() =>
    ['occurred_at', ...visible.value].map((key) => ({ key, title: text(key) }))
  )
  const columnOptions = computed(() => defaultColumns.map((key) => ({ key, title: text(key) })))
  const sortOptions = computed(() => [
    { value: 'newest', label: text('timeFirst') },
    { value: 'failure', label: text('failureFirst') },
    ...(props.kind === 'operation' ? [{ value: 'duration', label: text('byDuration') }] : [])
  ])
  const heatData = computed(() =>
    level.value === 'hour' && heatmapDay.value
      ? (dayHeatmap.value?.heatmap ?? [])
      : overviewLoading.value || (!overview.value && !overviewError.value)
        ? heatmapPlaceholder.value
        : (overview.value?.heatmap ?? [])
  )
  const metricItems = computed(() => {
    const stats = overview.value
    const rate =
      stats && (stats.success ?? 0) + (stats.failed ?? 0) > 0
        ? (stats.success_rate ?? 0).toFixed(1) + '%'
        : '—'
    const summary = [
      { key: props.kind === 'login' ? 'loginEvents' : 'operationCount', value: stats?.total ?? 0 },
      { key: 'successRate', value: rate }
    ]
    return [
      ...summary,
      ...(props.kind === 'login'
        ? [
            { key: 'failed', value: stats?.failed ?? 0 },
            { key: 'uniqueUsers', value: stats?.unique_users ?? 0 },
            { key: 'uniqueIPs', value: stats?.unique_ips ?? 0 }
          ]
        : [
            { key: 'average', value: (stats?.average_ms ?? 0).toFixed(1) + ' ms' },
            { key: 'p95', value: (stats?.p95_ms ?? 0).toFixed(1) + ' ms' },
            { key: 'failed', value: stats?.failed ?? 0 }
          ])
    ]
  })
  const ranks = computed(() => [
    {
      key: 'accounts',
      title: 'failedAccounts',
      icon: 'lucide:user-round',
      field: 'username' as const,
      rows: context.value?.accounts?.filter((entry) => entry.failed > 0) ?? []
    },
    {
      key: 'sources',
      title: 'sourceFocus',
      icon: 'lucide:network',
      field: 'ip' as const,
      rows: context.value?.sources ?? []
    }
  ])
  const operationSummary = computed<AuditSummary | undefined>(() =>
    operationView.value === 'module' ? context.value : overview.value
  )
  function selectModule(value: string) {
    module.value = module.value === value ? '' : value
    void a.applyFilters()
  }
  function selectHeat(value: AuditHeatCell) {
    if (days.value === 30 && level.value === 'day') heatmapDay.value = value
    void a.selectCell(value)
  }
  function changePeriod() {
    level.value = 'day'
    heatmapDay.value = undefined
    a.changePeriod()
  }
  function changeLevel() {
    if (level.value === 'day' && heatmapDay.value) void a.selectCell(heatmapDay.value, false)
  }
  const hoveredHeatCell = ref<AuditHeatCell>()
  let wheelLockedUntil = 0,
    wheelDelta = 0,
    lastWheelAt = 0
  watch(cell, (value) => {
    if (!value) {
      heatmapDay.value = undefined
      hoveredHeatCell.value = undefined
      level.value = 'day'
    }
  })
  async function wheel(event: WheelEvent) {
    if (
      days.value !== 30 ||
      view.value !== 'heat' ||
      overviewLoading.value ||
      overviewError.value ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)
    )
      return
    const target = level.value === 'day' ? hoveredHeatCell.value : undefined
    const day = target ?? heatmapDay.value
    if (!day) return
    const now = performance.now()
    if (now < wheelLockedUntil) {
      event.preventDefault()
      return
    }
    const next = event.deltaY < 0 ? 'hour' : 'day'
    if (next === level.value) return
    event.preventDefault()
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 312 : 1)
    if (now - lastWheelAt > 180 || Math.sign(delta) !== Math.sign(wheelDelta)) wheelDelta = 0
    lastWheelAt = now
    wheelDelta += delta
    if (Math.abs(wheelDelta) < 30) return
    wheelDelta = 0
    wheelLockedUntil = now + 600
    if (next === 'hour') {
      heatmapDay.value = day
      await a.selectCell(day, false)
      if (
        days.value !== 30 ||
        view.value !== 'heat' ||
        heatmapDay.value?.started_at !== day.started_at
      )
        return
      level.value = 'hour'
    } else {
      level.value = 'day'
      changeLevel()
    }
    hoveredHeatCell.value = undefined
  }
  function suggestionItems(query: string, values: typeof a.options.value) {
    const needle = query.trim().toLocaleLowerCase()
    const fields = ['username', 'ip', 'path', 'trace_id'] as const
    const matches = values.flatMap((event) => fields.flatMap((field) => {
      const value = event[field]
      return needle && value?.toLocaleLowerCase().includes(needle) ? [{ value, field }] : []
    }))
    return [
      ...new Map(matches.map((item) => [`${item.field}:${item.value}`, item])).values(),
      ...history.value
        .filter((value) => value.toLocaleLowerCase().includes(needle))
        .map((value) => ({ value, field: 'history' }))
    ]
  }
  function suggest(query: string, callback: (items: Array<Record<string, unknown>>) => void) {
    void a.suggest(query).then((values) => {
      // An older response must never replace suggestions for the current input.
      if (q.value.trim() === query.trim()) callback(suggestionItems(query, values))
    })
  }
  function suggestionLabel(field: string) {
    return field === 'history' ? $t('system.suggestions.history') : text(field)
  }
  const operationSearchActive = ref(false)
  const operationOptionsId = useId()
  const activeOperationOption = ref(-1)
  const operationOptions = computed(() => suggestionItems(q.value, a.options.value))
  const operationOptionsOpen = computed(() => operationSearchActive.value && (operationOptions.value.length > 0 || a.optionsLoading.value))
  const loadOperationOptions = useDebounceFn((query: string) => {
    if (operationSearchActive.value && q.value === query) void a.suggest(query)
  }, 200)
  watch(operationOptions, () => (activeOperationOption.value = -1))
  function showOperationOptions() {
    operationSearchActive.value = true
    void loadOperationOptions(q.value)
  }
  function moveOperationOption(direction: number) {
    operationSearchActive.value = true
    const count = operationOptions.value.length
    if (!count) return
    const next = activeOperationOption.value < 0 && direction < 0 ? count - 1 : activeOperationOption.value + direction
    activeOperationOption.value = (next + count) % count
  }
  function submitOperationSearch(option?: string) {
    if (option !== undefined) q.value = option
    operationSearchActive.value = false
    activeOperationOption.value = -1
    void a.applyFilters()
  }
  function segments(value: string) {
    const needle = q.value.trim()
    if (!needle) return [{ text: value, match: false }]
    const index = value.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase())
    return index < 0
      ? [{ text: value, match: false }]
      : [
          { text: value.slice(0, index), match: false },
          { text: value.slice(index, index + needle.length), match: true },
          { text: value.slice(index + needle.length), match: false }
        ]
  }
  async function download() {
    exporting.value = true
    exportError.value = false
    try {
      const csv = await a.exportEvents()
      if (csv === undefined) return
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })),
        anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `audit-${props.kind}-${adminDate(Date.now(), timezone.timezone).slice(0, 13).replace(' ', '-')}.csv`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch {
      exportError.value = true
    } finally {
      exporting.value = false
    }
  }
  const auditSkeletonRows = computed(() =>
    Array.from({ length: Math.min(size.value || 10, 10) }, (_, index) => ({
      __skeleton: true,
      id: -(index + 1)
    }))
  )
  function isSkeletonRow(row: any): boolean {
    return Boolean(row?.__skeleton)
  }
  function recordRowClass({ row }: { row: AuditEvent }) {
    return !isSkeletonRow(row) && row.id === selectedID.value ? 'selected-audit-row' : ''
  }
  function selectRecord(row: AuditEvent) {
    if (!loading.value && !isSkeletonRow(row) && canControl('view-detail')) void a.detail(row.id)
  }
  function toggleFailures() {
    result.value = result.value === 'failure' ? '' : 'failure'
    void a.applyFilters()
  }
  function follow(field: AuditExactField, value: string) {
    expanded.value = false
    a.related(field, value)
  }
  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await root.value?.requestFullscreen()
      fullscreen.value = true
    } else {
      await document.exitFullscreen()
      fullscreen.value = false
    }
  }
  function formatUserAgent(ua: string | undefined): string {
    if (!ua) return '—'
    const browser =
      ua.match(/Edg\/([\d.]+)/)?.[0] ||
      ua.match(/HeadlessChrome\/([\d.]+)/)?.[0] ||
      ua.match(/Chrome\/([\d.]+)/)?.[0] ||
      ua.match(/Firefox\/([\d.]+)/)?.[0] ||
      (ua.includes('Safari/') && !ua.includes('Chrome') ? 'Safari' : '')
    const os = /Mac OS X|Macintosh/i.test(ua)
      ? 'macOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Linux/i.test(ua)
          ? 'Linux'
          : /Android/i.test(ua)
            ? 'Android'
            : /iPhone|iPad/i.test(ua)
              ? 'iOS'
              : ''
    if (browser && os) return `${browser.replace(/\/[\d.]+/, '')} / ${os}`
    if (browser) return browser.replace(/\/[\d.]+/, '')
    return ua
  }
  function formatModule(name: string | undefined): string {
    if (!name) return '—'
    const key = `pc.audit.modules.${name}`
    const translated = $t(key)
    return translated === key ? name : translated
  }
  function formatOperation(name: string | undefined): string {
    if (!name) return '—'
    const key = `pc.audit.operationTypes.${name}`
    const translated = $t(key)
    return translated === key ? name.replace(/[_-]+/g, ' ') : translated
  }
  const showOverviewWarning = useStatisticsWarning(overviewError)
  const showScopeWarning = useStatisticsWarning(scopeError)
</script>
<template>
  <div ref="root" class="audit-page" :class="{ fullscreen }" data-testid="audit-page">
    <header class="audit-page-toolbar">
      <ElSelect
        v-model="days"
        :aria-label="text('period')"
        class="audit-period"
        data-testid="audit-period"
        @change="changePeriod"
      >
        <ElOption v-for="value in [1, 7, 30]" :key="value" :value="value" :label="text(`period${value}`)" />
      </ElSelect>
      <ElButton
        v-if="canRead && canExport"
        :loading="exporting"
        :aria-busy="exporting"
        :disabled="loading || error || total === 0"
        @click="download"
      >
        <template #icon><ArtSvgIcon icon="lucide:download" /></template>
        {{ text('export') }}
      </ElButton>
    </header>
    <ElAlert v-if="!canRead" :title="text('noAccess')" type="warning" :closable="false" />
    <template v-else>
      <ElAlert
          v-if="showOverviewWarning"
          :title="text('loadError')"
          type="error"
          :closable="false"
      >
        <ElButton @click="a.refresh()">{{ text('retry') }}</ElButton>
      </ElAlert>
      <ElCard shadow="never" class="audit-ribbon">
        <div
          v-skeleton="overviewLoading"
          data-testid="audit-metrics"
          class="audit-metrics"
          :aria-busy="overviewLoading"
        >
          <div v-for="metric in metricItems" :key="metric.key" data-testid="audit-metric">
            <span>{{ text(metric.key) }}</span>
            <ElButton
              v-if="metric.key === 'failed'"
              class="audit-failure-filter"
              data-testid="audit-failure-filter"
              link
              type="danger"
              :aria-label="text('failed')"
              :aria-pressed="result === 'failure'"
              :disabled="overviewLoading || !overview"
              @click="toggleFailures"
            >
              <strong>{{ overviewError ? '—' : metric.value }}</strong>
            </ElButton>
            <strong v-else>{{ overviewError ? '—' : metric.value }}</strong>
            <div
              v-if="metric.key === 'successRate'"
              class="success-rate"
              :style="{ visibility: overviewLoading || !overview ? 'hidden' : undefined }"
            >
              <div :style="{ width: `${overview?.success_rate ?? 0}%` }" />
            </div>
          </div>
        </div>
      </ElCard>
      <div v-if="kind === 'login'" class="audit-visuals" data-testid="login-activity"
        ><ElCard shadow="never" class="audit-login-activity"
          ><div class="section-heading"
            ><h3>{{ text('loginActivity') }}</h3
            ><div class="view-controls"
              ><ElRadioGroup v-if="kind === 'login'" v-model="view" size="small"
                ><ElRadioButton value="heat">{{ text('heatView') }}</ElRadioButton
                ><ElRadioButton value="trend">{{ text('trendView') }}</ElRadioButton></ElRadioGroup
              ><ElRadioGroup
                v-if="days === 30 && heatmapDay && view === 'heat'"
                v-model="level"
                size="small"
                :aria-label="text('heatmapLevel')"
                @change="changeLevel"
                ><ElRadioButton value="day">{{ text('dayView') }}</ElRadioButton
                ><ElRadioButton value="hour">{{ text('hourView') }}</ElRadioButton></ElRadioGroup
              ></div
            ></div
          ><div
            v-if="overviewLoading && !(kind === 'login' && view === 'heat')"
            class="visual-skeleton"
            aria-hidden="true"
          >
            <div class="visual-skeleton-bars">
              <span
                v-for="(height, idx) in [32, 58, 44, 76, 52, 84, 62, 72, 40, 68, 54, 80]"
                :key="idx"
                :style="{ height: `${height}%` }"
              />
            </div>
            <div class="visual-skeleton-axis">
              <span v-for="idx in 6" :key="idx" />
            </div>
          </div><div
            v-else-if="kind === 'login' && view === 'heat'"
            class="audit-heatmap-stage"
            @wheel="wheel"
            ><AuditHeatmap
              :data="heatData"
              :days="days"
              :selected="cell"
              :drill-day="level === 'hour' ? heatmapDay : undefined"
              :result="result"
              :loading="!overviewError && (overviewLoading || (level === 'hour' && scopeLoading))"
              @select="selectHeat"
              @hover="(value) => (hoveredHeatCell = value)" /></div
          ><AuditTrend
            v-else
            :summary="overview"
            :result="result"
            :timezone="timezone.timezone"
            @scope="a.selectInterval"
        /></ElCard>
        <ElCard shadow="never" data-testid="period-insight" :aria-label="text('insight')"
          ><div class="insight-heading">
            <h3>{{ text('insight') }}</h3>
            <ElTag v-if="hasScope" size="small">{{ text('selectedPeriod') }}</ElTag>
          </div>
          <div class="scope-title" data-testid="insight-period"
            ><template v-if="hasScope"
              ><span>{{
                adminDate(
                  a.scope.value?.from ?? cell?.started_at ?? a.interval.value?.from,
                  timezone.timezone
                )
              }}</span
              ><span>—</span
              ><span>{{
                adminDate(
                  a.scope.value?.to ?? cell?.ended_at ?? a.interval.value?.to,
                  timezone.timezone
                )
              }}</span
              ></template
            ><span v-else>{{ text(`period${days}`) }}</span></div
          ><ElAlert
            v-if="showScopeWarning"
            :title="text('loadError')"
            type="error"
            :closable="false"
          ><ElButton size="small" @click="a.loadScope()">{{ text('retry') }}</ElButton></ElAlert>
          <div v-skeleton="scopeLoading || overviewLoading" class="insight-counts">
            <div>
              <span>{{ text('loginEvents') }}</span>
              <strong>{{ context?.total ?? 0 }}</strong>
            </div>
            <div>
              <span>{{ text('failed') }}</span>
              <strong :class="{ 'insight-failed': context?.failed }">{{ context?.failed ?? 0 }}</strong>
            </div>
          </div>
          <section v-for="rank in ranks" :key="rank.key" class="rank-section"
            ><h4>
              <ArtSvgIcon :icon="rank.icon" aria-hidden="true" />
              <span>{{ text(rank.title) }}</span>
              <small>{{ text('topEntries', { count: 10 }) }}</small>
            </h4
            ><div v-skeleton="scopeLoading && rank.rows.length > 0" class="rank-list"
              ><template v-if="scopeLoading && !rank.rows.length">
                <div v-for="idx in 4" :key="idx" class="rank-skeleton-row" aria-hidden="true">
                  <ElSkeleton animated style="display: contents">
                    <template #template>
                      <ElSkeletonItem variant="text" style="width: 68%; height: 13px" />
                      <ElSkeletonItem variant="text" style="width: 24px; height: 13px" />
                    </template>
                  </ElSkeleton>
                </div>
              </template
              ><template v-else
                ><button
                  v-for="entry in rank.rows.slice(0, 10)"
                  :key="entry.name"
                  type="button"
                  :aria-pressed="exact[rank.field] === entry.name"
                  @click="a.related(rank.field, entry.name, true)"
                  ><span>{{ entry.name || text('anonymous') }}</span
                  ><b>{{ rank.key === 'accounts' ? entry.failed : entry.total }}</b></button
                ><p v-if="!rank.rows.length">{{
                  text(rank.key === 'accounts' ? 'noFailures' : 'empty')
                }}</p></template
              ></div
            ></section
          ></ElCard
        ></div>
      <ElCard v-else shadow="never" data-testid="operation-activity">
        <div class="section-heading">
          <h3>{{ text('operationActivity') }}</h3>
          <div class="view-controls">
            <span class="audit-series-key">
              <template v-if="result !== 'failure'"><i></i>{{ text('success') }}</template>
              <template v-if="result !== 'success'"><i class="series-failure"></i>{{ text('failure') }}</template>
            </span>
            <ElRadioGroup v-model="operationView" size="small">
              <ElRadioButton value="time">{{ text('timeDistribution') }}</ElRadioButton>
              <ElRadioButton value="module">{{ text('moduleDistribution') }}</ElRadioButton>
            </ElRadioGroup>
          </div>
        </div>
        <ElAlert v-if="operationView === 'module' && showScopeWarning" type="error" :title="text('loadError')" :closable="false">
          <ElButton @click="a.loadScope()">{{ text('retry') }}</ElButton>
        </ElAlert>
        <AuditTrend
          v-else
          :key="operationView"
          :loading="overviewLoading || (operationView === 'module' && scopeLoading)"
          :summary="operationSummary"
          :result="result"
          :timezone="timezone.timezone"
          :mode="operationView"
          @scope="a.selectInterval"
          @module="selectModule"
        />
      </ElCard>
      <ElCard shadow="never" class="audit-search-card" data-testid="audit-search-region"
        ><div v-if="hasScope || Object.keys(exact).length" data-testid="audit-active-filters" class="filter-tags"
          ><ElTag v-if="hasScope" closable @close="a.clearScope()">{{ scopeLabel }}</ElTag>
          <ElTag v-for="(value, key) in exact" :key="key" closable @close="a.removeExact(key)"
            >{{ text(key) }}: {{ value }}</ElTag></div
        ><ElForm data-testid="audit-search-form" class="audit-filters" inline @submit.prevent="a.applyFilters()"
          ><ElFormItem :label="text('search')">
            <div v-if="kind === 'operation'" class="audit-search operation-search">
              <ElInput
                v-model="q"
                container-role="combobox"
                :aria-label="text('search')"
                :placeholder="text('searchHint')"
                aria-autocomplete="list"
                :aria-expanded="operationOptionsOpen"
                :aria-controls="operationOptionsOpen ? operationOptionsId : undefined"
                :aria-activedescendant="operationOptionsOpen && activeOperationOption >= 0 ? `${operationOptionsId}-${activeOperationOption}` : undefined"
                autocomplete="off"
                clearable
                @focus="showOperationOptions"
                @input="showOperationOptions"
                @click="showOperationOptions"
                @blur="operationSearchActive = false; a.searchSoon()"
                @keydown.down.prevent="moveOperationOption(1)"
                @keydown.up.prevent="moveOperationOption(-1)"
                @keydown.esc.stop="operationSearchActive = false"
                @keydown.enter.prevent="submitOperationSearch(operationOptionsOpen ? operationOptions[activeOperationOption]?.value : undefined)"
              >
                <template #prefix><ArtSvgIcon icon="lucide:search" /></template>
              </ElInput>
              <div v-if="operationOptionsOpen" :id="operationOptionsId" role="listbox" :aria-label="text('search')" class="operation-search-options">
                <ElSkeleton v-if="a.optionsLoading.value" :rows="2" animated />
                <button
                  v-for="(item, index) in operationOptions"
                  :id="`${operationOptionsId}-${index}`"
                  :key="`${item.field}:${item.value}`"
                  type="button"
                  role="option"
                  :data-testid="item.field === 'history' ? 'search-history-option' : 'search-backend-result'"
                  :aria-selected="index === activeOperationOption"
                  tabindex="-1"
                  @mousedown.prevent
                  @click="submitOperationSearch(item.value)"
                >
                  <span class="suggestion-label">{{ suggestionLabel(item.field) }}: </span>
                  <span v-for="(segment, i) in segments(item.value)" :key="i" :class="{ match: segment.match }">{{ segment.text }}</span>
                </button>
              </div>
            </div>
            <ElAutocomplete
              v-else
              v-model="q"
              :aria-label="text('search')"
              :placeholder="text('searchHint')"
              :fetch-suggestions="suggest"
              :debounce="200"
              clearable
              class="audit-search"
              @clear="
                () => {
                  void a.suggest('')
                }
              "
              @blur="a.searchSoon"
              @select="a.applyFilters()"
              @keyup.enter="a.applyFilters()"
              ><template #prefix><ArtSvgIcon icon="lucide:search" /></template
              ><template #default="{ item }">
                <span :data-testid="item.field === 'history' ? 'search-history-option' : 'search-backend-result'">
                  <span class="suggestion-label">{{ suggestionLabel(item.field) }}: </span>
                  <span
                    v-for="(segment, index) in segments(item.value)"
                    :key="index"
                    :class="{ match: segment.match }"
                  >{{ segment.text }}</span>
                </span>
              </template
              ></ElAutocomplete
            ></ElFormItem
          ><ElFormItem v-if="kind === 'operation'" :label="text('module')"
            ><ElSelect
              v-model="module"
              :empty-values="[null, undefined]"
              :aria-label="text('module')"
              class="audit-select"
              @change="a.applyFilters()"
              ><ElOption
                v-for="value in [
                  '',
                  'auth',
                  'user',
                  'role',
                  'action',
                  'user-group',
                  'dictionary',
                  'whitelist',
                  'msg',
                  'session'
                ]"
                :key="value"
                :value="value"
                :label="
                  value ? text(`modules.${value}`) : text('allModules')
                " /></ElSelect></ElFormItem
          ><ElFormItem :label="text('status')"
            ><ElSelect
              v-model="result"
              :empty-values="[null, undefined]"
              :id="`audit-${kind}-result`"
              :aria-label="text('status')"
              class="audit-select"
              @change="a.applyFilters()"
              ><ElOption
                v-for="value in ['', 'success', 'failure']"
                :key="value"
                :value="value"
                :label="text(value || 'all')" /></ElSelect></ElFormItem
          ><ElFormItem
            v-if="canControl('reset-query') || canControl('query')"
            class="audit-filter-actions"
          >
            <ElButton v-if="canControl('reset-query')" @click="a.reset()">{{ text('reset') }}</ElButton>
            <ElButton v-if="canControl('query')" type="primary" :loading="loading" :aria-busy="loading" native-type="submit">
              {{ text('search') }}
            </ElButton>
          </ElFormItem
          ></ElForm
        ></ElCard
      >
      <div class="audit-results">
      <ElCard shadow="never" data-testid="audit-records"
        ><h3 class="audit-record-title">{{ text(kind === 'login' ? 'loginRecords' : 'operationRecords') }}</h3>
          <div class="audit-record-order"
            ><ElSegmented
              v-model="sort"
              :options="sortOptions"
              :aria-label="text('recordOrder')"
              :disabled="loading"
              @change="a.loadRecords(true)"
            />
            <ResultToolbar
              v-model:size="tableSize"
              v-model:visible="visible"
              v-model:bordered="bordered"
              v-model:striped="striped"
              :columns="columnOptions"
              :fullscreen="fullscreen"
              :can-refresh="canControl('refresh')"
              :loading="loading || overviewLoading"
              @refresh="a.refresh()"
              @fullscreen="toggleFullscreen" /></div
        ><ElAlert
          v-if="error || exportError"
          :title="text(exportError ? 'exportError' : 'loadError')"
          type="error"
          :closable="false"
          role="status"
          ><ElButton @click="exportError ? download() : a.loadRecords()">{{ text('retry') }}</ElButton></ElAlert
        ><div v-skeleton="loading && rows.length > 0" class="audit-table" :aria-busy="loading"
            ><ElTable
              data-testid="audit-record-table"
              :data="loading && !rows.length ? auditSkeletonRows : rows"
              :height="660"
              :size="tableSize"
              :border="bordered"
              :stripe="striped"
              :row-class-name="recordRowClass"
              highlight-current-row
              @row-click="selectRecord"
              ><ElTableColumn
                v-for="field in fields"
                :key="field.key"
                :prop="field.key"
                :label="field.title"
                :min-width="
                  field.key === 'path'
                    ? 220
                    : field.key === 'occurred_at'
                      ? 176
                      : field.key === 'user_agent'
                        ? 180
                        : field.key === 'status'
                          ? 110
                          : field.key === 'duration_ms'
                            ? 100
                            : 120
                "
                ><template #default="{ row }"
                  ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                    <template #template>
                      <ElSkeletonItem
                        v-if="field.key === 'status'"
                        variant="rect"
                        style="width: 58px; height: 22px; border-radius: 4px"
                      />
                      <ElSkeletonItem
                        v-else-if="field.key === 'occurred_at'"
                        variant="text"
                        style="width: 136px; height: 14px"
                      />
                      <ElSkeletonItem
                        v-else-if="field.key === 'duration_ms'"
                        variant="text"
                        style="width: 52px; height: 14px"
                      />
                      <ElSkeletonItem v-else variant="text" style="width: 76%; height: 14px" />
                    </template>
                  </ElSkeleton
                  ><template v-else-if="field.key === 'occurred_at'">
                    <button
                      type="button"
                      class="audit-record-open"
                      :aria-label="text('openEvent', { id: row.id })"
                      :aria-pressed="row.id === selectedID"
                      :disabled="loading || !canControl('view-detail')"
                      @click.stop="selectRecord(row)"
                    >
                      <time class="audit-cell-time">{{ adminDate(row.occurred_at, timezone.timezone) }}</time>
                    </button>
                  </template
                  ><ElTag
                    v-else-if="field.key === 'status'"
                    class="audit-cell-status"
                    :type="auditTag[auditOutcome(row)]"
                    >{{ text(auditOutcome(row)) }}</ElTag
                  ><span
                    v-else-if="field.key === 'duration_ms'"
                    class="audit-cell-duration"
                    >{{ row[field.key] != null ? `${row[field.key]} ms` : '—' }}</span
                  ><span
                    v-else-if="field.key === 'user_agent'"
                    class="audit-cell-ua"
                    :title="row[field.key] || undefined"
                    >{{ formatUserAgent(row[field.key]) }}</span
                  ><span
                    v-else-if="field.key === 'module'"
                    >{{ formatModule(row[field.key]) }}</span
                  ><span
                    v-else-if="field.key === 'operation'"
                    >{{ formatOperation(row[field.key]) }}</span
                  ><span v-else>{{ row[field.key] ?? '—' }}</span></template
                ></ElTableColumn
              ><template #empty><ElEmpty :description="text('empty')" :image-size="56" /></template
              ></ElTable
            ><AuditPagination v-model:page="page" v-model:size="size" :total="total" @change="a.loadRecords()" />
          </div></ElCard
          ><aside class="detail-pane" :aria-label="text('eventDetail')" tabindex="0"
            ><AuditDetail
              :event="selected"
              :loading="detailLoading"
              :error="detailError"
              @close="a.closeDetail()"
              @expand="expanded = true"
              @retry="selectedID && a.detail(selectedID)"
              @related="follow" /></aside></div>
      <ElDrawer v-model="expanded" :title="text('eventDetail')" :with-header="false" size="min(580px,100vw)"
        ><AuditDetail
          :event="selected"
          :loading="detailLoading"
          :error="detailError"
          expanded
          @close="expanded = false"
          @retry="selectedID && a.detail(selectedID)"
          @related="follow" /></ElDrawer></template
  ></div>
</template>
<style scoped>
  .audit-table :deep(.selected-audit-row td.el-table__cell) {
    background: var(--el-color-primary-light-9);
  }
  .audit-page {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .audit-page.fullscreen {
    height: 100vh;
    overflow: auto;
    padding: 20px;
    background: var(--el-bg-color-page);
  }
  .audit-page h2,
  .audit-page h3,
  .audit-page h4 {
    font-weight: 600;
  }
  .audit-page-toolbar,
  .audit-record-order {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .audit-page-toolbar {
    justify-content: flex-end;
  }
  .audit-period {
    width: 145px;
  }
  .audit-record-open {
    padding: 0;
    color: inherit;
    font: inherit;
    text-align: start;
    background: none;
    border: 0;
  }
  .audit-record-open:not(:disabled) {
    cursor: pointer;
  }
  .audit-record-open:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
  .audit-record-title,
  .audit-record-order {
    margin-bottom: 12px;
  }
  .section-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }
  .view-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .audit-series-key {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .audit-series-key i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--art-heatmap-primary, var(--el-color-primary));
  }
  .audit-series-key .series-failure {
    background: var(--el-color-danger);
  }
  .audit-metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  }
  .audit-metrics > div {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    min-height: 76px;
    padding: 0 20px;
  }
  .audit-metrics > div + div {
    border-inline-start: 1px solid var(--el-border-color);
  }
  .audit-metrics > div > span {
    display: block;
    font-size: 13px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
  .audit-metrics > div > strong,
  .audit-metrics .audit-failure-filter {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    height: 34px;
    line-height: 34px;
    padding: 0;
    margin-top: 8px;
    font-size: 26px;
    font-variant-numeric: tabular-nums;
  }
  .audit-metrics .audit-failure-filter strong {
    font-size: 26px;
    line-height: 34px;
  }
  .audit-metrics .audit-failure-filter:hover,
  .audit-metrics .audit-failure-filter[aria-pressed='true'] {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .success-rate {
    height: 3px;
    overflow: hidden;
    background: var(--el-color-danger);
    border-radius: 4px;
    margin-top: 6px;
  }
  .success-rate > div {
    height: 100%;
    background: var(--art-heatmap-primary, var(--el-color-primary));
  }
  .audit-visuals {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 16px;
  }
  .audit-login-activity,
  .audit-login-activity :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }
  .audit-login-activity :deep(.el-card__body),
  .audit-heatmap-stage {
    flex: 1;
    min-height: 0;
  }
  .audit-heatmap-stage {
    display: grid;
    min-height: 312px;
  }
  .visual-skeleton {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 280px;
    padding: 20px;
  }
  .visual-skeleton-bars {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-items: end;
    gap: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .visual-skeleton-bars span,
  .visual-skeleton-axis span {
    display: block;
    background: var(--el-fill-color-darker, rgba(148, 163, 184, 0.28));
    border-radius: 4px 4px 0 0;
    animation: audit-skeleton-pulse 1.5s ease-in-out infinite;
  }
  .visual-skeleton-axis {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 16px;
  }
  .visual-skeleton-axis span {
    height: 10px;
    border-radius: 4px;
  }
  .rank-skeleton-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 24px;
    padding: 4px 3px;
  }
  @keyframes audit-skeleton-pulse {
    0%,
    100% {
      opacity: 0.4;
    }
    50% {
      opacity: 0.85;
    }
  }
  .scope-title {
    display: grid;
    align-content: start;
    min-height: 56px;
    margin: 12px 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .insight-heading,
  .rank-section h4 {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .insight-heading {
    justify-content: space-between;
  }
  .rank-section h4 small {
    margin-inline-start: auto;
    font-weight: 400;
    color: var(--el-text-color-secondary);
  }
  .insight-counts {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    padding: 12px 0 16px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color);
  }
  .insight-counts span {
    display: block;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .insight-counts strong {
    font-size: 24px;
    font-variant-numeric: tabular-nums;
  }
  .insight-failed {
    color: var(--el-color-danger);
  }
  .rank-section h4 {
    margin-bottom: 8px;
    font-size: 13px;
  }
  .rank-list {
    height: 132px;
    overflow: auto;
    margin-bottom: 18px;
    scrollbar-width: thin;
  }
  .rank-list button {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 24px;
    padding: 3px;
    border: 0;
    background: transparent;
    color: var(--el-text-color-primary);
    text-align: start;
    font-size: 12px;
    cursor: pointer;
  }
  .rank-list button span {
    overflow-wrap: anywhere;
  }
  .rank-list button[aria-pressed='true'] {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  .rank-list p {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    padding: 12px 0;
  }
  .filter-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  .audit-search,
  .audit-filters :deep(.audit-search.el-autocomplete) {
    width: 360px !important;
    max-width: 100%;
  }
  .audit-search-card {
    overflow: visible;
  }
  .audit-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 24px;
  }
  .audit-filters :deep(.el-form-item) {
    margin: 0;
  }
  .audit-filters .audit-filter-actions {
    margin-inline-start: auto;
  }
  .operation-search {
    position: relative;
  }
  .operation-search-options {
    position: absolute;
    top: calc(100% + 4px);
    z-index: 20;
    width: 100%;
    max-height: 240px;
    overflow: auto;
    padding: 4px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    box-shadow: var(--el-box-shadow-light);
  }
  .operation-search-options button {
    display: block;
    width: 100%;
    padding: 5px 8px;
    color: var(--el-text-color-primary);
    text-align: start;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .operation-search-options button:hover,
  .operation-search-options button[aria-selected='true'] {
    background: var(--el-fill-color-light);
  }
  .audit-select {
    width: 150px;
  }
  .audit-select :deep(.el-select__placeholder) {
    pointer-events: none;
  }
  .suggestion-label {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .match {
    color: var(--el-color-danger);
    font-weight: 600;
  }
  .audit-results {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 14px;
  }
  .audit-table {
    min-width: 0;
  }
  .audit-cell-time,
  .audit-cell-duration,
  .audit-cell-status {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .audit-cell-ua {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .audit-table .el-pagination {
    margin-top: 16px;
    flex-wrap: wrap;
    gap: 8px;
  }
  .detail-pane {
    min-width: 0;
    min-height: 0;
    overflow: auto;
    overscroll-behavior-y: contain;
    contain: size;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    padding: 16px;
  }
  @media (max-width: 1100px) {
    .audit-visuals {
      grid-template-columns: 1fr;
    }
    .audit-results {
      grid-template-columns: 1fr;
    }
    .detail-pane {
      height: 480px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    * {
      transition: none !important;
      animation: none !important;
    }
  }
</style>
