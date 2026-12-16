import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function AreaGraphSkeleton() {
  return (
    <Card>
      <CardHeader>
        <div className='flex items-center gap-2'>
          <Skeleton className='h-6 w-[140px]' />
          <Skeleton className='h-5 w-[60px] rounded-full' />
        </div>
        <Skeleton className='h-4 w-[250px]' />
      </CardHeader>
      <CardContent>
        <div className='flex h-[280px] w-full flex-col justify-between pt-4 pb-1'>
          <div className='relative flex-1'>
            <div className='pointer-events-none absolute inset-0 flex flex-col justify-between'>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className='w-full border-b border-dashed border-border/60' />
              ))}
            </div>
            <div className='relative flex h-full items-end justify-between gap-3 px-4 pt-6'>
              {[42, 74, 54, 65, 52, 72, 46, 86, 62, 58, 76, 38].map((pct, i) => (
                <div key={i} className='flex h-full flex-1 flex-col justify-end gap-1.5'>
                  <Skeleton className='w-full rounded-t-sm opacity-45' style={{ height: `${pct}%` }} />
                </div>
              ))}
            </div>
          </div>
          <div className='mt-3 flex items-center justify-between px-4'>
            {Array.from({ length: 11 }, (_, i) => (
              <Skeleton key={i} className='h-3 w-7' />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
