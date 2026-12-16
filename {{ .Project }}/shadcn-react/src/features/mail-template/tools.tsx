'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/auth-context';
import { usePublicOptions } from '@/features/auth/public-options';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import {
  correspondingRange,
  emptyTranslation,
  mailLanguageLabel,
  parameterNamePattern,
  parameterNames,
  type MailLanguageOption
} from './content';
import { templateDifferences } from './comparison';
import type { MailLocale, MailTemplate, MailVersion } from './types';
import zh from './zh-CN.json';
import en from './en-US.json';

export function useMailText() {
  const { locale } = useLocale();
  return (key: keyof typeof en) => (locale === 'zh-CN' ? zh : en)[key];
}

export function SendTest({
  draft,
  language,
  languages,
  close
}: {
  draft: MailTemplate;
  language: MailLocale;
  languages: MailLanguageOption[];
  close: () => void;
}) {
  const t = useMailText(),
    router = useRouter(),
    auth = useAuth(),
    options = usePublicOptions();
  const mayBind =
    options?.email_enabled === true &&
    auth.user?.permission.profile_actions?.includes('bind_email');
  const [lang, setLang] = useState(language),
    [email, setEmail] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [edits, setEdits] = useState<Record<string, Record<string, string>>>(() =>
      Object.fromEntries(
        languages.map((l) => [l.tag, { ...(draft.content[l.tag]?.preview_values ?? {}) }])
      )
    );
  const item = draft.content[lang] ?? emptyTranslation(),
    keys = parameterNames([item.subject, item.html, item.text].join('\n'));
  useEffect(() => {
    let active = true;
    request<{ email?: string; email_verified_at?: number }>('/info?f=id,email,email_verified_at')
      .then((result) => {
        if (active && result.email_verified_at) setEmail(result.email ?? '');
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const [pending, setPending] = useState<{ body: string; key: string }>();
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
    >
      <DialogContent className='max-h-[85vh] overflow-auto sm:max-w-lg'>
        <DialogTitle>{t('testSend')}</DialogTitle>
        <div className='flex flex-wrap gap-2'>
          {languages.map((l) => (
            <Button
              key={l.tag}
              variant={lang === l.tag ? 'default' : 'outline'}
              onClick={() => setLang(l.tag)}
            >
              {l.name}
            </Button>
          ))}
        </div>
        <p className='grid gap-1'>
          <span>{t('recipient')}</span>
          {email ? (
            <strong data-testid='mail-test-recipient'>{email}</strong>
          ) : loading ? (
            <Skeleton className='h-5 w-48' />
          ) : (
            <span>
              {options?.email_enabled === false ? t('testUnavailable') : t('bindEmailRequired')}
            </span>
          )}
        </p>
        {!loading && !email && mayBind && (
          <Button
            onClick={() => {
              close();
              router.push('/profile?tab=security&focus=email');
            }}
          >
            {t('bindEmail')}
          </Button>
        )}
        <form
          className='grid gap-3'
          onSubmit={async (event) => {
            event.preventDefault();
            if (!email || busy) return;
            if (keys.some((key) => !(edits[lang]?.[key] ?? '').trim())) {
              setError(t('testValueRequired'));
              return;
            }
            if (!item.subject.trim() || !item.html.trim()) {
              setError(t('testContentInvalid'));
              return;
            }
            setBusy(true);
            setError('');
            const body = JSON.stringify({
              locale: lang,
              content: { subject: item.subject, html: item.html, text: item.text },
              values: Object.fromEntries(keys.map((k) => [k, edits[lang]?.[k] ?? '']))
            });
            const key = pending?.body === body ? pending.key : crypto.randomUUID();
            setPending({ body, key });
            try {
              await request('/mail-template/' + draft.id + '/test-send', {
                method: 'POST',
                headers: { 'x-idempotent': key },
                body
              });
              close();
            } catch (err) {
              const reason = (err as { data?: { error_code?: string } }).data?.error_code;
              if (reason === 'MAIL_TEMPLATE_EMAIL_REQUIRED') {
                setEmail('');
                setError('');
              } else
                setError(
                  reason === 'MAIL_TEMPLATE_DELIVERY_UNAVAILABLE'
                    ? t('testUnavailable')
                    : (err as Error).message
                );
            } finally {
              setBusy(false);
            }
          }}
        >
          {keys.map((key) => (
            <label key={key} className='grid gap-1 text-sm'>
              {key}
              <Input
                value={edits[lang]?.[key] ?? ''}
                onChange={(event) =>
                  setEdits({
                    ...edits,
                    [lang]: { ...(edits[lang] ?? {}), [key]: event.target.value }
                  })
                }
              />
            </label>
          ))}
          {error && (
            <p role='alert' className='text-destructive'>
              {error}
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' disabled={busy} onClick={close}>
              {t('cancel')}
            </Button>
            <Button type='submit' disabled={busy || loading || !email}>
              {t('sendTest')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CompareDraft({
  draft,
  languages,
  close
}: {
  draft: MailTemplate;
  languages: MailLanguageOption[];
  close: () => void;
}) {
  const t = useMailText();
  const [published, setPublished] = useState<MailVersion>(),
    [loaded, setLoaded] = useState(!draft.published_version),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!draft.published_version) return;
    let current = true;
    request<MailVersion>('/mail-template/' + draft.id + '/version/' + draft.published_version)
      .then((value) => {
        if (current) {
          setPublished(value);
          setLoaded(true);
          setError('');
        }
      })
      .catch((err) => {
        if (current) setError(err.message);
      });
    return () => {
      current = false;
    };
  }, [draft.id, draft.published_version, retry]);
  const differences = loaded
    ? templateDifferences(
        draft,
        published,
        languages.map((l) => l.tag)
      )
    : [];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className='max-h-[85vh] overflow-auto sm:max-w-5xl'>
        <DialogTitle>{t('compare')}</DialogTitle>
        {!loaded && !error && (
          <div aria-busy='true' className='space-y-3'>
            <Skeleton className='h-5 w-40' />
            <div className='grid grid-cols-2 rounded border'>
              <div className='border-b bg-muted px-2 py-1.5'>
                <Skeleton className='h-3.5 w-20' />
              </div>
              <div className='border-b border-l bg-muted px-2 py-1.5'>
                <Skeleton className='h-3.5 w-20' />
              </div>
              {Array.from({ length: 4 }, (_, index) => (
                <div className='contents' key={index}>
                  <div className='p-2'>
                    <Skeleton className='h-3.5 w-4/5' />
                  </div>
                  <div className='border-l p-2'>
                    <Skeleton className='h-3.5 w-3/4' />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {error && (
          <div role='alert' className='flex items-center gap-3 rounded-md border border-destructive/40 p-3'>
            <p className='text-sm text-destructive'>{error}</p>
            <Button variant='outline' size='sm' onClick={() => setRetry((v) => v + 1)}>
              {t('retry')}
            </Button>
          </div>
        )}
        {loaded && !differences.length && <p>{t('noContentDifferences')}</p>}
        {differences.map((field) => (
          <section key={field.key} className='min-w-0'>
            <h3 id={'mail-diff-' + field.key} className='mb-2 font-medium'>
              {field.locale && `${mailLanguageLabel(field.locale, languages)} · `}
              {t(field.label as keyof typeof en) ?? field.label}
            </h3>
            <div
              role='region'
              aria-labelledby={'mail-diff-' + field.key}
              className='grid max-h-72 grid-cols-2 overflow-auto rounded border text-xs'
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users scroll the side-by-side diff within this bounded region.
              tabIndex={0}
            >
              <span className='sticky top-0 z-10 border-b bg-muted px-2 py-1 font-medium'>
                {t('removedLine')}
              </span>
              <span className='sticky top-0 z-10 border-b border-l bg-muted px-2 py-1 font-medium'>
                {t('addedLine')}
              </span>
              {field.rows.map((row, i) => (
                <div className='contents' key={i}>
                  <pre
                    data-testid='previous-content'
                    className={
                      'm-0 min-w-0 whitespace-pre-wrap break-all p-1 ' +
                      (!row.before
                        ? 'bg-muted/40 text-muted-foreground'
                        : row.changed
                          ? 'bg-red-500/10'
                          : '')
                    }
                  >
                    {row.before ? row.before.number + ' ' + row.before.text : '—'}
                  </pre>
                  <pre
                    data-testid='new-content'
                    className={
                      'm-0 min-w-0 whitespace-pre-wrap break-all border-l p-1 ' +
                      (!row.after
                        ? 'bg-muted/40 text-muted-foreground'
                        : row.changed
                          ? 'bg-emerald-500/10'
                          : '')
                    }
                  >
                    {row.after ? row.after.number + ' ' + row.after.text : '—'}
                  </pre>
                </div>
              ))}
            </div>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}

export function InsertParameter({
  draft,
  existing,
  lang,
  languages,
  field,
  start,
  end,
  apply,
  close
}: {
  draft: MailTemplate;
  existing?: string;
  lang: MailLocale;
  languages: MailLanguageOption[];
  field: 'html' | 'text';
  start: number;
  end: number;
  apply: (value: MailTemplate) => void;
  close: () => void;
}) {
  const { pick } = useLocale();
  const t = useMailText(),
    locales = languages.map((item) => item.tag),
    [name, setName] = useState(existing ?? ''),
    [samples, setSamples] = useState<Record<string, string>>(() =>
      Object.fromEntries(
        locales.map((locale) => [
          locale,
          existing ? (draft.content[locale]?.preview_values?.[existing] ?? '') : ''
        ])
      )
    ),
    [error, setError] = useState('');
  const sampleLabel = (item: MailLanguageOption) =>
    item.tag === 'zh-CN'
      ? t('previewValueZh')
      : item.tag === 'en-US'
        ? t('previewValueEn')
        : t('previewValueFor').replace('{language}', item.name);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogTitle>{t(existing ? 'previewValue' : 'insertParameter')}</DialogTitle>
        <form
          className='grid gap-3'
          onSubmit={(event) => {
            event.preventDefault();
            const key = name.trim();
            if (!parameterNamePattern.test(key)) {
              setError(t('parameterNameInvalid'));
              return;
            }
            if (locales.some((locale) => !(samples[locale] ?? '').trim())) {
              setError(t('previewValueRequired'));
              return;
            }
            if (existing) {
              const content = structuredClone(draft.content);
              for (const locale of locales) {
                content[locale] ??= emptyTranslation();
                content[locale].preview_values = {
                  ...content[locale].preview_values,
                  [existing]: samples[locale] ?? ''
                };
              }
              apply({ ...draft, content });
              close();
              return;
            }
            const sourceText = draft.content[lang]?.[field] ?? '';
            const ranges: Record<string, { start: number; end: number }> = {
              [lang]: { start, end }
            };
            for (const other of locales) {
              if (other === lang) continue;
              const range = correspondingRange(
                sourceText,
                draft.content[other]?.[field] ?? '',
                start,
                end,
                samples[lang] ?? '',
                samples[other] ?? ''
              );
              if (!range) {
                setError(t('parameterPositionMismatch'));
                return;
              }
              ranges[other] = range;
            }
            const content = structuredClone(draft.content);
            for (const locale of locales) {
              content[locale] ??= emptyTranslation();
              const source = content[locale][field],
                r = ranges[locale]!;
              content[locale][field] =
                source.slice(0, r.start) + '{{' + key + '}}' + source.slice(r.end);
              content[locale].preview_values = {
                ...content[locale].preview_values,
                [key]: samples[locale] ?? ''
              };
            }
            apply({ ...draft, content });
            close();
          }}
        >
          <label>
            {t('parameterName')}
            <Input
              readOnly={!!existing}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {languages.map((item) => (
            <label key={item.tag}>
              {sampleLabel(item)}
              <Input
                value={samples[item.tag] ?? ''}
                onChange={(event) => setSamples({ ...samples, [item.tag]: event.target.value })}
              />
            </label>
          ))}
          {error && (
            <p role='alert' className='text-destructive'>
              {error}
            </p>
          )}
          <Button type='submit'>{existing ? pick('OK', '确定') : t('insert')}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
