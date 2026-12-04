'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/auth-context';
import { usePublicOptions } from '@/features/auth/public-options';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import { parameterNames, parameterNamePattern, correspondingRange } from './content';
import { templateDifferences } from './comparison';
import type { MailTemplate, MailVersion, MailLocale } from './types';
import zh from './zh-CN.json';
import en from './en-US.json';

export function useMailText() {
  const { locale } = useLocale();
  return (key: keyof typeof en) => (locale === 'zh-CN' ? zh : en)[key];
}

export function SendTest({
  draft,
  language,
  close
}: {
  draft: MailTemplate;
  language: MailLocale;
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
    [edits, setEdits] = useState<Record<MailLocale, Record<string, string>>>(() => ({
      'zh-CN': { ...draft.content['zh-CN'].preview_values },
      'en-US': { ...draft.content['en-US'].preview_values }
    }));
  const item = draft.content[lang],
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
        <div className='flex gap-2'>
          {(['zh-CN', 'en-US'] as const).map((l) => (
            <Button key={l} variant={lang === l ? 'default' : 'outline'} onClick={() => setLang(l)}>
              {l === 'zh-CN' ? '中文' : 'English'}
            </Button>
          ))}
        </div>
        <p className='grid gap-1'>
          <span>{t('recipient')}</span>
          {email ? (
            <strong data-testid='mail-test-recipient'>{email}</strong>
          ) : (
            <span>
              {loading
                ? '…'
                : options?.email_enabled === false
                  ? t('testUnavailable')
                  : t('bindEmailRequired')}
            </span>
          )}
        </p>
        {!loading && !email && mayBind && (
          <Button
            onClick={() => {
              close();
              router.push('/profile?tab=security&action=bind-email');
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
            if (keys.some((key) => !edits[lang][key]?.trim())) {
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
              values: Object.fromEntries(keys.map((k) => [k, edits[lang][k]]))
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
                value={edits[lang][key] ?? ''}
                onChange={(event) =>
                  setEdits({ ...edits, [lang]: { ...edits[lang], [key]: event.target.value } })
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

export function CompareDraft({ draft, close }: { draft: MailTemplate; close: () => void }) {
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
  const differences = loaded ? templateDifferences(draft, published) : [];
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
          <div aria-busy='true' className='h-28 animate-pulse rounded bg-muted' />
        )}
        {error && (
          <>
            <p role='alert'>{error}</p>
            <Button onClick={() => setRetry((v) => v + 1)}>{t('retry')}</Button>
          </>
        )}
        {loaded && !differences.length && <p>{t('noContentDifferences')}</p>}
        {differences.map((field) => (
          <section key={field.key} className='min-w-0'>
            <h3 id={'mail-diff-' + field.key} className='mb-2 font-medium'>
              {field.locale && (field.locale === 'en-US' ? 'English · ' : '简体中文 · ')}
              {t(field.label as keyof typeof en) ?? field.label}
            </h3>
            <div
              role='region'
              aria-labelledby={'mail-diff-' + field.key}
              className='grid max-h-72 grid-cols-2 overflow-auto rounded border text-xs'
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users scroll the side-by-side diff within this bounded region.
              tabIndex={0}
            >
              <span className='sticky top-0 border-b bg-muted px-2 py-1 font-medium'>
                {t('removedLine')}
              </span>
              <span className='sticky top-0 border-b border-l bg-muted px-2 py-1 font-medium'>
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
  field,
  start,
  end,
  apply,
  close
}: {
  draft: MailTemplate;
  existing?: string;
  lang: MailLocale;
  field: 'html' | 'text';
  start: number;
  end: number;
  apply: (value: MailTemplate) => void;
  close: () => void;
}) {
  const { pick } = useLocale();
  const t = useMailText(),
    [name, setName] = useState(existing ?? ''),
    [samples, setSamples] = useState({
      'zh-CN': existing ? (draft.content['zh-CN'].preview_values[existing] ?? '') : '',
      'en-US': existing ? (draft.content['en-US'].preview_values[existing] ?? '') : ''
    }),
    [error, setError] = useState('');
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
            if (!samples['zh-CN'].trim() || !samples['en-US'].trim()) {
              setError(t('previewValueRequired'));
              return;
            }
            if (existing) {
              const content = structuredClone(draft.content);
              for (const locale of ['zh-CN', 'en-US'] as const)
                content[locale].preview_values[existing] = samples[locale];
              apply({ ...draft, content });
              close();
              return;
            }
            const other = lang === 'zh-CN' ? 'en-US' : 'zh-CN';
            const range = correspondingRange(
              draft.content[lang][field],
              draft.content[other][field],
              start,
              end,
              samples[lang],
              samples[other]
            );
            if (!range) {
              setError(t('parameterPositionMismatch'));
              return;
            }
            const content = structuredClone(draft.content);
            for (const l of [lang, other] as const) {
              const source = content[l][field],
                r = l === lang ? { start, end } : range;
              content[l][field] =
                source.slice(0, r.start) + '{{' + key + '}}' + source.slice(r.end);
              content[l].preview_values = { ...content[l].preview_values, [key]: samples[l] };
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
          {(['zh-CN', 'en-US'] as const).map((l) => (
            <label key={l}>
              {t(l === 'zh-CN' ? 'previewValueZh' : 'previewValueEn')}
              <Input
                value={samples[l]}
                onChange={(event) => setSamples({ ...samples, [l]: event.target.value })}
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
