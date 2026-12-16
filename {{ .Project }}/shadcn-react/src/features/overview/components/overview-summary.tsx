'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';
import {
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  type PieLabelRenderProps
} from 'recharts';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/components/ui/chart';
import { useLocale } from '@/features/i18n/locale-context';

const visitSources = [
  { category: 'search', en: 'Search Engines', zh: '搜索引擎', value: 1048 },
  { category: 'direct', en: 'Direct', zh: '直接访问', value: 735 },
  { category: 'email', en: 'Email Marketing', zh: '邮件营销', value: 580 },
  { category: 'affiliate', en: 'Affiliate Ads', zh: '联盟广告', value: 484 }
];

const businessMix = [
  { category: 'support', en: 'Technical Support', zh: '技术支持', value: 274 },
  { category: 'customization', en: 'Customization', zh: '定制', value: 310 },
  { category: 'remote', en: 'Remote', zh: '远程', value: 400 },
  { category: 'outsourcing', en: 'Outsourcing', zh: '外包', value: 500 }
];

const largestBusinessShare = Math.max(...businessMix.map(({ value }) => value));

function renderBusinessLabel({ name, payload, x, y, textAnchor }: PieLabelRenderProps) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      dominantBaseline='central'
      className='fill-foreground text-[11px]'
    >
      {payload?.label ?? name}
    </text>
  );
}

function SummaryCard({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <Card role='region' aria-labelledby={titleId} className='h-full min-w-0'>
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} className='text-xl'>
            {title}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className='@container/summary min-w-0'>{children}</CardContent>
    </Card>
  );
}

export function VisitOverviewCard() {
  const { pick } = useLocale();
  const data = [
    { platform: pick('Web', '网页'), visits: 90, trend: 70 },
    { platform: pick('Mobile', '移动端'), visits: 50, trend: 75 },
    { platform: pick('Tablet', '平板端'), visits: 86, trend: 70 },
    { platform: pick('Desktop App', '客户端'), visits: 40, trend: 76 },
    { platform: pick('Third Party', '第三方'), visits: 50, trend: 20 },
    { platform: pick('Other', '其它'), visits: 20, trend: 85 }
  ].map((item, index, points) => ({ ...item, angle: (index * 360) / points.length }));
  const config = {
    visits: { label: pick('Visits', '访问'), color: 'var(--chart-1)' },
    trend: { label: pick('Trend', '趋势'), color: 'var(--chart-2)' }
  } satisfies ChartConfig;

  return (
    <SummaryCard title={pick('Visit Overview', '访问数量')}>
      <ChartContainer config={config} className='h-[300px] w-full aspect-auto'>
        <RadarChart data={data} outerRadius='60%' startAngle={90} endAngle={450}>
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent labelFormatter={(_, items) => items?.[0]?.payload?.platform} />
            }
          />
          <PolarGrid stroke='var(--border)' />
          <PolarAngleAxis
            dataKey='angle'
            type='number'
            domain={[0, 360]}
            niceTicks='none'
            tickFormatter={(angle: number) =>
              data.find((point) => point.angle === angle)?.platform ?? ''
            }
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
          />
          <PolarRadiusAxis domain={[0, 100]} tickCount={9} tick={false} axisLine={false} />
          <Radar
            dataKey='visits'
            stroke='var(--color-visits)'
            fill='var(--color-visits)'
            fillOpacity={0.28}
          />
          <Radar
            dataKey='trend'
            stroke='var(--color-trend)'
            fill='var(--color-trend)'
            fillOpacity={0.28}
          />
          <ChartLegend content={<ChartLegendContent />} itemSorter={null} />
        </RadarChart>
      </ChartContainer>
    </SummaryCard>
  );
}

export function VisitSourcesCard() {
  const { pick } = useLocale();
  const config = Object.fromEntries(
    visitSources.map(({ category, en, zh }, index) => [
      category,
      { label: pick(en, zh), color: `var(--chart-${index + 1})` }
    ])
  ) satisfies ChartConfig;
  const data = visitSources.map(({ category, value }) => ({
    category,
    value,
    fill: `var(--color-${category})`
  }));

  return (
    <SummaryCard title={pick('Visit Sources', '访问来源')}>
      <ChartContainer config={config} className='h-[300px] w-full aspect-auto'>
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey='category' hideLabel />} />
          <Pie
            data={data}
            dataKey='value'
            nameKey='category'
            startAngle={90}
            endAngle={-270}
            innerRadius='40%'
            outerRadius='65%'
            cornerRadius={8}
            strokeWidth={2}
            stroke='var(--card)'
          />
          <ChartLegend
            itemSorter={null}
            content={
              <ChartLegendContent nameKey='category' className='flex-wrap gap-x-3 gap-y-1' />
            }
          />
        </PieChart>
      </ChartContainer>
    </SummaryCard>
  );
}

export function BusinessMixCard() {
  const { pick } = useLocale();
  const config = Object.fromEntries(
    businessMix.map(({ category, en, zh }, index) => [
      category,
      { label: pick(en, zh), color: `var(--chart-${index + 1})` }
    ])
  ) satisfies ChartConfig;
  const data = businessMix.map(({ category, value }) => ({
    category,
    value,
    label: config[category].label,
    fill: `var(--color-${category})`,
    radius: `${(value / largestBusinessShare) * 58}%`
  }));

  return (
    <SummaryCard title={pick('Business Mix', '商业占比')}>
      <ChartContainer
        config={config}
        className='h-[300px] w-full aspect-auto [&_.recharts-pie-labels]:hidden @[420px]/summary:[&_.recharts-pie-labels]:block'
      >
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey='category' hideLabel />} />
          <Pie
            data={data}
            dataKey='value'
            nameKey='category'
            startAngle={90}
            endAngle={-270}
            outerRadius={(entry: (typeof data)[number]) => entry.radius}
            stroke='none'
            label={renderBusinessLabel}
          />
          <ChartLegend
            itemSorter={null}
            content={
              <ChartLegendContent nameKey='category' className='flex-wrap gap-x-3 gap-y-1' />
            }
          />
        </PieChart>
      </ChartContainer>
    </SummaryCard>
  );
}
