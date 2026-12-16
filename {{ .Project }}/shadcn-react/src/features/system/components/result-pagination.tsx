'use client';

import { useRef } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import { scrollPaginationToTop } from '@/lib/scroll-to-top';
import { StyledSelect } from './record-selects';

export default function ResultPagination({
  page,
  size,
  total,
  onPage,
  onSize,
  disabled = false,
  scrollContainer
}: {
  page: number;
  size: number;
  total: number;
  onPage: (value: number) => void;
  onSize: (value: number) => void;
  disabled?: boolean;
  scrollContainer?: HTMLElement | null;
}) {
  const { pick } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const firstPageInRange = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pages = Array.from(
    { length: Math.min(5, pageCount) },
    (_, index) => firstPageInRange + index
  );
  const sizes = [...new Set([10, 20, 50, 100, size])].sort((left, right) => left - right);

  const handlePage = (next: number) => {
    onPage(next);
    scrollPaginationToTop(rootRef.current, scrollContainer);
  };
  const handleSize = (next: number) => {
    onSize(next);
    scrollPaginationToTop(rootRef.current, scrollContainer);
  };

  return (
    <div ref={rootRef} className='flex flex-wrap items-center justify-end gap-2 text-sm'>
      <span>{pick(`${total} records`, `共 ${total} 条记录`)}</span>
      <Button
        size='icon-sm'
        variant='outline'
        aria-label={pick('Previous', '上一页')}
        title={pick('Previous Page', '上一页')}
        disabled={disabled || page <= 1}
        onClick={() => handlePage(page - 1)}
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
          onClick={() => handlePage(number)}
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
        onClick={() => handlePage(page + 1)}
      >
        <Icons.chevronRight />
      </Button>
      <StyledSelect
        value={String(size)}
        disabled={disabled}
        onChange={(value) => handleSize(Number(value))}
        ariaLabel={pick('Page size', '每页数量')}
        className='min-w-28 w-auto'
        options={sizes.map((item) => ({
          value: String(item),
          label: `${item} / ${pick('page', '页')}`
        }))}
      />
    </div>
  );
}
