'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CompareDraft, InsertParameter, SendTest } from './tools';
import TemplateSearch from './template-search';
import { formatMailHTML } from './format-html';
import { Dialog, DialogContent, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/auth-context';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import { adminDate } from '@/features/admin/model';
import { useDefaultPageSize } from '@/features/admin/page-size';
import ResultToolbar, { type Density } from '@/features/system/components/result-toolbar';
import ResultPagination from '@/features/system/components/result-pagination';
import { StyledSelect } from '@/features/system/components/record-selects';
import { cn } from '@/lib/utils';
import {
  cleanContent,
  cleanNames,
  emptyContent,
  emptyTranslation,
  enabledMailLanguages,
  enabledMailLocales,
  mailLanguageLabel,
  normalizeContent,
  normalizeNames,
  parameterNames,
  previewDocument,
  renderSubject,
  resolveTemplateName,
  validateTemplate,
  type MailLanguageOption
} from './content';
import {
  clearMailTemplateEditorLocalePreference,
  readMailTemplateEditorViewPreferences,
  writeMailTemplateEditorViewPreferences
} from './editor-view-preferences';
import type {
  MailCategory,
  MailLocale,
  MailTemplate,
  MailTemplatePage,
  MailVersion
} from './types';
import en from './en-US.json';
import zh from './zh-CN.json';

const categories: MailCategory[] = [
  'verification',
  'confirmation',
  'security',
  'recovery',
  'notification'
];
const route = '/system/mail-template';
const service = '/mail-template';
const templateColumns = [
  'templateID',
  'name',
  'category',
  'status',
  'version',
  'updatedAt'
] as const;
type Key = keyof typeof en;
function useText() {
  const { locale } = useLocale();
  return (key: Key) => (locale === 'zh-CN' ? zh : en)[key];
}
function useGrants() {
  const { user } = useAuth();
  return (key: string) => user?.permission.btns.includes('admin:btn:system:mail-template:' + key);
}

export function MailTemplates() {
  const id = Number(useSearchParams().get('template'));
  return Number.isSafeInteger(id) && id > 0 ? <Editor key={id} id={id} /> : <TemplateList />;
}

function TemplateList() {
  const t = useText(),
    can = useGrants(),
    auth = useAuth(),
    router = useRouter();
  const { catalog } = useCatalogLabels();
  const defaultSize = useDefaultPageSize();
  const [sizeOverride, setSize] = useState<number>();
  const size = sizeOverride ?? defaultSize;
  const { locale, pick, timezone } = useLocale();
  const enabledLocales = useMemo(() => enabledMailLocales(catalog?.locales), [catalog?.locales]);
  const defaultLocale = catalog?.default_locale || 'zh-CN';
  const owner = auth.user?.id;
  const [query, setQuery] = useState(''),
    [term, setTerm] = useState(''),
    [history, setHistory] = useState<string[]>([]),
    [category, setCategory] = useState(''),
    [page, setPage] = useState(1);
  const [records, setRecords] = useState<MailTemplatePage>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<{ id: number; template_id: string }>();
  const [visible, setVisible] = useState<Array<(typeof templateColumns)[number]>>([
    ...templateColumns
  ]);
  const [density, setDensity] = useState<Density>('default');
  const [bordered, setBordered] = useState(true);
  const [striped, setStriped] = useState(true);
  const [sticky, setSticky] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const shownColumns = templateColumns.filter((column) => visible.includes(column));
  const cellPadding = density === 'compact' ? 'p-1.5' : density === 'loose' ? 'p-4' : 'p-3';
  const loading = !records && !error;
  const refresh = () => setReload((value) => value + 1);
  function search(value: string) {
    const next = value.trim();
    if (term === next && page === 1) refresh();
    setQuery(value);
    setTerm(next);
    setPage(1);
    if (next) setHistory((history) => [next, ...history.filter((item) => item !== next)].slice(0, 10));
  }
  useEffect(() => {
    if (!fullscreen) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setFullscreen(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [fullscreen]);
  const pending = useRef<{
    id: string;
    names: Record<string, string>;
    content: ReturnType<typeof emptyContent>;
    key: string;
  } | null>(null);
  const open = (id: number) => {
    clearMailTemplateEditorLocalePreference({ owner });
    router.push(route + '?template=' + id);
  };
  useEffect(() => {
    let current = true;
    // oxlint-disable-next-line react/set-state-in-effect -- Clear stale rows when the filter or page changes.
    setError('');
    setRecords(undefined);
    const params = new URLSearchParams({ p: String(page), s: String(size) });
    if (term) params.set('q', term);
    if (category) params.set('category', category);
    request<MailTemplatePage>(service + '?' + params)
      .then((result) => {
        if (current) setRecords(result);
      })
      .catch((err) => {
        if (current) setError(err.message);
      });
    return () => {
      current = false;
    };
  }, [page, size, term, category, reload]);
  async function create() {
    if (busy) return;
    setBusy(true);
    setError('');
    if (!pending.current) {
      const initialLocale = enabledLocales.includes(locale)
        ? locale
        : enabledLocales.includes(defaultLocale)
          ? defaultLocale
          : (enabledLocales[0] ?? 'zh-CN');
      pending.current = {
        id: 'draft.' + crypto.randomUUID(),
        names: Object.fromEntries(
          enabledLocales.map((tag) => [tag, tag === initialLocale ? t('untitled') : ''])
        ),
        content: emptyContent(enabledLocales),
        key: crypto.randomUUID()
      };
    }
    try {
      const draft = await request<MailTemplate>(service, {
        method: 'POST',
        headers: { 'x-idempotent': pending.current.key },
        body: JSON.stringify({
          template_id: pending.current.id,
          names: pending.current.names,
          category: 'notification',
          content: pending.current.content
        })
      });
      pending.current = null;
      open(draft.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className={cn(
        'grid min-w-0 content-start gap-4 px-6 pt-4 pb-6',
        fullscreen && 'fixed inset-0 z-40 overflow-auto bg-background'
      )}
    >
      <h1 className='sr-only'>{t('title')}</h1>
      <form
        className='flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4'
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <TemplateSearch
          label={t('name')}
          placeholder={t('searchPlaceholder')}
          value={query}
          history={history}
          onChange={setQuery}
          onSearch={search}
          onRemoveHistory={(value) => setHistory((history) => history.filter((item) => item !== value))}
        />
        <div className='flex w-full items-center gap-2 text-sm sm:w-auto'>
          <Label htmlFor='mail-template-category' className='shrink-0 whitespace-nowrap'>
            {t('category')}
          </Label>
          <StyledSelect
            id='mail-template-category'
            ariaLabel={t('category')}
            className='min-w-0 flex-1 sm:w-44 sm:flex-none'
            value={category}
            onChange={(value) => {
              setCategory(value);
              setPage(1);
            }}
            options={[
              { value: '', label: t('selectCategory') },
              ...categories.map((c) => ({ value: c, label: t(c) }))
            ]}
          />
        </div>
        <div className='ms-auto flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            onClick={() => {
              setQuery('');
              setTerm('');
              setCategory('');
              setPage(1);
            }}
          >
            {t('reset')}
          </Button>
          <Button type='submit' aria-busy={loading}>
            {t('query')}
          </Button>
        </div>
      </form>
      <div className='min-w-0 rounded-xl border bg-card p-4'>
        <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
          {can('create') && (
            <Button disabled={busy} onClick={() => void create()}>
              <Icons.add />
              {t('create')}
            </Button>
          )}
          <div className='ml-auto flex flex-wrap items-center gap-2'>
            <ResultToolbar
              loading={loading}
              refresh={refresh}
              density={density}
              setDensity={setDensity}
              fullscreen={fullscreen}
              toggleFullscreen={() => setFullscreen((value) => !value)}
              bordered={bordered}
              setBordered={setBordered}
              striped={striped}
              setStriped={setStriped}
              sticky={sticky}
              setSticky={setSticky}
            >
              {templateColumns.map((column) => (
                <label key={column} className='flex items-center gap-2'>
                  <Checkbox
                    aria-label={t(column)}
                    checked={visible.includes(column)}
                    onCheckedChange={(checked) =>
                      setVisible((all) =>
                        checked ? [...all, column] : all.filter((item) => item !== column)
                      )
                    }
                  />
                  {t(column)}
                </label>
              ))}
            </ResultToolbar>
          </div>
        </div>
        {error && (
          <div role='alert' className='mb-4 flex items-center gap-3 text-destructive'>
            <span>{error}</span>
            <Button variant='outline' size='sm' onClick={refresh}>
              {t('retry')}
            </Button>
          </div>
        )}
        <div className='max-h-[calc(clamp(360px,52vh,620px)+2.5rem)] overflow-auto rounded-md border-b'>
          <table
            aria-busy={loading}
            className={cn('w-full text-left text-sm', bordered && '[&_td]:border [&_th]:border')}
          >
            <thead className={cn('bg-muted', sticky && 'sticky top-0 z-10')}>
              <tr>
                {[...shownColumns, 'operation' as const].map((key) => (
                  <th className={cn(cellPadding, 'font-medium whitespace-nowrap')} key={key}>
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {records?.items.map((record) => (
                <tr
                  key={record.id}
                  className={cn('border-b last:border-0', striped && 'even:bg-muted/40')}
                >
                  {shownColumns.map((column) => {
                    const values = {
                      templateID: <span className='font-mono'>{record.template_id}</span>,
                      name: (
                        <span className='font-medium'>
                          {resolveTemplateName(record, locale, defaultLocale, enabledLocales)}
                        </span>
                      ),
                      category: t(record.category),
                      status: (
                        <Badge variant='secondary'>
                          {t(
                            !record.published_version
                              ? 'draft'
                              : record.has_draft
                                ? 'pending'
                                : 'published'
                          )}
                        </Badge>
                      ),
                      version: record.published_version ? `v${record.published_version}` : '—',
                      updatedAt: adminDate(record.updated_at, timezone)
                    };
                    const nowrapColumn =
                      column === 'updatedAt' ||
                      column === 'version' ||
                      column === 'status' ||
                      column === 'category';
                    return (
                      <td
                        key={column}
                        className={cn(
                          nowrapColumn ? 'whitespace-nowrap' : 'max-w-56 wrap-anywhere',
                          column === 'updatedAt' && 'tabular-nums',
                          cellPadding
                        )}
                      >
                        {values[column]}
                      </td>
                    );
                  })}
                  <td className={cn('whitespace-nowrap', cellPadding)}>
                    <Button size='sm' variant='link' onClick={() => open(record.id)}>
                      {t(can('edit') ? 'edit' : 'view')}
                    </Button>
                    {can('delete') && (
                      <Button
                        variant='ghost'
                        size='sm'
                        className='text-destructive hover:text-destructive'
                        disabled={busy}
                        onClick={() => setConfirmDelete(record)}
                      >
                        {t('delete')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!records &&
                !error &&
                Array.from({ length: 6 }, (_, rowIndex) => (
                  <tr
                    key={`skeleton-${rowIndex}`}
                    aria-label={rowIndex === 0 ? pick('Loading templates', '正在加载模板') : undefined}
                    aria-busy='true'
                    className='border-b last:border-0'
                  >
                    {shownColumns.map((column) => (
                      <td key={column} className={cellPadding}>
                        <Skeleton
                          className={
                            column === 'status'
                              ? 'h-5 w-16 rounded-full'
                              : column === 'version'
                                ? 'h-4 w-10'
                                : column === 'updatedAt'
                                  ? 'h-4 w-32'
                                  : 'h-4 w-28 max-w-full'
                          }
                        />
                      </td>
                    ))}
                    <td className={cellPadding}>
                      <div className='flex items-center gap-2'>
                        <Skeleton className='h-4 w-10' />
                        <Skeleton className='h-4 w-10' />
                      </div>
                    </td>
                  </tr>
                ))}
              {records?.items.length === 0 && (
                <tr>
                  <td
                    colSpan={shownColumns.length + 1}
                    className='p-8 text-center text-muted-foreground'
                  >
                    {pick('No results', '暂无数据')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className='mt-4'>
          <ResultPagination
            page={page}
            size={size}
            total={records?.t ?? 0}
            disabled={loading}
            onPage={setPage}
            onSize={(value) => {
              setSize(value);
              setPage(1);
            }}
          />
        </div>
      </div>
      {confirmDelete && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setConfirmDelete(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>{t('deleteConfirm')}</DialogTitle>
            <span>{confirmDelete.template_id}</span>
            <DialogFooter>
              <Button variant='outline' disabled={busy} onClick={() => setConfirmDelete(undefined)}>
                {t('cancel')}
              </Button>
              <Button
                variant='destructive'
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await request(service + '/' + confirmDelete.id, { method: 'DELETE' });
                    setConfirmDelete(undefined);
                    if (records?.items.length === 1 && page > 1) setPage(page - 1);
                    else setReload((v) => v + 1);
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function Editor({ id }: { id: number }) {
  const t = useText(),
    can = useGrants(),
    auth = useAuth(),
    router = useRouter(),
    { locale: systemLocale, timezone } = useLocale(),
    { catalog } = useCatalogLabels();
  const languages = useMemo(() => enabledMailLanguages(catalog?.locales), [catalog?.locales]);
  const locales = useMemo(() => languages.map((item) => item.tag), [languages]);
  const defaultLocale = catalog?.default_locale || 'zh-CN';
  const owner = auth.user?.id;
  const initialView = useMemo(
    () => readMailTemplateEditorViewPreferences(locales, systemLocale, defaultLocale, { owner }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Read initial view preferences on mount for this template.
    [id]
  );
  const [saved, setSaved] = useState<MailTemplate>(),
    [draft, setDraft] = useState<MailTemplate>(),
    [lang, setLangState] = useState<MailLocale>(initialView.locale);
  const [mode, setMode] = useState<'html' | 'text'>('html'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const [activeTab, setActiveTab] = useState<'content' | 'versions'>('content'),
    [versionRefresh, setVersionRefresh] = useState(0),
    [history, setHistory] = useState<{ key: string; items: Omit<MailVersion, 'content'>[] | null }>(),
    [version, setVersion] = useState<MailVersion>(),
    [narrow, setNarrowState] = useState(initialView.viewport === 'narrow');
  const setLang = useCallback(
    (next: MailLocale) => {
      setLangState(next);
      writeMailTemplateEditorViewPreferences({ locale: next, systemLocale }, { owner });
    },
    [owner, systemLocale]
  );
  const setNarrow = useCallback(
    (isNarrow: boolean) => {
      setNarrowState(isNarrow);
      writeMailTemplateEditorViewPreferences(
        { viewport: isNarrow ? 'narrow' : 'desktop' },
        { owner }
      );
    },
    [owner]
  );
  const prevSystemLocale = useRef(systemLocale);
  useEffect(() => {
    if (prevSystemLocale.current === systemLocale) return;
    prevSystemLocale.current = systemLocale;
    clearMailTemplateEditorLocalePreference({ owner });
    if (locales.includes(systemLocale)) setLangState(systemLocale);
  }, [locales, owner, systemLocale]);
  useEffect(() => {
    if (!locales.includes(lang)) {
      setLangState(
        locales.includes(systemLocale)
          ? systemLocale
          : locales.includes(defaultLocale)
            ? defaultLocale
            : (locales[0] ?? 'zh-CN')
      );
    }
  }, [defaultLocale, lang, locales, systemLocale]);
  const normalizeRecord = useCallback(
    (value: MailTemplate): MailTemplate => ({
      ...value,
      names: normalizeNames(value.names, locales, value.name, defaultLocale),
      content: normalizeContent(value.content, locales)
    }),
    [defaultLocale, locales]
  );
  useEffect(() => {
    setSaved((prev) => (prev ? normalizeRecord(prev) : prev));
    setDraft((prev) => (prev ? normalizeRecord(prev) : prev));
  }, [normalizeRecord]);
  const latest = useRef(draft),
    saving = useRef(false);
  const [tool, setTool] = useState<'send' | 'insert' | 'compare' | 'publish' | 'discard'>();
  const [position, setPosition] = useState({ start: 0, end: 0 });
  const [formatting, setFormatting] = useState(false);
  const [formatError, setFormatError] = useState(false);
  const source = useRef<HTMLTextAreaElement>(null);
  const sourceMode = useRef({ lang, mode });
  const [leave, setLeave] = useState<() => void>();
  const [neighbors, setNeighbors] = useState<number[]>([]);
  const base = service + '/' + id;
  const currentPublication = saved?.published_version ?? 0;
  const historyKey = `${base}/version:${currentPublication}:${versionRefresh}`;
  const versionItems = history?.key === historyKey ? history.items : undefined;
  const mutation = useRef<{ signature: string; key: string } | null>(null);
  useLayoutEffect(() => {
    latest.current = draft;
  }, [draft]);
  useLayoutEffect(() => {
    sourceMode.current = { lang, mode };
  }, [lang, mode]);
  const dirty = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    if (activeTab !== 'versions') return;
    let active = true;
    request<Omit<MailVersion, 'content'>[]>(base + '/version')
      .then((items) => {
        if (active) setHistory({ key: historyKey, items });
      })
      .catch(() => {
        if (active) setHistory({ key: historyKey, items: null });
      });
    return () => {
      active = false;
    };
  }, [activeTab, base, historyKey]);
  useEffect(() => {
    let current = true;
    async function readNavigation() {
      const ids: number[] = [];
      for (let page = 1; current; page++) {
        const records = await request<MailTemplatePage>(service + '?p=' + page + '&s=100');
        ids.push(...records.items.map((template) => template.id));
        if (!records.items.length || ids.length >= records.t) break;
      }
      if (current) setNeighbors(ids);
    }
    void readNavigation().catch(() => {
      if (current) setNeighbors([]);
    });
    return () => {
      current = false;
    };
  }, [id]);
  useEffect(() => {
    if (!dirty) return;
    const intercept = (event: Event) => {
      const detail = (event as CustomEvent<{ path: string; proceed?: () => void }>).detail;
      if (event.type === 'go-cinch-before-tab-close' && detail.path !== route + '?template=' + id)
        return;
      event.preventDefault();
      setLeave(
        () =>
          detail.proceed ??
          (() =>
            window.dispatchEvent(
              new CustomEvent('go-cinch-close-tab', { detail: { path: detail.path } })
            ))
      );
    };
    window.addEventListener('go-cinch-before-tab-close', intercept);
    window.addEventListener('go-cinch-before-navigate', intercept);
    return () => {
      window.removeEventListener('go-cinch-before-tab-close', intercept);
      window.removeEventListener('go-cinch-before-navigate', intercept);
    };
  }, [dirty, id]);
  const editable = Boolean(can('edit'));
  const canPublish = Boolean(can('publish'));
  const canEditTemplateID = Boolean(editable && (!saved?.published_version || canPublish));
  const publishedTemplateIDChanged = Boolean(
    saved?.published_version && draft && draft.template_id.trim() !== saved.template_id.trim()
  );
  const item = draft ? (draft.content[lang] ?? emptyTranslation()) : undefined;
  const [sampleName, setSampleName] = useState<string>();
  const [restoreSource, setRestoreSource] = useState<MailVersion>();
  useEffect(() => {
    let active = true;
    request<MailTemplate>(base)
      .then((record) => {
        if (active) {
          const normalized = normalizeRecord(record);
          setSaved(normalized);
          setDraft(normalized);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [base, retry, normalizeRecord]);
  const preview = useMemo(() => (item ? previewDocument(item, lang) : ''), [item, lang]);
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);
  const save = useCallback(
    async (automatic = false) => {
      const pending = latest.current;
      if (!pending || !saved || saving.current || !editable) return;
      if (automatic && publishedTemplateIDChanged) return;
      const issue = validateTemplate(pending, false, locales);
      if (issue) {
        if (!automatic) {
          setError(t(issue.key));
          setActiveTab('content');
          if ('locale' in issue && issue.locale) setLang(issue.locale);
          if ('field' in issue && (issue.field === 'html' || issue.field === 'text'))
            setMode(issue.field);
        }
        return;
      }
      saving.current = true;
      setBusy(true);
      setError('');
      try {
        const result = await request<MailTemplate>(base, {
          method: 'PATCH',
          body: JSON.stringify({
            names: cleanNames(pending.names, locales),
            ...(canEditTemplateID ? { template_id: pending.template_id.trim() } : {}),
            category: pending.category,
            revision: saved.revision,
            content: cleanContent(pending.content, locales)
          })
        });
        const normalized = normalizeRecord(result);
        setSaved(normalized);
        setDraft((current) =>
          current === pending
            ? normalized
            : current && { ...current, revision: normalized.revision }
        );
        return normalized;
      } catch (err) {
        const reason = (err as { data?: { error_code?: string } }).data?.error_code;
        setError(
          reason === 'MAIL_TEMPLATE_DUPLICATE'
            ? t('duplicate')
            : reason === 'MAIL_TEMPLATE_CONFLICT'
              ? t('conflict')
              : (err as Error).message
        );
      } finally {
        saving.current = false;
        setBusy(false);
      }
    },
    [
      base,
      canEditTemplateID,
      editable,
      locales,
      normalizeRecord,
      publishedTemplateIDChanged,
      saved,
      setLang,
      t
    ]
  );
  useEffect(() => {
    if (!dirty || busy || error || publishedTemplateIDChanged) return;
    const timer = setTimeout(() => void save(true), 500);
    return () => clearTimeout(timer);
  }, [draft, dirty, busy, error, publishedTemplateIDChanged, save]);
  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function post(path: string, data: unknown) {
    const body = JSON.stringify(data),
      signature = path + body;
    if (mutation.current?.signature !== signature)
      mutation.current = { signature, key: crypto.randomUUID() };
    const result = await request<MailTemplate>(base + path, {
      method: 'POST',
      headers: { 'x-idempotent': mutation.current.key },
      body
    });
    mutation.current = null;
    return result;
  }
  const navigation = (
    <div className='flex flex-wrap items-center justify-between gap-3'>
      <Button
        variant='link'
        className='px-0'
        onClick={() => {
          const go = () => {
            clearMailTemplateEditorLocalePreference({ owner });
            router.push(route);
          };
          if (dirty) setLeave(() => go);
          else go();
        }}
      >
        <Icons.arrowLeft />
        {t('back')}
      </Button>
      <div className='flex flex-wrap gap-2'>
        {(['previous', 'next'] as const).map((direction, index) => {
          const at = neighbors.indexOf(id),
            neighbor = at >= 0 ? neighbors[at + (index ? 1 : -1)] : undefined;
          return (
            <Button
              key={direction}
              variant='outline'
              disabled={!neighbor || busy}
              onClick={() => {
                const go = () => router.push(route + '?template=' + neighbor);
                if (dirty) setLeave(() => go);
                else go();
              }}
            >
              {direction === 'previous' && <Icons.chevronLeft />}
              {t(direction)}
              {direction === 'next' && <Icons.chevronRight />}
            </Button>
          );
        })}
      </div>
    </div>
  );
  if (!draft || !saved || !item)
    return (
      <section className='grid min-w-0 gap-5 p-6' aria-busy={!error}>
        {navigation}
        {error ? (
          <div className='flex items-center gap-3 rounded-md border p-3 text-sm' role='status'>
            <span>{error}</span>
            <Button variant='outline' size='sm' onClick={() => setRetry((value) => value + 1)}>
              {t('retry')}
            </Button>
          </div>
        ) : (
          <div className='grid gap-5' aria-hidden='true' inert>
            <div className='flex flex-wrap items-center justify-between gap-4'>
              <div className='space-y-2'>
                <Skeleton className='h-7 w-48' />
                <Skeleton className='h-4 w-32' />
              </div>
              <div className='flex flex-wrap gap-2'>
                {(editable
                  ? (['testSend', 'compare', 'save', 'discardDraft'] as const)
                  : (['compare'] as const)
                ).map((key) => (
                  <Button key={key} variant='outline' disabled>
                    {t(key)}
                  </Button>
                ))}
                {can('publish') && <Button disabled>{t('publish')}</Button>}
              </div>
            </div>
            <div className='flex gap-5 border-b'>
              <button
                type='button'
                disabled
                className='border-b-2 border-primary pb-2.5 text-sm text-primary'
              >
                {t('content')}
              </button>
              <button
                type='button'
                disabled
                className='border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground'
              >
                {t('versions')}
              </button>
            </div>
            <div className='grid min-w-0 items-start gap-4 min-[1051px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]'>
              <div className='grid content-start gap-4 rounded-xl border p-4'>
                <div className='flex items-center justify-between gap-2 border-b pb-3'>
                  <h2 className='font-semibold'>{t('content')}</h2>
                  <Skeleton className='h-7 w-32' />
                </div>
                <div className='grid gap-3 sm:grid-cols-2'>
                  <Skeleton className='h-9' />
                  <Skeleton className='h-9' />
                </div>
                <Skeleton className='h-9' />
                <Skeleton className='h-9' />
                <Skeleton className='h-8 w-44' />
                <Skeleton className='h-72' />
              </div>
              <div className='rounded-xl border p-4'>
                <div className='mb-4 flex items-center justify-between gap-2 border-b pb-3'>
                  <h2 className='font-semibold'>{t('preview')}</h2>
                  <Skeleton className='h-7 w-16' />
                </div>
                <Skeleton className='mb-3 h-5 w-1/2' />
                <Skeleton className='mx-auto h-[650px] w-full max-[1050px]:max-w-[580px]' />
              </div>
            </div>
          </div>
        )}
      </section>
    );
  const readOnly = !editable;
  const languageLabel = mailLanguageLabel(lang, languages, catalog?.locales);
  const headingName =
    draft.names?.[lang]?.trim() ||
    resolveTemplateName(draft, defaultLocale, defaultLocale, locales) ||
    t('untitled');
  const change = (patch: Partial<typeof item>) => {
    setError('');
    setFormatError(false);
    setDraft({ ...draft, content: { ...draft.content, [lang]: { ...item, ...patch } } });
  };
  async function formatSource() {
    if (!item || readOnly || busy || formatting || mode !== 'html' || !item.html.trim()) return;
    const before = item.html;
    const stillEditingSource = () =>
      source.current &&
      sourceMode.current.lang === lang &&
      sourceMode.current.mode === 'html' &&
      (latest.current?.content[lang]?.html ?? '') === before;
    setFormatting(true);
    setFormatError(false);
    try {
      const html = await formatMailHTML(before);
      if (!stillEditingSource()) return;
      setDraft(
        (current) =>
          current && {
            ...current,
            content: {
              ...current.content,
              [lang]: { ...(current.content[lang] ?? emptyTranslation()), html }
            }
          }
      );
      requestAnimationFrame(() => {
        const input = source.current;
        if (!input || sourceMode.current.lang !== lang || sourceMode.current.mode !== 'html')
          return;
        input.focus({ preventScroll: true });
        input.setSelectionRange(0, 0);
        input.scrollTo(0, 0);
      });
    } catch {
      if (stillEditingSource()) setFormatError(true);
    } finally {
      setFormatting(false);
    }
  }
  return (
    <section className='grid min-w-0 gap-5 p-6'>
      {navigation}
      <div className='flex flex-wrap items-center justify-between gap-4'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2.5'>
            <h1 className='min-w-0 text-xl font-semibold wrap-anywhere'>{headingName}</h1>
            <Badge variant='secondary'>
              {t(dirty ? 'dirty' : draft.has_draft ? 'draft' : 'published')}
            </Badge>
            {!editable && <Badge variant='outline'>{t('readonly')}</Badge>}
          </div>
          <p className='mt-1 text-xs text-muted-foreground'>
            {draft.published_version
              ? t('liveVersion').replace('{version}', String(draft.published_version))
              : t('unpublished')}
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          {editable && (
            <Button variant='outline' disabled={busy} onClick={() => setTool('send')}>
              <Icons.send />
              {t('testSend')}
            </Button>
          )}
          <Button variant='outline' disabled={busy} onClick={() => setTool('compare')}>
            <Icons.compare />
            {t('compare')}
          </Button>
          {editable && (
            <Button variant='outline' disabled={!dirty || busy} onClick={() => void save()}>
              {t('save')}
            </Button>
          )}
          {editable && (
            <Button
              variant='destructive'
              disabled={busy || (!dirty && !saved.has_draft) || !saved.published_version}
              onClick={() => setTool('discard')}
            >
              <Icons.undo />
              {t('discardDraft')}
            </Button>
          )}
          {canPublish && (
            <Button
              disabled={busy || (!dirty && !draft.has_draft && draft.published_version > 0)}
              onClick={() => {
                const issue = validateTemplate(draft, true, locales);
                if (issue) {
                  setError(t(issue.key));
                  setActiveTab('content');
                  if ('locale' in issue && issue.locale) setLang(issue.locale);
                  if ('field' in issue && (issue.field === 'html' || issue.field === 'text'))
                    setMode(issue.field);
                  return;
                }
                if (dirty) {
                  void save().then((result) => {
                    if (result && (latest.current === draft || latest.current === result))
                      setTool('publish');
                  });
                } else setTool('publish');
              }}
            >
              {t('publish')}
            </Button>
          )}
        </div>
      </div>
      <div className='flex gap-5 border-b' role='group' aria-label={t('title')}>
        <button
          type='button'
          className='border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary'
          aria-pressed={activeTab === 'content'}
          onClick={() => {
            setVersion(undefined);
            setActiveTab('content');
          }}
        >
          {t('content')}
        </button>
        <button
          type='button'
          className='border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary'
          aria-pressed={activeTab === 'versions'}
          onClick={() => {
            setVersion(undefined);
            setVersionRefresh((value) => value + 1);
            setActiveTab('versions');
          }}
        >
          {t('versions')}
        </button>
      </div>
      {error && (
        <p
          role='alert'
          className='rounded-md border border-destructive/30 p-3 text-sm text-destructive'
        >
          {error}
        </p>
      )}
      {activeTab === 'versions' && (
        <section className='rounded-xl border bg-card' aria-busy={versionItems === undefined}>
          {versionItems === undefined && (
            <div aria-hidden='true'>
              {Array.from({ length: Math.min(3, Math.max(1, currentPublication)) }, (_, index) => (
                <div className='flex flex-wrap items-center justify-between gap-4 border-b p-5 last:border-0' key={index}>
                  <div className='grid gap-2'>
                    <Skeleton className='h-5 w-16' />
                    <Skeleton className='h-4 w-36' />
                  </div>
                  <div className='flex gap-2'>
                    <Button variant='outline' disabled>{t('view')}</Button>
                    {editable && <Button variant='outline' disabled>{t('restore')}</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {versionItems === null && (
            <div role='alert' className='flex items-center justify-between gap-3 p-5'>
              {t('loadFailed')}
              <Button variant='outline' onClick={() => setVersionRefresh((value) => value + 1)}>
                {t('retry')}
              </Button>
            </div>
          )}
          {versionItems?.length === 0 && (
            <p className='py-8 text-center text-sm text-muted-foreground'>{t('noVersions')}</p>
          )}
          {versionItems?.map((v) => (
            <div className='version-row flex flex-wrap items-center justify-between gap-4 border-b p-5 last:border-0' key={v.version}>
              <div className='grid gap-[7px]'>
                <div className='flex flex-wrap items-center gap-2'>
                  <strong>v{v.version}</strong>
                  {v.version === currentPublication && <Badge variant='secondary'>{t('current')}</Badge>}
                </div>
                <time className='text-xs text-muted-foreground'>{adminDate(v.created_at, timezone)}</time>
              </div>
              <div className='flex gap-2'>
                <Button
                  variant='outline'
                  disabled={busy}
                  onClick={() =>
                    void act(async () => setVersion(await request(base + '/version/' + v.version)))
                  }
                >
                  {t('view')}
                </Button>
                {editable && (
                  <Button
                    variant='outline'
                    disabled={busy || dirty}
                    onClick={() =>
                      void act(async () =>
                        setRestoreSource(await request(base + '/version/' + v.version))
                      )
                    }
                  >
                    {t('restore')}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
      {activeTab === 'versions' && version && (
        <VersionPreview
          version={version}
          lang={lang}
          languages={languages}
          onLanguageChange={setLang}
          close={() => setVersion(undefined)}
        />
      )}
      {restoreSource && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setRestoreSource(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>{t('restore')}</DialogTitle>
            <p>
              v{restoreSource.version} ·{' '}
              {resolveTemplateName(restoreSource, lang, defaultLocale, locales)}
            </p>
            <DialogFooter>
              <Button variant='outline' onClick={() => setRestoreSource(undefined)}>
                {t('cancel')}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const result = await request<MailTemplate>(base, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        names: cleanNames(
                          normalizeNames(
                            restoreSource.names,
                            locales,
                            restoreSource.name,
                            defaultLocale
                          ),
                          locales
                        ),
                        category: restoreSource.category,
                        content: cleanContent(
                          normalizeContent(restoreSource.content, locales),
                          locales
                        ),
                        revision: saved.revision
                      })
                    });
                    const normalized = normalizeRecord(result);
                    setSaved(normalized);
                    setDraft(normalized);
                    setRestoreSource(undefined);
                  })
                }
              >
                {t('restore')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {activeTab === 'content' && (
        <div className='grid min-w-0 items-start gap-4 min-[1051px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]'>
          <div className='grid min-w-0 content-start gap-4 rounded-xl border p-4'>
            <div className='flex flex-wrap items-center justify-between gap-2 border-b pb-3'>
              <h2 className='font-semibold'>{t('content')}</h2>
              <div className='flex flex-wrap gap-2'>
                {languages.map((l) => (
                  <Button
                    size='sm'
                    variant={lang === l.tag ? 'default' : 'outline'}
                    key={l.tag}
                    aria-pressed={lang === l.tag}
                    onClick={() => {
                      setLang(l.tag);
                      setFormatError(false);
                    }}
                  >
                    {l.name}
                  </Button>
                ))}
              </div>
            </div>
            <div className='grid gap-3 sm:grid-cols-2'>
              <label className='grid gap-2 text-sm'>
                {t('name')}
                <Input
                  value={draft.names?.[lang] ?? ''}
                  maxLength={100}
                  disabled={readOnly}
                  onChange={(e) => {
                    setError('');
                    setDraft({
                      ...draft,
                      names: { ...(draft.names ?? {}), [lang]: e.target.value }
                    });
                  }}
                />
              </label>
              <div className='grid gap-2 text-sm'>
                <Label htmlFor='mail-editor-category'>{t('category')}</Label>
                <StyledSelect
                  id='mail-editor-category'
                  ariaLabel={t('category')}
                  disabled={readOnly}
                  value={draft.category}
                  onChange={(value) => setDraft({ ...draft, category: value as MailCategory })}
                  options={categories.map((c) => ({ value: c, label: t(c) }))}
                />
              </div>
            </div>
            <div className='grid gap-2 text-sm'>
              <label className='grid gap-2 text-sm'>
                {t('templateID')}
                <Input
                  value={draft.template_id}
                  maxLength={100}
                  disabled={readOnly || !canEditTemplateID}
                  onChange={(e) => {
                    setError('');
                    setDraft({ ...draft, template_id: e.target.value });
                  }}
                />
              </label>
              {saved.published_version > 0 && !canPublish ? (
                <p className='text-xs text-muted-foreground'>{t('templateIDPublishRequired')}</p>
              ) : publishedTemplateIDChanged ? (
                <p className='text-xs text-muted-foreground'>
                  {t('templateIDPublishedChangeHint')}
                </p>
              ) : null}
            </div>
            <Label htmlFor='mail-subject'>{t('subject')}</Label>
            <Input
              id='mail-subject'
              value={item.subject}
              maxLength={500}
              disabled={readOnly}
              onChange={(e) => change({ subject: e.target.value })}
            />
            <div className='flex gap-2'>
              {(['html', 'text'] as const).map((key) => (
                <Button
                  key={key}
                  variant={mode === key ? 'default' : 'outline'}
                  aria-pressed={mode === key}
                  onClick={() => {
                    setMode(key);
                    setFormatError(false);
                  }}
                >
                  {t(key)}
                </Button>
              ))}
            </div>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-sm font-medium'>
                {languageLabel} · {t(mode)}
              </span>
              {!readOnly && mode === 'html' && (
                <div className='flex flex-wrap items-center gap-2'>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={busy || formatting || !item.html.trim()}
                      aria-busy={formatting}
                      onClick={() => void formatSource()}
                    >
                      {t('formatHTML')}
                    </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={busy}
                    onClick={() => {
                      setPosition({
                        start: source.current?.selectionStart ?? 0,
                        end: source.current?.selectionEnd ?? 0
                      });
                      setTool('insert');
                    }}
                  >
                    {t('insertParameter')}
                  </Button>
                </div>
              )}
            </div>
            <Textarea
              ref={source}
              aria-label={t(mode)}
              spellCheck={false}
              className='h-72 field-sizing-fixed resize-y overflow-auto font-mono'
              readOnly={readOnly}
              value={item[mode]}
              onChange={(e) => change({ [mode]: e.target.value })}
            />
            {formatError && (
              <p role='alert' className='text-sm text-destructive'>
                {t('formatFailed')}
              </p>
            )}
            {mode === 'html' && (
              <div className='flex flex-wrap gap-2 empty:hidden'>
                {parameterNames(item.html).map((name) => (
                  <button
                    key={name}
                    type='button'
                    className='inline-flex min-w-0 max-w-full items-center gap-2 rounded-md border px-2 py-1 text-start text-xs text-primary hover:bg-accent'
                    aria-label={t('locate').replace('{name}', name)}
                    onClick={() => {
                      if (!readOnly && !busy) setSampleName(name);
                      const pos = item.html.indexOf('{{' + name + '}}');
                      if (pos >= 0) {
                        source.current?.focus();
                        source.current?.setSelectionRange(pos, pos + name.length + 4);
                      }
                    }}
                  >
                    <code className='wrap-anywhere'>{name}</code>
                    <span aria-hidden='true'>·</span>
                    <span className='truncate text-muted-foreground'>{item.preview_values?.[name] ?? t('missingPreview')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className='min-w-0 rounded-xl border p-4'>
            <div className='mb-4 flex items-center justify-between gap-2 border-b pb-3'>
              <h2 className='font-semibold'>
                {languageLabel} · {t('preview')}
              </h2>
              <div className='flex gap-2'>
                <Button
                  size='icon-sm'
                  aria-label={t('desktop')}
                  aria-pressed={!narrow}
                  title={t('desktop')}
                  variant={narrow ? 'outline' : 'default'}
                  onClick={() => setNarrow(false)}
                >
                  <Icons.desktop />
                </Button>
                <Button
                  size='icon-sm'
                  aria-label={t('narrow')}
                  aria-pressed={narrow}
                  title={t('narrow')}
                  variant={narrow ? 'default' : 'outline'}
                  onClick={() => setNarrow(true)}
                >
                  <Icons.mobile />
                </Button>
              </div>
            </div>
            <p className='preview-subject mb-3 text-sm wrap-anywhere'>
              {t('previewTitle')}: {renderSubject(item)}
            </p>
            <div className='-mx-4 -mb-4 rounded-b-xl bg-muted/40 p-4'>
              <iframe
                sandbox='allow-popups allow-popups-to-escape-sandbox'
                title={t('preview')}
                srcDoc={preview}
                referrerPolicy='no-referrer'
                className={cn(
                  'mx-auto h-[650px] w-full rounded-md bg-white max-[1050px]:max-w-[580px]',
                  narrow && 'max-w-80 max-[1050px]:max-w-80'
                )}
              />
            </div>
          </div>
        </div>
      )}
      {!!leave && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLeave(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>{t('unsaved')}</DialogTitle>
            <DialogFooter>
              <Button variant='outline' onClick={() => setLeave(undefined)}>
                {t('cancel')}
              </Button>
              <Button
                onClick={() => {
                  const go = leave;
                  setLeave(undefined);
                  go();
                }}
              >
                {t('discard')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {sampleName && editable && (
        <InsertParameter
          existing={sampleName}
          draft={draft}
          lang={lang}
          languages={languages}
          field={mode}
          start={0}
          end={0}
          apply={setDraft}
          close={() => setSampleName(undefined)}
        />
      )}
      {tool === 'send' && editable && (
        <SendTest
          draft={draft}
          language={lang}
          languages={languages}
          close={() => setTool(undefined)}
        />
      )}
      {tool === 'insert' && !readOnly && (
        <InsertParameter
          draft={draft}
          lang={lang}
          languages={languages}
          field={mode}
          start={position.start}
          end={position.end}
          apply={setDraft}
          close={() => setTool(undefined)}
        />
      )}
      {tool === 'compare' && (
        <CompareDraft draft={draft} languages={languages} close={() => setTool(undefined)} />
      )}
      {(tool === 'publish' || tool === 'discard') && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setTool(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>{t(tool === 'publish' ? 'publishConfirm' : 'discardDraft')}</DialogTitle>
            {tool === 'discard' && <p>{t('discardDraftHint')}</p>}
            <DialogFooter>
              <Button variant='outline' disabled={busy} onClick={() => setTool(undefined)}>
                {t('cancel')}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const publishing = tool === 'publish';
                    setTool(undefined);
                    const result = publishing
                      ? await post('/publish', { revision: saved.revision })
                      : await request<MailTemplate>(base, {
                          method: 'PATCH',
                          body: JSON.stringify({ revision: saved.revision, discard_draft: true })
                        });
                    const normalized = normalizeRecord(result);
                    setSaved(normalized);
                    setDraft(normalized);
                  })
                }
              >
                {t(tool === 'publish' ? 'publish' : 'discardDraft')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function VersionPreview({
  version,
  lang,
  languages,
  onLanguageChange,
  close
}: {
  version: MailVersion;
  lang: MailLocale;
  languages: MailLanguageOption[];
  onLanguageChange: (locale: MailLocale) => void;
  close: () => void;
}) {
  const t = useText();
  const item = version.content[lang] ?? emptyTranslation(),
    preview = useMemo(() => previewDocument(item, lang), [item, lang]);
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className='sm:max-w-[800px]'>
        <DialogTitle>v{version.version}</DialogTitle>
        <div className='flex flex-wrap gap-2'>
          {languages.map((l) => (
            <Button
              variant={lang === l.tag ? 'default' : 'outline'}
              aria-pressed={lang === l.tag}
              key={l.tag}
              onClick={() => onLanguageChange(l.tag)}
            >
              {l.name}
            </Button>
          ))}
        </div>
        <p className='font-medium'>{item.subject}</p>
        <iframe
          title={t('preview')}
          sandbox='allow-popups allow-popups-to-escape-sandbox'
          referrerPolicy='no-referrer'
          srcDoc={preview}
          className='h-[min(560px,65vh)] w-full rounded bg-white'
        />
      </DialogContent>
    </Dialog>
  );
}
