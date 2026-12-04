'use client';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Icons } from '@/components/icons';
import { useLocale } from './locale-context';

export function LanguageMenu({ className }: { className?: string }) {
  const { pick } = useLocale();
  const label = pick('Switch language', '切换语言');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type='button' variant='ghost' size='icon' className={className} />}
        aria-label={label}
        title={label}
      >
        <Icons.language aria-hidden='true' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <LanguageMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LanguageMenuItems() {
  const { locale, languageOptions, setLocale } = useLocale();
  return (
    <DropdownMenuRadioGroup
      value={locale}
      onValueChange={(value) => {
        const selected = languageOptions.find(({ tag }) => tag === value);
        if (selected) setLocale(selected.tag);
      }}
    >
      {languageOptions.map(({ tag, name }) => (
        <DropdownMenuRadioItem key={tag} value={tag}>
          {name}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}
