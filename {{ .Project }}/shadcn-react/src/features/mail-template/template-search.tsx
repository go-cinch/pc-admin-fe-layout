'use client';

import { Autocomplete } from '@base-ui/react/autocomplete';
import { useEffect, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { useAdminText } from '@/features/system/components/admin-ui';
import { enabledMailLocales, resolveTemplateName } from './content';
import type { MailTemplatePage } from './types';

export default function TemplateSearch({
  label,
  placeholder,
  value,
  history,
  onChange,
  onSearch,
  onRemoveHistory
}: {
  label: string;
  placeholder: string;
  value: string;
  history: string[];
  onChange: (value: string) => void;
  onSearch: (value: string) => void;
  onRemoveHistory: (value: string) => void;
}) {
  const text = useAdminText();
  const { locale } = useLocale();
  const { catalog } = useCatalogLabels();
  const enabledLocales = enabledMailLocales(catalog?.locales);
  const defaultLocale = catalog?.default_locale || 'zh-CN';
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<{ query: string; values: string[] }>();
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const query = value.trim();
  const suggestions = results?.query === query ? results.values : [];
  const recent = history.filter((item) => !suggestions.includes(item));
  const groups = [
    { label: text('system.suggestions.backend'), items: suggestions },
    { label: text('system.suggestions.history'), items: recent }
  ].filter(({ items }) => items.length);
  useEffect(() => {
    if (!open || !query) return;
    let active = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ p: '1', s: '8', q: query });
      request<MailTemplatePage>('/mail-template?' + params)
        .then(({ items }) => {
          if (active)
            setResults({
              query,
              values: [
                ...new Set(
                  items
                    .flatMap((item) => [
                      resolveTemplateName(item, locale, defaultLocale, enabledLocales),
                      item.template_id
                    ])
                    .filter((name) => name && name.toLowerCase().includes(query.toLowerCase()))
                )
              ]
            });
        })
        .catch(() => {
          if (active) setResults({ query, values: [] });
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  return (
    <div className='flex w-full items-center gap-2 text-sm sm:w-auto'>
      <label htmlFor='mail-template-search' className='shrink-0'>
        {label}
      </label>
      <div className='relative min-w-0 flex-1 sm:w-52'>
        <Autocomplete.Root
          inline
          items={groups}
          mode='none'
          value={value}
          open={open}
          onValueChange={onChange}
          onOpenChange={setOpen}
          openOnInputClick
        >
          <Autocomplete.Input
            render={<Input />}
            id='mail-template-search'
            placeholder={placeholder}
            aria-label={placeholder}
            onFocus={() => {
              clearTimeout(blurTimer.current);
              setOpen(true);
            }}
            onBlur={(event) => {
              setOpen(false);
              if (
                event.relatedTarget instanceof HTMLButtonElement &&
                event.target.form?.contains(event.relatedTarget)
              )
                return;
              blurTimer.current = setTimeout(() => onSearch(value), 250);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && open) {
                event.stopPropagation();
                setOpen(false);
              }
              if (
                event.key === 'Enter' &&
                !event.nativeEvent.isComposing &&
                !event.currentTarget.getAttribute('aria-activedescendant')
              ) {
                setOpen(false);
              }
            }}
          />
          {open && groups.length > 0 && (
            <Autocomplete.List className='absolute start-0 top-full z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md'>
              {groups.map((group) => (
                <Autocomplete.Group key={group.label} items={group.items}>
                  <Autocomplete.GroupLabel className='px-2 py-1 text-xs text-muted-foreground'>
                    {group.label}
                  </Autocomplete.GroupLabel>
                  <Autocomplete.Collection>
                    {(option: string) => (
                      <Autocomplete.Item
                        className='flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm data-highlighted:bg-accent'
                        value={option}
                        key={option}
                        onClick={() => {
                          clearTimeout(blurTimer.current);
                          onSearch(option);
                          setOpen(false);
                        }}
                      >
                        <HighlightedName value={option} query={query} />
                        {recent.includes(option) && (
                          <Button
                            type='button'
                            tabIndex={-1}
                            variant='ghost'
                            size='icon-xs'
                            aria-label={text('system.suggestions.removeHistory', { value: option })}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={(event) => {
                              event.stopPropagation();
                              onRemoveHistory(option);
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
          )}
        </Autocomplete.Root>
      </div>
    </div>
  );
}

function HighlightedName({ value, query }: { value: string; query: string }) {
  const from = value.toLowerCase().indexOf(query.toLowerCase());
  if (!query || from < 0) return <span className='break-all'>{value}</span>;
  const to = from + query.length;
  return (
    <span className='break-all'>
      {value.slice(0, from)}
      <mark className='bg-transparent text-destructive'>{value.slice(from, to)}</mark>
      {value.slice(to)}
    </span>
  );
}
