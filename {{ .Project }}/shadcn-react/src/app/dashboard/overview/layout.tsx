'use client';

import PageContainer from '@/components/layout/page-container';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { IconBell, IconCake, IconCreditCard, IconDownload } from '@tabler/icons-react';
import { useLocale } from '@/features/i18n/locale-context';
import { VisitOverviewCard } from '@/features/overview/components/overview-summary';
import type { ReactNode } from 'react';

const metrics = [
  {
    title: 'Users / 用户量',
    value: '2,000',
    total: '120,000',
    totalLabel: 'Total users / 总用户量',
    icon: IconCreditCard
  },
  {
    title: 'Visits / 访问量',
    value: '20,000',
    total: '500,000',
    totalLabel: 'Total visits / 总访问量',
    icon: IconCake
  },
  {
    title: 'Downloads / 下载量',
    value: '8,000',
    total: '120,000',
    totalLabel: 'Total downloads / 总下载量',
    icon: IconDownload
  },
  {
    title: 'Usage / 使用量',
    value: '5,000',
    total: '50,000',
    totalLabel: 'Total usage / 总使用量',
    icon: IconBell
  }
];

export default function OverviewLayout({
  sales,
  pie_stats,
  bar_stats,
  area_stats
}: {
  sales: ReactNode;
  pie_stats: ReactNode;
  bar_stats: ReactNode;
  area_stats: ReactNode;
}) {
  const { locale, pick } = useLocale();
  const localized = (value: string) => {
    const index = value.indexOf(' / ');
    return index < 0 ? value : locale === 'zh-CN' ? value.slice(index + 3) : value.slice(0, index);
  };
  return (
    <PageContainer>
      <div className='flex flex-1 flex-col gap-4'>
        <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4'>
          {metrics.map((metric) => (
            <Card className='bg-gradient-to-t from-primary/5 to-card' key={metric.title}>
              <CardHeader>
                <CardTitle>{localized(metric.title)}</CardTitle>
                <div className='mt-3 flex items-center justify-between gap-2'>
                  <p className='text-2xl font-medium tabular-nums'>{metric.value}</p>
                  <metric.icon aria-hidden='true' className='size-7 text-primary' />
                </div>
              </CardHeader>
              <CardFooter className='flex justify-between text-sm'>
                <span className='text-muted-foreground'>{localized(metric.totalLabel)}</span>
                <span className='tabular-nums'>{metric.total}</span>
              </CardFooter>
            </Card>
          ))}
        </div>
        <Card>
          <CardContent>
            <Tabs defaultValue='trends'>
              <TabsList>
                <TabsTrigger value='trends'>{pick('Traffic trends', '流量趋势')}</TabsTrigger>
                <TabsTrigger value='visits'>{pick('Monthly visits', '月访问量')}</TabsTrigger>
              </TabsList>
              <TabsContent value='trends' className='mt-4'>
                {area_stats}
              </TabsContent>
              <TabsContent value='visits' className='mt-4'>
                {bar_stats}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
        <div className='grid grid-cols-1 gap-4 md:grid-cols-3'>
          <VisitOverviewCard />
          <div className='min-w-0'>{pie_stats}</div>
          <div className='min-w-0'>{sales}</div>
        </div>
      </div>
    </PageContainer>
  );
}
