import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

export function PieGraphSkeleton({ legend = true }: { legend?: boolean }) {
  return (
    <Card className='h-full min-w-0'>
      <CardHeader>
        <Skeleton className='h-7 w-32' />
      </CardHeader>
      <CardContent>
        <div className='grid h-[300px] place-items-center'>
          <Skeleton
            className={
              legend ? 'size-44 max-w-full rounded-full' : 'size-56 max-w-full rounded-full'
            }
          />
          {legend && <Skeleton className='h-3 w-full max-w-64' />}
        </div>
      </CardContent>
    </Card>
  );
}
