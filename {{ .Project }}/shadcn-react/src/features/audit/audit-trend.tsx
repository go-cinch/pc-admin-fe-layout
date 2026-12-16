'use client';
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Brush
} from 'recharts';
import type { AuditSummary } from '@/features/admin/model';
import { adminDate } from '@/features/admin/model';
export default function AuditTrend({
  summary,
  result,
  timezone,
  text,
  onScope,
  interactive = true
}: {
  summary?: AuditSummary;
  result: string;
  timezone: string;
  text: (key: string) => string;
  interactive?: boolean;
  onScope: (from: number, to: number) => void;
}) {
  const points = summary?.trend ?? [];
  type Bucket = NonNullable<AuditSummary['trend']>[number];
  const finish = (bucket: Bucket) => bucket.ended_at ?? bucket.at + (summary?.bucket_ms ?? 3600000);
  function dot({ cx, cy, payload }: { cx?: number; cy?: number; payload?: Bucket }) {
    if (!payload || !interactive || (!payload.success && !payload.failure))
      return <g key={payload?.at} />;
    return (
      <circle
        key={payload.at}
        cx={cx}
        cy={cy}
        r={4}
        fill={result === 'failure' ? 'var(--destructive)' : 'var(--primary)'}
        role='button'
        tabIndex={0}
        data-bucket-start={payload.at}
        aria-label={
          adminDate(payload.at, timezone) +
          ' · ' +
          text('audit.success') +
          ' ' +
          payload.success +
          ' · ' +
          text('audit.failure') +
          ' ' +
          payload.failure
        }
        onClick={(event) => {
          event.stopPropagation();
          onScope(payload.at, finish(payload));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onScope(payload.at, finish(payload));
          }
        }}
      />
    );
  }
  return (
    <div className='h-64' data-testid='audit-trend'>
      <ResponsiveContainer width='100%' height='100%'>
        <AreaChart
          data={points}
          onClick={(event) => {
            const index = Number(event.activeTooltipIndex);
            const point = points[index];
            if (interactive && point) onScope(point.at, finish(point));
          }}
        >
          <CartesianGrid strokeDasharray='3 3' stroke='var(--border)' vertical={false} />
          <XAxis
            dataKey='at'
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke='var(--border)'
            tickFormatter={(value) => adminDate(Number(value), timezone).slice(5, 16)}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            stroke='var(--border)'
          />
          <Tooltip
            labelFormatter={(value) => adminDate(Number(value), timezone)}
            contentStyle={{
              backgroundColor: 'var(--popover)',
              borderColor: 'var(--border)',
              color: 'var(--popover-foreground)',
              borderRadius: '0.5rem'
            }}
            labelStyle={{ color: 'var(--popover-foreground)' }}
          />
          {result !== 'failure' && (
            <Area
              dot={dot}
              dataKey='success'
              name={text('audit.success')}
              stroke='var(--primary)'
              fill='var(--primary)'
              fillOpacity={0.15}
            />
          )}
          {result !== 'success' && (
            <Area
              dot={result === 'failure' ? dot : false}
              dataKey='failure'
              name={text('audit.failure')}
              stroke='var(--destructive)'
              fill='var(--destructive)'
              fillOpacity={0.12}
            />
          )}
          <Brush
            dataKey='at'
            height={24}
            stroke='var(--border)'
            fill='var(--muted)'
            tickFormatter={(value) => adminDate(Number(value), timezone).slice(11, 16)}
            onChange={(range) => {
              if (range.startIndex === undefined || range.endIndex === undefined) return;
              const first = points[range.startIndex],
                last = points[range.endIndex];
              if (interactive && first && last) onScope(first.at, finish(last));
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
