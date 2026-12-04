'use client';

import { useState } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { useLocale } from '@/features/i18n/locale-context';

export default function RecordOperationConfirmation({
  label,
  title,
  onConfirm,
  danger = false
}: {
  label: string;
  title: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  const { pick } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button size='sm' variant='link' className={danger ? 'text-destructive' : ''} />}
      >
        {label}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-max max-w-[min(20rem,calc(100vw-1rem))]'>
        <PopoverTitle className='flex items-start gap-2'>
          <Icons.alertCircle aria-hidden='true' className='mt-0.5 size-4 shrink-0 text-amber-600' />
          {title}
        </PopoverTitle>
        <div className='flex justify-end gap-2'>
          <Button size='xs' variant='outline' onClick={() => setOpen(false)}>
            {pick('Cancel', '取消')}
          </Button>
          <Button
            size='xs'
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {pick('OK', '确定')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
