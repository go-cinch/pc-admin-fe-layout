'use client';

import { Autocomplete } from '@base-ui/react/autocomplete';
import { useEffect, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { type AdminRecord, recordName } from '@/features/admin/model';
import { useLocale } from '@/features/i18n/locale-context';
import { useAdminText } from './admin-ui';

export default function AssociationMemberSearch({
  value,
  candidates,
  onChange,
  focusOnMount = true,
  disabled = false
}: {
  value: string;
  candidates: AdminRecord[];
  onChange: (value: string) => void;
  focusOnMount?: boolean;
  disabled?: boolean;
}) {
  const text = useAdminText();
  const { pick } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const query = value.trim();
  const matches = query
    ? [...new Set(candidates.flatMap((record) => [recordName(record), String(record.code ?? '')]))]
        .filter((item) => item.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
        .slice(0, 8)
    : [];
  const groups = [
    { label: text('system.suggestions.backend'), items: matches },
    {
      label: text('system.suggestions.history'),
      items: history.filter((item) => !matches.includes(item))
    }
  ].filter(({ items }) => items.length > 0);
  useEffect(() => {
    if (focusOnMount) input.current?.focus();
  }, [focusOnMount]);
  function remember(value: string) {
    const next = value.trim();
    if (next)
      setHistory((current) => [next, ...current.filter((item) => item !== next)].slice(0, 5));
  }
  return (
    <Autocomplete.Root
      items={groups}
      mode='none'
      value={value}
      open={open}
      disabled={disabled}
      openOnInputClick
      onOpenChange={setOpen}
      onValueChange={onChange}
    >
      <div className='relative'>
        <Icons.search
          aria-hidden='true'
          className='pointer-events-none absolute start-2.5 top-2 size-4 text-muted-foreground'
        />
        <Autocomplete.Input
          render={<Input className='ps-8 pe-9' />}
          ref={input}
          aria-label={text('system-editor.searchMember')}
          placeholder={text('system-editor.searchMember')}
          onBlur={() => remember(value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              return;
            }
            if (event.key !== 'Enter') return;
            event.preventDefault();
            remember(value);
          }}
        />
        {value && (
          <Autocomplete.Clear
            render={<Button variant='ghost' size='icon-xs' className='absolute end-1 top-1' />}
            aria-label={pick('Clear search', '清空搜索')}
          >
            <Icons.close />
          </Autocomplete.Clear>
        )}
      </div>
      {groups.length > 0 && (
        <Autocomplete.Portal>
          <Autocomplete.Positioner align='start' sideOffset={4} className='z-50'>
            <Autocomplete.Popup className='w-(--anchor-width) max-h-56 overflow-auto rounded-lg border bg-popover p-1 shadow-md'>
              <Autocomplete.List>
                {groups.map((group) => (
                  <Autocomplete.Group key={group.label} items={group.items}>
                    <Autocomplete.GroupLabel className='px-2 py-1 text-xs text-muted-foreground'>
                      {group.label}
                    </Autocomplete.GroupLabel>
                    <Autocomplete.Collection>
                      {(value: string) => (
                        <Autocomplete.Item
                          value={value}
                          key={value}
                          className='flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm data-highlighted:bg-accent'
                          onClick={() => remember(value)}
                        >
                          <MemberMatch value={value} query={query} />
                          {!matches.includes(value) && (
                            <Button
                              variant='ghost'
                              size='icon-xs'
                              aria-label={text('system.suggestions.removeHistory', { value })}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={(event) => {
                                event.stopPropagation();
                                setHistory((current) => current.filter((item) => item !== value));
                              }}
                            >
                              <Icons.close />
                            </Button>
                          )}
                        </Autocomplete.Item>
                      )}
                    </Autocomplete.Collection>
                  </Autocomplete.Group>
                ))}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      )}
    </Autocomplete.Root>
  );
}

export function MemberMatch({ value, query }: { value: string; query: string }) {
  const term = query.trim();
  const index = value.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
  if (!term || index < 0) return value;
  const end = index + term.length;
  return (
    <>
      {value.slice(0, index)}
      <mark className='bg-transparent text-destructive'>{value.slice(index, end)}</mark>
      {value.slice(end)}
    </>
  );
}
