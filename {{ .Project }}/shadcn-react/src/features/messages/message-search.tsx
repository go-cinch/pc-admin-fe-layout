'use client';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { msgApi } from '@/features/messages/api/service';
import { useAdminText } from '@/features/system/components/admin-ui';
export default function MessageSearch({
  value,
  onSearch
}: {
  value: string;
  onSearch: (value: string) => void;
}) {
  const text = useAdminText(),
    [draft, setDraft] = useState(value),
    [suggestions, setSuggestions] = useState<string[]>([]),
    [history, setHistory] = useState<string[]>([]),
    [open, setOpen] = useState(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    let active = true;
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setSuggestions([]);
    if (!draft.trim()) return;
    const timeout = setTimeout(
      () =>
        msgApi
          .list(true, { q: draft.trim(), f: 'title', p: 1, s: 8 })
          .then((data) => {
            if (active) setSuggestions([...new Set(data.items.map((row) => row.title))]);
          })
          .catch(() => {}),
      200
    );
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [draft]);
  useEffect(() => () => clearTimeout(timer.current), []);
  function search(value = draft) {
    clearTimeout(timer.current);
    const next = value.trim();
    setDraft(next);
    setOpen(false);
    if (next) setHistory((old) => [next, ...old.filter((value) => value !== next)].slice(0, 8));
    onSearch(next);
  }
  return (
    <div data-testid='message-search' className='flex w-full items-center gap-2 sm:w-auto'>
      <Label htmlFor='message-keyword' className='shrink-0'>
        {text('msg.keyword')}
      </Label>
      <div className='relative min-w-0 flex-1 sm:w-[280px]'>
        <Input
          id='message-keyword'
          role='combobox'
          aria-autocomplete='list'
          aria-expanded={open && (history.length > 0 || suggestions.length > 0)}
          aria-label={text('msg.searchMessages')}
          placeholder={text('msg.searchMessages')}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (!event.target.value.trim()) search('');
          }}
          onFocus={() => {
            clearTimeout(timer.current);
            setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            timer.current = setTimeout(() => search(), 300);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              search();
            }
          }}
        />
        {open && (history.length > 0 || suggestions.length > 0) && (
          <div className='absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-card p-2 shadow-lg'>
            {[...new Set([...history, ...suggestions])]
              .filter((value) => value.toLocaleLowerCase().includes(draft.toLocaleLowerCase()))
              .map((value) => (
                <button
                  type='button'
                  key={value}
                  data-testid={history.includes(value) ? 'search-history-option' : undefined}
                  className='block w-full break-words p-2 text-start text-sm hover:bg-muted'
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => search(value)}
                >
                  {value}
                  {history.includes(value) && (
                    <span className='ms-2 text-xs opacity-60'>{text('msg.searchHistory')}</span>
                  )}
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
