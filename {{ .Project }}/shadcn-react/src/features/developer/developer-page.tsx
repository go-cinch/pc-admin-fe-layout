'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import PageContainer from '@/components/layout/page-container';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { adminDate } from '@/features/admin/model';
import { useLocale } from '@/features/i18n/locale-context';
import { legacyGroupRenames } from '@/features/permissions/action-group-model';
import { AdminConfirm, AdminDrawer, useAdminText } from '@/features/system/components/admin-ui';
import CatalogDiff from './catalog-diff';
import CatalogLanguages from './catalog-languages';
import CatalogMessages from './catalog-messages';
import { assign, isCatalog, normalizeCatalog, type Catalog } from './catalog-model';
import CatalogResources from './catalog-resources';
import CatalogScopes from './catalog-scopes';
import GroupWorkspace from './group-workspace';
import { legacyResourceRenames, pendingResourceRenames, readRenameMap } from './resource-renames';
import { useCatalogDraft } from './use-catalog-draft';

export default function DeveloperPage() {
  const draft = useCatalogDraft();
  const { pick, timezone } = useLocale();
  const textLabel = useAdminText();
  const t = (key: string, params?: Record<string, string | number>) =>
    textLabel(`developer.${key}`, params);

  const fileRef = useRef<HTMLInputElement>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [confirm, setConfirm] = useState<'publish' | 'discard' | 'leave' | 'import'>();
  const [pendingNavigation, setPendingNavigation] = useState<() => void>();
  const [pendingImport, setPendingImport] = useState<{
    document: Catalog;
    groupRenames: Record<string, string>;
    resourceRenames: Record<string, string>;
    featureRenames: Record<string, string>;
  }>();

  const document = draft.draft?.document;
  const ui = draft.draft?.ui;
  const disabled = !draft.canEdit;
  const errors = draft.problems.filter((problem) => !problem.warning);

  function navigate(action: () => void) {
    if (ui?.resourceEditor) {
      setPendingNavigation(() => action);
      setConfirm('leave');
    } else {
      action();
    }
  }

  useEffect(() => {
    if (!ui?.resourceEditor) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const navigation = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest('a');
      if (
        anchor?.href &&
        new URL(anchor.href).origin === location.origin &&
        new URL(anchor.href).pathname !== location.pathname
      ) {
        event.preventDefault();
        setPendingNavigation(() => () => {
          location.href = anchor.href;
        });
        setConfirm('leave');
      }
    };
    const beforeNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ path: string; proceed: () => void }>).detail;
      if (detail.path === '/system/developer') return;
      event.preventDefault();
      setPendingNavigation(() => detail.proceed);
      setConfirm('leave');
    };
    const closeTab = (event: Event) => {
      const path = (event as CustomEvent<{ path: string }>).detail.path;
      if (path === '/system/developer') {
        event.preventDefault();
        setPendingNavigation(() => () => {
          window.dispatchEvent(new CustomEvent('go-cinch-close-tab', { detail: { path } }));
        });
        setConfirm('leave');
      }
    };
    window.addEventListener('go-cinch-before-navigate', beforeNavigate);
    window.addEventListener('go-cinch-before-tab-close', closeTab);
    window.addEventListener('beforeunload', unload);
    window.document.addEventListener('click', navigation, true);
    return () => {
      window.removeEventListener('go-cinch-before-navigate', beforeNavigate);
      window.removeEventListener('go-cinch-before-tab-close', closeTab);
      window.removeEventListener('beforeunload', unload);
      window.document.removeEventListener('click', navigation, true);
    };
  }, [!!ui?.resourceEditor]);

  function exportDraft() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(draft.draft, null, 2)], { type: 'application/json' })
    );
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = 'metadata-draft.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importDraft(file?: File) {
    if (!file || !draft.draft || !draft.canEdit) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('size');
      const value: unknown = JSON.parse(await file.text());
      let imported: Catalog | undefined;
      let groupRenames: Record<string, string> = {};
      let resourceRenames: Record<string, string> = {};
      let featureRenames: Record<string, string> = {};
      if (isCatalog(value)) imported = value;
      else if (
        value &&
        typeof value === 'object' &&
        'document' in value &&
        isCatalog((value as { document: unknown }).document)
      ) {
        imported = (value as { document: Catalog }).document;
        const importedUI = (value as { ui?: Record<string, unknown> }).ui;
        if (importedUI && typeof importedUI === 'object') {
          resourceRenames = readRenameMap(importedUI.resourceRenames);
          featureRenames = readRenameMap(importedUI.featureRenames);
          if (
            importedUI.groupRenames &&
            typeof importedUI.groupRenames === 'object' &&
            !Array.isArray(importedUI.groupRenames)
          ) {
            const entries = Object.entries(importedUI.groupRenames);
            if (entries.some(([, v]) => typeof v !== 'string')) throw new Error('groupRenames');
            groupRenames = Object.fromEntries(entries) as Record<string, string>;
          }
        }
      }
      if (!imported) throw new Error('schema');
      groupRenames = {
        ...legacyGroupRenames(draft.draft.base, imported),
        ...groupRenames
      };
      const renames = legacyResourceRenames(draft.draft.base, imported);
      resourceRenames = { ...renames.resources, ...resourceRenames };
      featureRenames = { ...renames.features, ...featureRenames };
      const pending = pendingResourceRenames(
        draft.draft.base,
        imported,
        resourceRenames,
        featureRenames
      );
      setPendingImport({
        document: normalizeCatalog(imported),
        groupRenames,
        resourceRenames: pending.resources,
        featureRenames: pending.features
      });
      setConfirm('import');
    } catch {
      toast.error(t('importFailed'));
    }
  }

  return (
    <PageContainer pageTitle={t('title')} pageDescription={t('subtitle')} access={draft.canRead}>
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-5 py-4'>
          {(draft.draft || draft.storageError) && (
            <div className='grid gap-1'>
              <span
                role='status'
                aria-live='polite'
                data-testid='draft-status'
                className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                  draft.storageError || draft.external
                    ? 'text-destructive'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {draft.external || draft.storageError ? (
                  <Icons.alertCircle className='size-4 shrink-0' />
                ) : (
                  <Icons.circleCheck className='size-4 shrink-0' />
                )}
                {t(
                  draft.external
                    ? 'externalDraft'
                    : draft.storageError
                      ? 'saveFailed'
                      : 'savedLocally'
                )}
              </span>
              {draft.draft?.savedAt ? (
                <small className='text-xs text-muted-foreground'>
                  {t('lastSaved')} {adminDate(draft.draft.savedAt, timezone)}
                </small>
              ) : null}
            </div>
          )}

          <div className='ms-auto flex flex-wrap gap-2'>
            <Button
              type='button'
              variant='outline'
              disabled={!document}
              onClick={() => setInfoOpen(true)}
            >
              <Icons.fileEdit className='size-4' />
              {t('localDraft')}
            </Button>
            <Button
              type='button'
              variant='outline'
              data-testid='compare-online'
              disabled={!document || draft.loading}
              onClick={() =>
                navigate(() => {
                  draft.mutate((d) => {
                    d.ui.tab = 'diff';
                  });
                  void draft.refresh();
                })
              }
            >
              <Icons.compare className='size-4' />
              {t('compareOnline')}
              <Badge variant='secondary'>{draft.changes.length}</Badge>
            </Button>
            <Button
              type='button'
              data-testid='submit-catalog'
              aria-busy={draft.publishing}
              disabled={
                disabled ||
                draft.storageError ||
                !draft.online ||
                !draft.changes.length ||
                !!ui?.buffer ||
                !!ui?.resourceEditor ||
                !!ui?.groupEditor
              }
              onClick={() =>
                void draft.preparePublish().then((latest) => {
                  if (latest) setConfirm('publish');
                })
              }
            >
              <Icons.upload className='size-4' />
              {t('submit')}
            </Button>
          </div>
        </div>

        {draft.error && (
          <div
            role='alert'
            className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive'
          >
            <span className='inline-flex items-center gap-2'>
              <Icons.alertCircle aria-hidden='true' className='size-4 shrink-0' />
              {t(
                ['gateway', 'loadFailed'].includes(draft.error)
                  ? document
                    ? 'loadFailed'
                    : 'initialLoadFailed'
                  : draft.error
              )}
            </span>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={draft.loading}
              onClick={() => void (document ? draft.refresh() : draft.initialize())}
            >
              {t('retry')}
            </Button>
          </div>
        )}

        {draft.storageError && !draft.external && (
          <div
            role='alert'
            className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive'
          >
            <span className='inline-flex items-center gap-2'>
              <Icons.alertCircle aria-hidden='true' className='size-4 shrink-0' />
              {t('storageFailedHint')}
            </span>
            <div className='flex flex-wrap gap-2'>
              <Button type='button' variant='outline' size='sm' onClick={draft.persistCurrent}>
                {t('retry')}
              </Button>
              <Button type='button' variant='outline' size='sm' onClick={exportDraft}>
                {t('exportDraft')}
              </Button>
            </div>
          </div>
        )}

        {draft.external && (
          <div
            role='alert'
            className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200'
          >
            <span className='inline-flex items-center gap-2'>
              <Icons.alertCircle aria-hidden='true' className='size-4 shrink-0' />
              {t('externalHint')}
            </span>
            <div className='flex flex-wrap gap-2'>
              <Button type='button' variant='outline' size='sm' onClick={exportDraft}>
                {t('exportMine')}
              </Button>
              <Button
                type='button'
                size='sm'
                data-testid='load-external-draft'
                onClick={() => navigate(() => void draft.initialize())}
              >
                {t('loadExternal')}
              </Button>
            </div>
          </div>
        )}

        {draft.loading && !document ? (
          <div
            data-testid='catalog-page-skeleton'
            className='min-h-[400px] overflow-hidden rounded-lg border bg-card'
            aria-busy='true'
          >
            <div className='flex gap-3 border-b px-4 py-3 sm:px-6' aria-hidden='true'>
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className='h-6 w-20' />
              ))}
            </div>
            <div
              className='grid gap-5 p-4 sm:p-6 lg:grid-cols-[18rem_1fr]'
              aria-hidden='true'
            >
              <div className='space-y-3 rounded-lg border p-3'>
                <div className='flex items-center justify-between gap-2'>
                  <Skeleton className='h-5 w-24' />
                  <Skeleton className='h-8 w-20' />
                </div>
                {Array.from({ length: 6 }, (_, index) => (
                  <Skeleton key={index} className='h-9 w-full' />
                ))}
              </div>
              <div className='space-y-4 rounded-lg border p-5'>
                <Skeleton className='h-6 w-44' />
                <div className='grid gap-3 sm:grid-cols-2'>
                  <Skeleton className='h-16 w-full' />
                  <Skeleton className='h-16 w-full' />
                </div>
                <Skeleton className='h-28 w-full' />
                <Skeleton className='h-24 w-full' />
              </div>
            </div>
          </div>
        ) : (
          document &&
          ui &&
          draft.draft && (
            <>
              <div className='max-h-[max(400px,calc(100dvh-320px))] min-h-[400px] min-w-0 overflow-auto rounded-lg border bg-card'>
                <div
                  role='tablist'
                  className='no-scrollbar sticky top-0 z-10 flex gap-2 overflow-x-auto border-b bg-card px-4 sm:px-6'
                >
                  {(
                    [
                      ['languages', t('languages'), Icons.language],
                      ['scopes', t('scopes'), Icons.layers],
                      ['resources', t('resources'), Icons.hierarchy],
                      ['groups', t('permissionGroups'), Icons.key],
                      ['messages', t('messages'), Icons.messageText],
                      ['diff', t('diff'), Icons.compare]
                    ] as const
                  ).map(([key, title, TabIcon]) => (
                    <Button
                      key={key}
                      type='button'
                      role='tab'
                      id={`developer-tab-${key}`}
                      aria-controls={`developer-panel-${key}`}
                      aria-selected={ui.tab === key}
                      variant='ghost'
                      className='h-12 shrink-0 rounded-none border-b-2 border-b-transparent hover:bg-transparent aria-selected:border-b-primary aria-selected:text-primary'
                      onClick={() =>
                        navigate(() =>
                          draft.mutate((d) => {
                            d.ui.tab = key;
                          })
                        )
                      }
                    >
                      <TabIcon className='size-4' />
                      {title}
                    </Button>
                  ))}
                </div>

                <section
                  role='tabpanel'
                  aria-labelledby={`developer-tab-${ui.tab}`}
                  id={`developer-panel-${ui.tab}`}
                  className='p-4 sm:p-6'
                >
                  {ui.tab === 'languages' && (
                    <CatalogLanguages
                      catalog={document}
                      disabled={disabled}
                      onChange={(mutate) =>
                        draft.mutate((d) => {
                          mutate(d.document);
                        })
                      }
                    />
                  )}

                  {ui.tab === 'scopes' && (
                    <CatalogScopes
                      catalog={document}
                      scopeAccess={draft.scopeAccess}
                      newScope={ui.newScope ?? ''}
                      disabled={disabled}
                      onChangeNewScope={(val) =>
                        draft.mutate((d) => {
                          d.ui.newScope = val;
                        })
                      }
                      onChange={(mutate) =>
                        draft.mutate((d) => {
                          mutate(d.document);
                        })
                      }
                    />
                  )}

                  {ui.tab === 'resources' && (
                    <CatalogResources
                      draft={draft.draft}
                      disabled={disabled}
                      navigate={navigate}
                      onMutate={draft.mutate}
                    />
                  )}

                  {ui.tab === 'groups' && <GroupWorkspace workspace={draft} />}

                  {ui.tab === 'messages' && (
                    <CatalogMessages
                      catalog={document}
                      ui={ui}
                      disabled={disabled}
                      onMutateUI={(mutate) =>
                        draft.mutate((d) => {
                          mutate(d.ui);
                        })
                      }
                      onMutateCatalog={(mutate) =>
                        draft.mutate((d) => {
                          mutate(d.document, d.ui);
                        })
                      }
                      onOpenResources={() =>
                        navigate(() =>
                          draft.mutate((d) => {
                            d.ui.tab = 'resources';
                          })
                        )
                      }
                    />
                  )}

                  {ui.tab === 'diff' &&
                    (draft.online ? (
                      <CatalogDiff
                        base={draft.draft.base}
                        document={document}
                        online={draft.online}
                        ui={ui}
                        changes={draft.changes}
                        conflicts={draft.conflicts}
                        problems={draft.problems}
                        fetchedAt={draft.fetchedAt}
                        disabled={disabled}
                        loading={draft.loading}
                        onRefresh={() => void draft.refresh()}
                        onRebase={(next) => {
                          if (!draft.online) return;
                          draft.mutate((d) => {
                            d.base = structuredClone(draft.online!);
                            d.document = next;
                          });
                        }}
                        onMutateUI={(mutate) =>
                          draft.mutate((d) => {
                            mutate(d.ui);
                          })
                        }
                        onRevertChange={(path, before) =>
                          draft.mutate((d) => {
                            assign(d.document, path, before);
                          })
                        }
                      />
                    ) : (
                      !draft.error && (
                        <div className='space-y-3 py-12 text-center'>
                          <p className='text-sm text-muted-foreground'>{t('loadFailed')}</p>
                          <Button type='button' variant='outline' onClick={() => void draft.refresh()}>
                            {t('retry')}
                          </Button>
                        </div>
                      )
                    ))}
                </section>
              </div>

              <footer className='flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground'>
                <span className='inline-flex items-center gap-1.5'>
                  <Icons.hardDrive className='size-4 shrink-0' />
                  {t('localOnlyHint')}
                </span>
                <div className='flex items-center gap-4 tabular-nums'>
                  <span>
                    {t('pending')} <strong>{draft.pending.length}</strong>
                  </span>
                  <span className={errors.length ? 'text-destructive' : undefined}>
                    {t('errors')} <strong>{errors.length}</strong>
                  </span>
                  <span
                    className={
                      draft.conflicts.length ? 'text-amber-700 dark:text-amber-400' : undefined
                    }
                  >
                    {t('conflicts')} <strong>{draft.conflicts.length}</strong>
                  </span>
                </div>
              </footer>
            </>
          )
        )}
      </div>

      <AdminDrawer open={infoOpen} title={t('localDraft')} onClose={() => setInfoOpen(false)}>
        <div className='space-y-4 text-sm' data-testid='catalog-local-draft'>
          <div className='flex flex-wrap gap-2'>
            <Badge variant='outline' className='font-mono'>
              METADATA
            </Badge>
            <Badge variant='outline'>schema v2</Badge>
          </div>
          <div
            className={`flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-sm ${
              draft.storageError
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {draft.storageError ? (
              <Icons.alertCircle aria-hidden='true' className='size-4 shrink-0' />
            ) : (
              <Icons.circleCheck aria-hidden='true' className='size-4 shrink-0' />
            )}
            <span>{t(draft.storageError ? 'saveFailed' : 'savedLocally')}</span>
          </div>
          <p>
            {t('lastSaved')}
            <br />
            <span className='text-muted-foreground'>
              {draft.draft?.savedAt ? adminDate(draft.draft.savedAt, timezone) : '—'}
            </span>
          </p>
          <p>
            {t('pending')} {draft.pending.length}
          </p>
          <div>
            <h3 className='mb-2 font-semibold'>{t('restoreIncludes')}</h3>
            <ul className='list-disc space-y-1 ps-5 text-muted-foreground'>
              <li>{t('restoreFields')}</li>
              <li>{t('restoreNavigation')}</li>
              <li>{t('restoreEditor')}</li>
            </ul>
          </div>
          <p className='text-xs text-muted-foreground'>{t('storageIsolation')}</p>
          <div className='flex flex-wrap gap-2'>
            <Button type='button' variant='outline' onClick={exportDraft}>
              {t('exportDraft')}
            </Button>
            <Button
              type='button'
              variant='outline'
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
            >
              {t('import')}
            </Button>
          </div>
          <input
            hidden
            ref={fileRef}
            type='file'
            accept='.json,application/json'
            data-testid='import-catalog-draft'
            onChange={(event) => {
              void importDraft(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <div>
            <Button
              type='button'
              variant='destructive'
              disabled={disabled || !draft.online}
              onClick={() => setConfirm('discard')}
            >
              {t('discardDraft')}
            </Button>
          </div>
        </div>
      </AdminDrawer>

      <AdminConfirm
        open={!!confirm}
        confirmLabel={
          confirm === 'publish'
            ? t('submit')
            : confirm === 'leave'
              ? t('discardAndLeave')
              : confirm === 'discard'
                ? t('discard')
                : confirm === 'import'
                  ? t('import')
                  : undefined
        }
        cancelLabel={confirm === 'leave' ? t('continue') : t('cancel')}
        title={t(
          confirm === 'publish'
            ? 'submitConfirm'
            : confirm === 'leave'
              ? 'unsavedNodeTitle'
              : confirm === 'import'
                ? 'importConfirm'
                : 'discardConfirm'
        )}
        description={
          confirm === 'publish'
            ? `${t('submitConfirmHint')} ${draft.changes.length}`
            : confirm === 'leave'
              ? t('unsavedNodeHint')
              : confirm === 'import'
                ? t('importHint')
                : t('discardHint')
        }
        busy={draft.publishing}
        onClose={() => {
          setConfirm(undefined);
          setPendingImport(undefined);
        }}
        onConfirm={() => {
          if (confirm === 'publish') {
            void draft.publish().then((saved) => {
              if (saved) toast.success(t('submitSuccess'));
            });
          } else if (confirm === 'import' && pendingImport) {
            const payload = pendingImport;
            setPendingImport(undefined);
            draft.mutate((state) => {
              state.document = payload.document;
              state.ui.groupRenames = payload.groupRenames;
              state.ui.resourceRenames = payload.resourceRenames;
              state.ui.featureRenames = payload.featureRenames;
              state.ui.buffer = null;
              state.ui.resourceEditor = null;
              state.ui.groupEditor = null;
              state.ui.tab = 'diff';
            });
          } else if (confirm === 'discard') {
            draft.discard();
          } else if (confirm === 'leave') {
            draft.mutate((d) => {
              d.ui.resourceEditor = null;
            });
            pendingNavigation?.();
          }
          setConfirm(undefined);
        }}
      />
    </PageContainer>
  );
}
