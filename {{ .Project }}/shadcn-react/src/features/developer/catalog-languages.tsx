'use client';

import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { StyledSelect } from '@/features/system/components/record-selects';
import { useAdminText } from '@/features/system/components/admin-ui';
import type { Catalog } from './catalog-model';

export default function CatalogLanguages({
  catalog,
  disabled,
  onChange
}: {
  catalog: Catalog;
  disabled: boolean;
  onChange: (mutate: (document: Catalog) => void) => void;
}) {
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const localeOptions = catalog.locales
    .filter((locale) => locale.enabled)
    .map((locale) => ({
      value: locale.tag,
      label: `${locale.name} (${locale.tag})`
    }));

  return (
    <section className='mx-auto max-w-[1200px] pt-1 pb-3' aria-label={t('languages')}>
      <header className='mb-6'>
        <h2 className='text-lg font-semibold leading-6'>{t('languages')}</h2>
        <p className='mt-1.5 text-[13px] leading-relaxed text-muted-foreground'>
          {t('languagesDescription')}
        </p>
      </header>

      <div className='mb-6 flex flex-wrap items-center justify-between gap-6 border-b pb-6'>
        <div className='min-w-0'>
          <label htmlFor='catalog-default-locale' className='block text-sm font-medium'>
            {t('defaultLocale')}
          </label>
          <p className='mt-1 text-[13px] text-muted-foreground'>{t('defaultLocaleHint')}</p>
        </div>
        <div className='w-full min-w-0 sm:w-[280px] sm:shrink-0'>
          <StyledSelect
            id='catalog-default-locale'
            ariaLabel={t('defaultLocale')}
            disabled={disabled}
            value={catalog.default_locale}
            options={localeOptions}
            onChange={(value) =>
              onChange((document) => {
                document.default_locale = value;
              })
            }
          />
        </div>
      </div>

      <div className='grid grid-cols-1 gap-5 md:grid-cols-2'>
        {catalog.locales.map((locale, index) => {
          const isDefault = catalog.default_locale === locale.tag;
          return (
            <article
              key={locale.tag}
              className={`min-w-0 rounded-lg border p-6 ${
                isDefault ? 'border-primary/50' : ''
              }`}
            >
              <header className='flex items-center justify-between gap-3'>
                <div className='flex min-w-0 items-center gap-3'>
                  <span
                    aria-hidden='true'
                    className='grid size-11 shrink-0 place-items-center rounded-md bg-primary/10 text-[22px] font-medium text-primary'
                  >
                    {locale.tag === 'zh-CN' ? '文' : 'Aa'}
                  </span>
                  <div className='min-w-0'>
                    <h3 className='text-base font-semibold leading-6'>
                      {locale.tag === 'zh-CN' ? t('zh') : 'English'}
                    </h3>
                    <code className='whitespace-nowrap text-xs text-muted-foreground'>
                      {locale.tag}
                    </code>
                  </div>
                </div>
                {isDefault && <Badge variant='secondary'>{t('defaultLocale')}</Badge>}
              </header>

              <div className='mt-6'>
                <label
                  htmlFor={`catalog-language-name-${locale.tag}`}
                  className='mb-2 block text-[13px] font-medium'
                >
                  {t('languageName')}
                </label>
                <Input
                  id={`catalog-language-name-${locale.tag}`}
                  disabled={disabled}
                  aria-label={`${t('languageName')} ${locale.tag}`}
                  value={locale.name}
                  onChange={(event) =>
                    onChange((document) => {
                      document.locales[index]!.name = event.target.value;
                    })
                  }
                />
              </div>
            </article>
          );
        })}
      </div>

      <p className='mt-5 flex items-start gap-2 text-[13px] text-muted-foreground'>
        <Icons.info aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
        <span>{t('languageHint')}</span>
      </p>
    </section>
  );
}
