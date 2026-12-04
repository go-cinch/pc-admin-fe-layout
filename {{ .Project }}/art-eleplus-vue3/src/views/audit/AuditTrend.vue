<script setup lang="ts">
  import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
  import * as echarts from 'echarts'
  import { $t } from '@/locales'
  import { adminDate, type AuditSummary } from '@/utils/admin/model'
  const props = defineProps<{
    summary?: AuditSummary
    result: string
    timezone: string
    mode?: 'time' | 'module'
    loading?: boolean
  }>()
  const emit = defineEmits<{ scope: [number, number]; module: [string] }>()
  const root = ref<HTMLElement>()
  let chart: echarts.ECharts | undefined
  let observer: ResizeObserver | undefined
  let themeObserver: MutationObserver | undefined
  function operationOption(style: CSSStyleDeclaration, primary: string, failure: string): echarts.EChartsOption {
    const byModule = props.mode === 'module'
    const modules = props.summary?.modules ?? []
    const points = props.summary?.trend ?? []
    const labelColor = style.getPropertyValue('--el-text-color-regular').trim()
    return {
      color: props.result === 'failure' ? [failure] : [primary, failure],
      tooltip: { trigger: 'axis' },
      grid: { top: 12, bottom: 48, left: 42, right: 18 },
      xAxis: {
        type: 'category',
        data: byModule
          ? modules.map(({ name }) => $t(`pc.audit.modules.${name}`))
          : points.map(({ at }) => adminDate(at, props.timezone).slice(5, 16)),
        axisLabel: { color: labelColor, hideOverlap: true }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: labelColor },
        splitLine: { lineStyle: { color: style.getPropertyValue('--el-border-color-lighter') } }
      },
      dataZoom: byModule ? [] : [{ type: 'slider', bottom: 3, height: 14 }, { type: 'inside' }],
      series: [
        ...(props.result === 'failure' ? [] : [{
          type: 'bar' as const,
          stack: 'events',
          name: $t('pc.audit.success'),
          data: byModule ? modules.map((entry) => entry.total - entry.failed) : points.map((point) => point.success)
        }]),
        ...(props.result === 'success' ? [] : [{
          type: 'bar' as const,
          stack: 'events',
          name: $t('pc.audit.failure'),
          data: byModule ? modules.map((entry) => entry.failed) : points.map((point) => point.failure)
        }])
      ]
    }
  }
  function draw() {
    if (!chart) return
    const style = getComputedStyle(document.documentElement),
      points = props.summary?.trend ?? []
    const primary = style.getPropertyValue('--el-color-primary').trim(),
      failure = style.getPropertyValue('--el-color-danger').trim()
    if (props.mode) {
      chart.setOption(operationOption(style, primary, failure), { notMerge: true })
      return
    }
    chart.setOption(
      {
        color: props.result === 'failure' ? [failure] : [primary, failure],
        tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => String(value) },
        legend: {
          show: true,
          top: 0,
          textStyle: { color: style.getPropertyValue('--el-text-color-secondary') }
        },
        grid: { top: 38, bottom: 74, left: 48, right: 20 },
        xAxis: {
          type: 'time',
          axisLabel: { color:style.getPropertyValue('--el-text-color-regular'),formatter: (value: number) => adminDate(value, props.timezone).slice(5, 16) }
        },
        yAxis: { type:'value',minInterval:1,axisLabel:{color:style.getPropertyValue('--el-text-color-regular')},splitLine:{lineStyle:{color:style.getPropertyValue('--el-border-color-lighter')}} },
        dataZoom: [{ type: 'slider', bottom: 8, height: 18, handleSize:'90%',textStyle:{color:style.getPropertyValue('--el-text-color-regular')} }, { type: 'inside' }],
        series: [
          ...(props.result !== 'failure'
            ? [
                {
                  name: $t('pc.audit.success'),
                  type: 'line',
                  smooth: true,
                  areaStyle: { opacity: 0.12 },
                  data: points.map((point) => [point.at, point.success])
                }
              ]
            : []),
          ...(props.result !== 'success'
            ? [
                {
                  name: $t('pc.audit.failure'),
                  type: 'line',
                  smooth: true,
                  areaStyle: { opacity: 0.12 },
                  data: points.map((point) => [point.at, point.failure])
                }
              ]
            : [])
        ]
      },
      { notMerge: true }
    )
  }
  onMounted(() => {
    if (!root.value) return
    chart = echarts.init(root.value)
    draw()
    observer = new ResizeObserver(() => chart?.resize())
    observer.observe(root.value)
    themeObserver = new MutationObserver(draw)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme']
    })
    chart.on('click', (event) => {
      if (props.loading) return
      if (props.mode === 'module') {
        const entry = props.summary?.modules?.[event.dataIndex]
        if (entry) emit('module', entry.name)
        return
      }
      const point = props.summary?.trend?.[event.dataIndex]
      if (point) {
        const end = (point as typeof point & { ended_at?: number }).ended_at
        emit('scope', Math.max(props.summary?.from ?? point.at, point.at), end ?? point.at + (props.summary?.bucket_ms ?? 3600000))
      }
    })
    chart.on('datazoom', () => {
      if (props.loading) return
      const zoom = (
          chart?.getOption().dataZoom as Array<{ start: number; end: number }> | undefined
        )?.[0],
        points = props.summary?.trend ?? []
      if (!zoom || !points.length) return
      const first = points[Math.floor((zoom.start * (points.length - 1)) / 100)],
        last = points[Math.ceil((zoom.end * (points.length - 1)) / 100)]
      if (first && last) emit('scope', first.at, last.at + (props.summary?.bucket_ms ?? 3600000))
    })
  })
  watch(() => [props.summary, props.result, props.timezone, props.mode], draw, { deep: true })
  onBeforeUnmount(() => {
    themeObserver?.disconnect()
    observer?.disconnect()
    chart?.dispose()
  })
</script>
<template>
  <div
    ref="root"
    v-loading="Boolean(loading)"
    class="audit-trend"
    :class="{ 'operation-trend': mode, 'module-trend': mode === 'module' }"
    data-testid="audit-trend"
    role="img"
    :aria-busy="loading"
    :aria-label="$t(mode ? 'pc.audit.operationActivity' : 'pc.audit.trend')"
  />
</template>
<style scoped>
  .audit-trend {
    width: 100%;
    height: 280px;
  }
  .operation-trend {
    height: 192px;
  }
  .module-trend {
    height: 175px;
  }
  .audit-trend :deep(.el-loading-mask) {
    pointer-events: none;
  }
</style>
