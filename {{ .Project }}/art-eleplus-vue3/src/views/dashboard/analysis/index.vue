<script setup lang="ts">
  import { $t } from '@/locales'

  defineOptions({ name: 'Analysis' })

  const chartTab = ref('trends')
  const text = (key: string, params: Record<string, string | number> = {}) =>
    $t(`dashboardContent.overview.${key}`, params)
  const metrics = [
    {
      title: 'users',
      totalTitle: 'totalUsers',
      value: 2_000,
      total: 120_000,
      icon: 'lucide:credit-card'
    },
    {
      title: 'visits',
      totalTitle: 'totalVisits',
      value: 20_000,
      total: 500_000,
      icon: 'lucide:cake'
    },
    {
      title: 'downloads',
      totalTitle: 'totalDownloads',
      value: 8_000,
      total: 120_000,
      icon: 'lucide:download'
    },
    { title: 'usage', totalTitle: 'totalUsage', value: 5_000, total: 50_000, icon: 'lucide:bell' }
  ]
  const hourlyLabels = Array.from({ length: 18 }, (_, hour) => `${hour + 6}:00`)
  const months = computed(() =>
    Array.from({ length: 12 }, (_, month) => text('month', { month: month + 1 }))
  )
  const trends = computed(() => [
    {
      name: text('visits'),
      data: [
        111, 2000, 6000, 16000, 33333, 55555, 64000, 33333, 18000, 36000, 70000, 42444, 23222,
        13000, 8000, 4000, 1200, 333
      ],
      showAreaColor: true
    },
    {
      name: text('trend'),
      data: [
        33, 66, 88, 333, 3333, 6200, 20000, 3000, 1200, 13000, 22000, 11000, 2221, 1201, 390, 198,
        60, 30
      ],
      showAreaColor: true
    }
  ])
  const monthlyVisits = [3000, 2000, 3333, 5000, 3200, 4200, 3200, 2100, 3000, 5100, 6000, 3200]
  const radarAxes = computed(() =>
    ['web', 'mobile', 'tablet', 'client', 'thirdParty', 'other'].map((key) => ({
      name: text(key),
      max: 100
    }))
  )
  const deviceVisits = computed(() => [
    { name: text('visits'), value: [90, 50, 86, 40, 50, 20] },
    { name: text('trend'), value: [70, 75, 70, 76, 20, 85] }
  ])
  const sources = computed(() => [
    { name: text('searchEngine'), value: 1048 },
    { name: text('direct'), value: 735 },
    { name: text('emailMarketing'), value: 580 },
    { name: text('affiliateAds'), value: 484 }
  ])
  const business = computed(() => [
    { name: text('technicalSupport'), value: 274 },
    { name: text('customization'), value: 310 },
    { name: text('remote'), value: 400 },
    { name: text('outsourcing'), value: 500 }
  ])
</script>

<template>
  <div class="dashboard-overview">
    <div class="overview-metrics">
      <article v-for="metric in metrics" :key="metric.title" class="art-card dashboard-metric">
        <h3>{{ text(metric.title) }}</h3>
        <div class="dashboard-metric-value">
          <ArtCountTo :target="metric.value" :duration="1000" separator="," />
          <ArtSvgIcon :icon="metric.icon" aria-hidden="true" class="metric-icon" />
        </div>
        <div class="dashboard-metric-total">
          <span>{{ text(metric.totalTitle) }}</span>
          <ArtCountTo :target="metric.total" :duration="1000" separator="," />
        </div>
      </article>
    </div>

    <div class="art-card overview-trends">
      <ElTabs v-model="chartTab" :aria-label="text('trafficTrends')">
        <ElTabPane :label="text('trafficTrends')" name="trends">
          <ArtLineChart
            v-if="chartTab === 'trends'"
            :data="trends"
            :x-axis-data="hourlyLabels"
            height="300px"
          />
        </ElTabPane>
        <ElTabPane :label="text('monthlyVisits')" name="visits">
          <ArtBarChart
            v-if="chartTab === 'visits'"
            :data="monthlyVisits"
            :x-axis-data="months"
            height="300px"
          />
        </ElTabPane>
      </ElTabs>
    </div>

    <div class="overview-charts">
      <article class="art-card overview-chart">
        <h3>{{ text('visitCount') }}</h3>
        <ArtRadarChart :indicator="radarAxes" :data="deviceVisits" height="300px" show-legend />
      </article>
      <article class="art-card overview-chart">
        <h3>{{ text('visitSource') }}</h3>
        <ArtRingChart
          :data="sources"
          :radius="['40%', '65%']"
          height="300px"
          show-legend
          legend-position="bottom"
        />
      </article>
      <article class="art-card overview-chart">
        <h3>{{ text('businessMix') }}</h3>
        <ArtRingChart
          :data="business"
          :radius="['0%', '68%']"
          height="300px"
          rose-type="radius"
          show-label
        />
      </article>
    </div>
  </div>
</template>

<style scoped>
  .dashboard-overview {
    display: grid;
    gap: 20px;
  }
  .overview-metrics,
  .overview-charts {
    display: grid;
    gap: 16px;
  }
  .overview-metrics {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .overview-charts {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .dashboard-metric,
  .overview-chart {
    min-width: 0;
    padding: 24px;
  }
  .dashboard-metric {
    display: grid;
    gap: 24px;
  }
  .dashboard-metric h3,
  .overview-chart h3 {
    font-size: 20px;
    font-weight: 600;
    line-height: 28px;
  }
  .dashboard-metric h3 {
    padding-bottom: 6px;
  }
  .overview-chart h3 {
    margin-bottom: 30px;
  }
  .dashboard-metric-value,
  .dashboard-metric-total {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .dashboard-metric-value {
    font-size: 20px;
    font-weight: 500;
  }
  .dashboard-metric-total {
    font-size: 14px;
    line-height: 22px;
    color: var(--el-text-color-secondary);
  }
  .metric-icon {
    flex: none;
    font-size: 32px;
    color: var(--el-color-primary);
  }
  .overview-trends {
    min-width: 0;
    padding: 12px 16px 20px;
  }
  .overview-trends :deep(.el-tabs__header) {
    margin-bottom: 24px;
  }
  .overview-trends :deep(.el-tabs__nav-wrap::after),
  .overview-trends :deep(.el-tabs__active-bar) {
    display: none;
  }
  .overview-trends :deep(.el-tabs__nav) {
    padding: 4px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
  }
  .overview-trends :deep(.el-tabs__item) {
    height: 28px;
    padding-inline: 8px;
    border-radius: var(--el-border-radius-base);
  }
  .overview-trends :deep(.el-tabs__item.is-active) {
    background: var(--el-bg-color);
  }
  @media (max-width: 1160px) {
    .overview-metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 920px) {
    .overview-charts {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 540px) {
    .overview-metrics {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
