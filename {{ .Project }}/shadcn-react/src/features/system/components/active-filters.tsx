'use client';
import { useAdminText, useAdminTimezone } from './admin-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { adminFilterChips, type AdminQuery } from '@/features/admin/model';
export default function ActiveFilters({
  filters,
  onChange
}: {
  filters: AdminQuery;
  onChange?: (changes: AdminQuery) => void;
}) {
  const text = useAdminText(),
    zone = useAdminTimezone();
  const { label } = useCatalogLabels();
  const chips = adminFilterChips(filters, zone, text, (key) => label('groups', key));
  return chips.length ? (
    <div className='mb-4 flex flex-wrap gap-1.5' data-testid='active-filters'>
      {chips.map((chip) => (
        <Badge
          key={chip.key}
          variant='secondary'
          className='h-auto max-w-full gap-1 whitespace-normal'
        >
          <span className='min-w-0 wrap-anywhere'>{chip.label}</span>
          {onChange && (
            <Button
              type='button'
              size='icon-xs'
              variant='ghost'
              aria-label={text('system-insights.clearFilter', { filter: chip.label })}
              onClick={() => onChange(chip.clear)}
            >
              <Icons.close />
            </Button>
          )}
        </Badge>
      ))}
    </div>
  ) : null;
}
