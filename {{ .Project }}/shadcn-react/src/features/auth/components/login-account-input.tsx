'use client';

import { Icons } from '@/components/icons';
import { IconCircleXFilled } from '@tabler/icons-react';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/features/i18n/locale-context';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { readLoginAccountHistory, writeLoginAccountHistory } from '../account-history';

interface LoginAccountInputProps {
  disabled?: boolean;
  error?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  value: string;
}

export function LoginAccountInput({
  disabled,
  error,
  onChange,
  value,
  placeholder
}: LoginAccountInputProps) {
  const { pick } = useLocale();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [history, setHistory] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);
  const showHistory = open && !disabled && history.length > 0;
  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- hydrate browser-only login account history after mount
    setHistory(readLoginAccountHistory());
  }, []);
  const query = value.trim().toLowerCase();
  const options = history.filter((item) => item.toLowerCase().includes(query));
  React.useEffect(() => {
    if (open && activeIndex >= 0)
      document
        .getElementById(`login-account-option-${activeIndex}`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);
  const select = (account: string) => {
    onChange(account);
    setOpen(false);
    setActiveIndex(-1);
  };
  const updateHistory = (accounts: string[]) => {
    setHistory(writeLoginAccountHistory(accounts));
    setActiveIndex(-1);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (options.length)
        setActiveIndex((index) =>
          event.key === 'ArrowDown'
            ? (index + 1) % options.length
            : index <= 0
              ? options.length - 1
              : index - 1
        );
    } else if (event.key === 'Enter' && open && options[activeIndex]) {
      event.preventDefault();
      select(options[activeIndex]);
    } else if (event.key === 'Tab' && open) {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  };
  return (
    <div
      className='relative'
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActiveIndex(-1);
        }
      }}
    >
      <Input
        ref={inputRef}
        id='username'
        name='username'
        className='h-11 pr-9'
        disabled={disabled}
        role='combobox'
        autoComplete='username'
        autoCapitalize='none'
        spellCheck={false}
        aria-autocomplete='list'
        aria-expanded={showHistory}
        aria-controls={showHistory ? 'login-account-options' : undefined}
        aria-activedescendant={
          showHistory && options[activeIndex] ? `login-account-option-${activeIndex}` : undefined
        }
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'username-error' : undefined}
        placeholder={placeholder ?? pick('Username', '用户名')}
        value={value}
        onFocus={() => {
          setOpen(true);
          setActiveIndex(-1);
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
      />
      {value && !disabled && (
        <button
          type='button'
          className='absolute inset-y-0 right-1 grid w-8 place-items-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          aria-label={pick('Clear account', '清空账号')}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onChange('');
            setOpen(true);
            setActiveIndex(-1);
            inputRef.current?.focus();
          }}
        >
          <IconCircleXFilled className='size-3' aria-hidden='true' />
        </button>
      )}
      {showHistory && (
        <div className='absolute z-50 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-md'>
          <div className='flex items-center justify-between gap-3 border-b px-3 py-2'>
            <p className='text-xs font-medium text-muted-foreground'>
              {pick('Login account history', '历史登录账号')}
            </p>
            {history.length > 0 && (
              <button
                className='shrink-0 rounded px-1 text-xs text-muted-foreground hover:text-primary'
                type='button'
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateHistory([])}
              >
                {pick('Clear history', '清空历史')}
              </button>
            )}
          </div>
          <div
            id='login-account-options'
            role='listbox'
            className='p-1'
            aria-label={pick('Login account history', '历史登录账号')}
          >
            {options.map((item, index) => (
              <div
                key={item}
                id={`login-account-option-${index}`}
                role='option'
                aria-selected={index === activeIndex}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-accent',
                  index === activeIndex && 'bg-accent'
                )}
              >
                <button
                  className='min-w-0 rounded-sm border bg-muted px-2 py-0.5 text-start text-sm break-all'
                  type='button'
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(item)}
                >
                  <Highlighted value={item} query={query} />
                </button>
                <button
                  aria-label={pick(`Remove ${item} from history`, `从历史记录中移除“${item}”`)}
                  className='shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground'
                  type='button'
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => updateHistory(history.filter((account) => account !== item))}
                >
                  <Icons.close className='size-4' aria-hidden='true' />
                </button>
              </div>
            ))}
          </div>
          {options.length === 0 && (
            <p role='status' className='px-2 py-3 text-sm text-muted-foreground'>
              {pick('No matching accounts', '没有匹配的账号')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Highlighted({ query, value }: { query: string; value: string }) {
  const index = value.toLowerCase().indexOf(query);
  if (!query || index < 0) return value;
  return (
    <>
      {value.slice(0, index)}
      <mark className='bg-transparent font-bold text-primary'>
        {value.slice(index, index + query.length)}
      </mark>
      {value.slice(index + query.length)}
    </>
  );
}
