'use client';

import { useState } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  AdminConfirm,
  AdminDrawer,
  useAdminText
} from '@/features/system/components/admin-ui';
import ResultPagination from '@/features/system/components/result-pagination';
import {
  assign,
  at,
  editor,
  messageCategories,
  messagePaths,
  type Catalog,
  type EditorUI
} from './catalog-model';

export default function CatalogMessages({
  catalog,
  ui,
  disabled,
  onMutateUI,
  onMutateCatalog,
  onOpenResources
}: {
  catalog: Catalog;
  ui: EditorUI;
  disabled: boolean;
  onMutateUI: (mutate: (ui: EditorUI) => void) => void;
  onMutateCatalog: (mutate: (catalog: Catalog, ui: EditorUI) => void) => void;
  onOpenResources: () => void;
}) {
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const [deleting, setDeleting] = useState<string[]>();
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [bufferError, setBufferError] = useState('');
  const [pageSize, setPageSize] = useState(20);

  const category = messageCategories.includes(ui.category) ? ui.category : 'frontend';
  const query = ui.messageQuery.trim().toLocaleLowerCase();

  const rows = Array.from(
    new Map(
      ['zh-CN', 'en-US']
        .flatMap((locale) => messagePaths(catalog.messages[locale]?.[category]))
        .map((path) => [JSON.stringify(path), path])
    ).values(),
    (path) => {
      const key = path.join('.');
      const zh = String(at(catalog.messages, ['zh-CN', category, ...path]) ?? '');
      const en = String(at(catalog.messages, ['en-US', category, ...path]) ?? '');
      return { key, path, zh, en, missing: !zh || !en };
    }
  ).filter(
    ({ key, zh, en, missing }) =>
      (!ui.missingOnly || missing) &&
      (!query || [key, zh, en].some((v) => v.toLocaleLowerCase().includes(query)))
  );

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, ui.messagePage), pages);
  const shown = rows.slice((page - 1) * pageSize, page * pageSize);

  function applyBuffer() {
    const b = ui.buffer;
    if (!b || b.kind !== 'message') return;
    const path = b.key.split('.');
    if (
      path.some(
        (key) =>
          !key.trim() || ['__proto__', 'constructor', 'prototype'].includes(key)
      )
    ) {
      setBufferError('invalid');
      return;
    }
    if (
      ['zh-CN', 'en-US'].some(
        (locale) => at(catalog.messages, [locale, b.category, ...path]) !== undefined
      )
    ) {
      setBufferError('duplicate');
      return;
    }
    for (let i = 1; i < path.length; i++) {
      if (
        ['zh-CN', 'en-US'].some(
          (locale) =>
            typeof at(catalog.messages, [locale, b.category, ...path.slice(0, i)]) ===
            'string'
        )
      ) {
        setBufferError('pathCollision');
        return;
      }
    }
    setBufferError('');
    onMutateCatalog((doc, nextUI) => {
      assign(doc.messages, ['zh-CN', b.category, ...path], b.zh);
      assign(doc.messages, ['en-US', b.category, ...path], b.en);
      nextUI.buffer = null;
    });
  }

  return (
    <div className='space-y-4'>
      <header>
        <h2 className='text-lg font-semibold'>{t('messages')}</h2>
        <p className='mt-1 text-[13px] text-muted-foreground'>{t('messagesDescription')}</p>
      </header>

      <div className='flex flex-wrap items-start gap-3 rounded-lg border border-primary/25 bg-primary/5 p-4'>
        <Icons.info aria-hidden='true' className='mt-0.5 size-4 shrink-0 text-primary' />
        <div className='min-w-0 flex-1'>
          <div className='text-sm font-medium'>{t('resourceNamesShared')}</div>
          <p className='mt-1 text-xs text-muted-foreground'>{t('resourceNamesSharedHint')}</p>
        </div>
        <Button type='button' variant='link' size='sm' onClick={onOpenResources}>
          {t('openResourceCatalog')}
        </Button>
      </div>

      <div className='rounded-lg border p-4'>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-3'>
          <div className='flex shrink-0 items-center gap-2'>
            <span className='text-sm' id='developer-message-category'>
              {t('category')}
            </span>
            <div
              role='group'
              aria-labelledby='developer-message-category'
              aria-describedby='developer-message-category-hint'
              className='inline-flex rounded-md bg-muted p-0.5'
            >
              {messageCategories.map((value) => (
                <button
                  key={value}
                  type='button'
                  aria-pressed={category === value}
                  data-testid={`catalog-category-${value}`}
                  onClick={() =>
                    onMutateUI((next) => {
                      next.category = value;
                      next.messagePage = 1;
                    })
                  }
                  className={`rounded px-3 py-1 text-sm font-medium transition ${
                    category === value
                      ? 'bg-background text-primary shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className='flex min-w-56 flex-1 items-center gap-2 text-sm'>
            <label htmlFor='developer-message-query' className='shrink-0'>
              {t('keyword')}
            </label>
            <div className='relative min-w-0 flex-1'>
              <Input
                id='developer-message-query'
                aria-label={t('searchMessages')}
                placeholder={t('searchMessages')}
                value={ui.messageQuery}
                className='pe-8'
                onChange={(event) => {
                  const val = event.target.value;
                  onMutateUI((next) => {
                    next.messageQuery = val;
                    next.messagePage = 1;
                  });
                }}
              />
              {ui.messageQuery && (
                <button
                  type='button'
                  aria-label={textLabel('system.common.reset')}
                  onClick={() =>
                    onMutateUI((next) => {
                      next.messageQuery = '';
                      next.messagePage = 1;
                    })
                  }
                  className='absolute inset-y-0 end-0 grid w-8 place-items-center text-muted-foreground hover:text-foreground'
                >
                  <Icons.close aria-hidden='true' className='size-3.5' />
                </button>
              )}
            </div>
          </div>

          <label className='flex shrink-0 items-center gap-2 text-sm'>
            <Switch
              checked={ui.missingOnly}
              aria-label={t('missingOnly')}
              onCheckedChange={(checked) =>
                onMutateUI((next) => {
                  next.missingOnly = checked;
                  next.messagePage = 1;
                })
              }
            />
            <span>{t('missingOnly')}</span>
          </label>
        </div>
        <p id='developer-message-category-hint' className='mt-3 text-xs text-muted-foreground'>
          {t(`messageCategoryHint.${category}`)}
        </p>
      </div>

      <section className='space-y-4 rounded-lg border p-4'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Button
            type='button'
            size='sm'
            disabled={disabled}
            data-testid='add-message'
            onClick={() => {
              setBufferError('');
              onMutateUI((next) => {
                next.bufferScroll = 0;
                next.buffer = { ...editor('message'), category };
              });
            }}
          >
            {t('addMessage')}
          </Button>
          <span className='text-xs text-muted-foreground'>{t('inlineHint')}</span>
        </div>

        <div className='overflow-x-auto'>
          <table className='w-full min-w-[640px] text-start text-sm' data-testid='messages-table'>
            <thead className='border-b bg-muted/40 text-xs text-muted-foreground'>
              <tr>
                <th className='w-1/4 px-3 py-2.5 text-start font-medium'>{t('messageKey')}</th>
                <th className='min-w-40 px-3 py-2.5 text-start font-medium'>
                  {t('zh')} <code className='font-normal'>zh-CN</code>
                </th>
                <th className='min-w-40 px-3 py-2.5 text-start font-medium'>
                  English <code className='font-normal'>en-US</code>
                </th>
                <th className='w-24 px-3 py-2.5 text-start font-medium'>{t('status')}</th>
                <th className='w-20 px-3 py-2.5 text-start font-medium'>{t('actions')}</th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {shown.map(({ key, path, zh, en, missing }) => (
                <tr key={key} data-message-key={key} className='align-top'>
                  <td className='px-3 py-2.5'>
                    <code className='block break-all text-xs'>{key}</code>
                    <small className='text-xs text-muted-foreground'>{category}</small>
                  </td>
                  <td className='px-3 py-2.5'>
                    <Textarea
                      rows={1}
                      disabled={disabled}
                      aria-label={`${key} zh-CN`}
                      value={zh}
                      className={`min-h-8 max-h-24 resize-y text-sm ${
                        !zh ? 'border-amber-500/80' : ''
                      }`}
                      onChange={(event) => {
                        const val = event.target.value;
                        onMutateCatalog((doc) => {
                          assign(doc.messages, ['zh-CN', category, ...path], val);
                        });
                      }}
                    />
                    {!zh && (
                      <small className='mt-1 block text-xs text-amber-700 dark:text-amber-400'>
                        {t('translation')}
                      </small>
                    )}
                  </td>
                  <td className='px-3 py-2.5'>
                    <Textarea
                      rows={1}
                      disabled={disabled}
                      aria-label={`${key} en-US`}
                      value={en}
                      className={`min-h-8 max-h-24 resize-y text-sm ${
                        !en ? 'border-amber-500/80' : ''
                      }`}
                      onChange={(event) => {
                        const val = event.target.value;
                        onMutateCatalog((doc) => {
                          assign(doc.messages, ['en-US', category, ...path], val);
                        });
                      }}
                    />
                    {!en && (
                      <small className='mt-1 block text-xs text-amber-700 dark:text-amber-400'>
                        {t('translation')}
                      </small>
                    )}
                  </td>
                  <td className='px-3 py-2.5'>
                    <Badge
                      variant={missing ? 'outline' : 'secondary'}
                      className={
                        missing
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }
                    >
                      {t(missing ? 'missing' : 'complete')}
                    </Badge>
                  </td>
                  <td className='px-3 py-2.5 whitespace-nowrap'>
                    <Button
                      type='button'
                      variant='link'
                      size='sm'
                      disabled={disabled}
                      className='h-auto p-0 text-destructive'
                      onClick={() => setDeleting(path)}
                    >
                      {t('delete')}
                    </Button>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={5} className='px-3 py-8 text-center text-muted-foreground'>
                    {t('empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {rows.length > 0 && (
          <div className='pt-1'>
            <ResultPagination
              page={page}
              size={pageSize}
              total={rows.length}
              onPage={(nextPage) =>
                onMutateUI((next) => {
                  next.messagePage = nextPage;
                })
              }
              onSize={(nextSize) => {
                setPageSize(nextSize);
                onMutateUI((next) => {
                  next.messagePage = 1;
                });
              }}
            />
          </div>
        )}
      </section>

      <AdminDrawer
        open={ui.buffer?.kind === 'message'}
        title={t('addMessage')}
        onClose={() => setDiscardPrompt(true)}
      >
        {ui.buffer?.kind === 'message' && (
          <div data-testid='message-editor' className='space-y-4'>
            <div className='space-y-1.5'>
              <div className='text-sm font-medium'>{t('category')}</div>
              <div role='group' aria-label={t('category')} className='inline-flex rounded-md bg-muted p-0.5'>
                {messageCategories.map((cat) => (
                  <button
                    key={cat}
                    type='button'
                    disabled={disabled}
                    aria-pressed={ui.buffer?.category === cat}
                    onClick={() =>
                      onMutateUI((next) => {
                        if (next.buffer) next.buffer.category = cat;
                      })
                    }
                    className={`rounded px-3 py-1 text-sm font-medium transition ${
                      ui.buffer?.category === cat
                        ? 'bg-background text-primary shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <p className='text-xs text-muted-foreground'>
                {t(`messageCategoryHint.${ui.buffer.category}`)}
              </p>
            </div>

            <div className='space-y-1.5'>
              <label className='block text-sm font-medium'>
                <span className='me-1 text-destructive'>*</span>
                {t('messageKey')}
              </label>
              <Input
                data-testid='message-key'
                aria-label={t('identifier')}
                disabled={disabled}
                aria-invalid={!!bufferError}
                value={ui.buffer.key}
                onChange={(event) => {
                  const val = event.target.value;
                  setBufferError('');
                  onMutateUI((next) => {
                    if (next.buffer) next.buffer.key = val;
                  });
                }}
              />
              <p className={bufferError ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                {bufferError ? t(bufferError) : t('messagePathHint')}
              </p>
            </div>

            <div className='space-y-1.5'>
              <label className='block text-sm font-medium'>{t('zh')}</label>
              <Textarea
                rows={3}
                data-testid='message-zh'
                aria-label={t('zh')}
                disabled={disabled}
                value={ui.buffer.zh}
                onChange={(event) => {
                  const val = event.target.value;
                  onMutateUI((next) => {
                    if (next.buffer) next.buffer.zh = val;
                  });
                }}
              />
            </div>

            <div className='space-y-1.5'>
              <label className='block text-sm font-medium'>English</label>
              <Textarea
                rows={3}
                data-testid='message-en'
                aria-label='English'
                disabled={disabled}
                value={ui.buffer.en}
                onChange={(event) => {
                  const val = event.target.value;
                  onMutateUI((next) => {
                    if (next.buffer) next.buffer.en = val;
                  });
                }}
              />
            </div>

            <p className='text-xs text-muted-foreground'>{t('bufferSaved')}</p>

            <div className='flex justify-end gap-2 pt-2'>
              <Button type='button' variant='outline' onClick={() => setDiscardPrompt(true)}>
                {t('cancel')}
              </Button>
              <Button
                type='button'
                disabled={disabled}
                data-testid='apply-message'
                onClick={applyBuffer}
              >
                {t('applyDraft')}
              </Button>
            </div>
          </div>
        )}
      </AdminDrawer>

      <AdminConfirm
        open={!!deleting}
        title={t('deleteConfirm')}
        description={deleting?.join('.')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        busy={false}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => {
          if (deleting && !disabled) {
            onMutateCatalog((doc) => {
              for (const locale of Object.keys(doc.messages)) {
                assign(doc.messages, [locale, category, ...deleting], undefined);
              }
            });
          }
          setDeleting(undefined);
        }}
      />

      <AdminConfirm
        open={discardPrompt}
        title={t('discardForm')}
        description={t('discardFormHint')}
        confirmLabel={t('discard')}
        cancelLabel={t('continue')}
        busy={false}
        onClose={() => setDiscardPrompt(false)}
        onConfirm={() => {
          setDiscardPrompt(false);
          onMutateUI((next) => {
            next.buffer = null;
          });
        }}
      />
    </div>
  );
}
