'use client';

import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { StyledSelect } from './record-selects';

export default function ResultPagination({
  page,
  size,
  total,
  onPage,
  onSize,
  disabled = false
}: {
  page: number;
  size: number;
  total: number;
  onPage: (value: number) => void;
  onSize: (value: number) => void;
  disabled?: boolean;
}) {
  const { pick } = useLocale();
  const pageCount = Math.max(1, Math.ceil(total / size));
  const firstPageInRange = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pages = Array.from(
    { length: Math.min(5, pageCount) },
    (_, index) => firstPageInRange + index
  );
  const sizes = [...new Set([10, 20, 50, 100, size])].sort((left, right) => left - right);

  return (
    <div className='flex flex-wrap items-center justify-end gap-2 text-sm'>
      <span>{pick(`${total} records`, `共 ${total} 条记录`)}</span>
      <Button
        size='icon-sm'
        variant='outline'
        aria-label={pick('Previous', '上一页')}
        title={pick('Previous Page', '上一页')}
        disabled={disabled || page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <Icons.chevronLeft />
      </Button>
      {pages.map((number) => (
        <Button
          key={number}
          size='icon-sm'
          variant={page === number ? 'outline' : 'ghost'}
          aria-current={page === number ? 'page' : undefined}
          disabled={disabled}
          onClick={() => onPage(number)}
        >
          {number}
        </Button>
      ))}
      <Button
        size='icon-sm'
        variant='outline'
        aria-label={pick('Next', '下一页')}
        title={pick('Next Page', '下一页')}
        disabled={disabled || page >= pageCount}
        onClick={() => onPage(page + 1)}
      >
        <Icons.chevronRight />
      </Button>
      <StyledSelect
        value={String(size)}
        disabled={disabled}
        onChange={(value) => onSize(Number(value))}
        ariaLabel={pick('Page size', '每页数量')}
        className='w-24'
        options={sizes.map((item) => ({
          value: String(item),
          label: `${item} / ${pick('page', '页')}`
        }))}
      />
    </div>
  );
}
