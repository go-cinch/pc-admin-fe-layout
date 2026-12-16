'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { request } from '@/features/auth/api';
import { useLocale } from '@/features/i18n/locale-context';
import {
  ActionGroupCatalogError,
  applyGroupOrder,
  changePermissionGroup,
  groupNames,
  groupWords,
  pendingGroupRenames,
  recordGroupRename,
  removePermissionGroup,
  type PermissionGroupType
} from '@/features/permissions/action-group-model';
import { AdminConfirm, useAdminText } from '@/features/system/components/admin-ui';
import groupPreview from './data/permission-groups.json';
import type { useCatalogDraft } from './use-catalog-draft';

const isValidActionGroup = (word: string, scope?: string) =>
  word.length <= 128 &&
  /^[a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*){2,}$/.test(word) &&
  (!scope || word.startsWith(`${scope}:`));

const previewGroups = process.env.NODE_ENV === 'development' ? groupPreview.groups : [];
const previewGroup = (word: string) => previewGroups.find((group) => group.key === word);

export default function GroupWorkspace({
  workspace
}: {
  workspace: ReturnType<typeof useCatalogDraft>;
}) {
  const { locale } = useLocale();
  const textLabel = useAdminText();
  const state = workspace.draft!;
  const document = state.document;
  const ui = state.ui;

  const [usage, setUsage] = useState<{ name: string; count: number }[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dragged, setDragged] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{ key: string; edge: 'before' | 'after' }>();
  const [formFailed, setFormFailed] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const [removeTarget, setRemoveTarget] = useState('');
  const ignoreClick = useRef(false);

  const editing = ui.groupEditor !== null;
  const original = ui.groupEditor?.original || undefined;
  const editable = workspace.canEdit && !loading && !failed;

  const refreshCounts = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const catalogSync =
      workspace.canEdit && !ui.resourceEditor && !ui.groupEditor && !ui.buffer
        ? workspace.refresh().then((latest) => {
            if (latest) workspace.rebase(latest);
          })
        : Promise.resolve();
    try {
      const result = await request<{ groups: { name: string; count: number }[] }>(
        '/action/summary?f=groups'
      );
      setUsage(result.groups);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
    await catalogSync;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.canEdit, !!ui.groupEditor, !!ui.resourceEditor, !!ui.buffer]);

  useEffect(() => {
    if (!editing) {
      void refreshCounts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const namesForGroup = useCallback(
    (word: string) => {
      const names = groupNames(document, word);
      const fallback = previewGroup(word)?.names as Record<string, string> | undefined;
      return Object.fromEntries(
        document.locales.map((l) => [l.tag, names[l.tag] || fallback?.[l.tag] || ''])
      );
    },
    [document]
  );

  const renames = useMemo(
    () => pendingGroupRenames(state.base, document, ui.groupRenames),
    [state.base, document, ui.groupRenames]
  );

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of usage) {
      const key = renames[item.name] ?? item.name;
      counts.set(key, (counts.get(key) ?? 0) + item.count);
    }
    const words = [...new Set([...counts.keys(), ...groupWords(document)])];
    return applyGroupOrder(
      words.map((name) => ({ name, count: counts.get(name) ?? 0 })),
      document.group_order ?? []
    );
  }, [usage, renames, document]);

  const totalCount = useMemo(
    () => usage.reduce((sum, g) => sum + g.count, 0),
    [usage]
  );

  const selected = ui.group || undefined;
  const current = groups.find((g) => g.name === selected);

  const displayName = useCallback(
    (word: string) => {
      const values = namesForGroup(word);
      return (
        values[locale] ||
        values[document.default_locale] ||
        Object.values(values).find(Boolean) ||
        word
      );
    },
    [namesForGroup, locale, document.default_locale]
  );

  useEffect(() => {
    if (!editing && groups.length && !groups.some((g) => g.name === selected)) {
      workspace.mutate((d) => {
        d.ui.group = groups[0]?.name ?? '';
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, groups, selected]);

  function groupType(word: string): PermissionGroupType {
    return (
      ui.groupTypes[word] ??
      (previewGroup(word)?.type as PermissionGroupType | undefined) ??
      0
    );
  }

  function groupTypeLabel(word: string) {
    const keys = [
      'action-editor.groupTypeNormal',
      'action-editor.groupTypeDefault',
      'action-editor.groupTypeRisk'
    ];
    return textLabel(keys[groupType(word)] ?? keys[0]!);
  }

  function startEdit(word?: string) {
    setFormFailed('');
    setDuplicate(false);
    workspace.mutate((draft) => {
      draft.ui.groupEditor = {
        original: word ?? '',
        word: word ?? '',
        names: word ? namesForGroup(word) : {},
        type: word ? groupType(word) : 0,
        isDefault: word ? document.group_defaults?.[word] === true : false,
        attempted: false
      };
    });
  }

  const existingWords = useMemo(
    () => [
      ...new Set([
        ...groups.map((g) => g.name),
        ...Object.entries(ui.groupRenames)
          .filter(([, to]) => to !== original)
          .map(([from]) => from)
      ])
    ],
    [groups, ui.groupRenames, original]
  );

  function saveOrder(order: string[]) {
    if (order.every((key, i) => key === groups[i]?.name)) return;
    workspace.mutate((draft) => {
      draft.document.group_order = order;
    });
  }

  function handleSaveGroup() {
    if (!editable || !ui.groupEditor) return;
    const editor = ui.groupEditor;
    const trimmed = editor.word.trim();
    const invalidWord = !isValidActionGroup(trimmed, original?.split(':')[0]);
    const isDup = duplicate || (trimmed !== original && existingWords.includes(trimmed));
    const missingDefault = !editor.names[document.default_locale]?.trim();

    workspace.mutate((draft) => {
      if (draft.ui.groupEditor) draft.ui.groupEditor.attempted = true;
    });
    setFormFailed('');
    if (invalidWord || isDup || missingDefault) return;

    try {
      const next = changePermissionGroup(
        document,
        original,
        trimmed,
        editor.names,
        editor.isDefault ?? false
      );
      workspace.mutate((draft) => {
        draft.document = next;
        if (original && original !== trimmed) {
          delete draft.ui.groupTypes[original];
          draft.ui.groupRenames = recordGroupRename(
            draft.ui.groupRenames,
            original,
            trimmed
          );
        }
        draft.ui.groupTypes[trimmed] = editor.type ?? 0;
        draft.ui.group = trimmed;
        draft.ui.groupEditor = null;
      });
    } catch (error) {
      if (error instanceof ActionGroupCatalogError) {
        if (error.reason === 'groupExists') setDuplicate(true);
        else setFormFailed(error.reason);
      } else {
        setFormFailed('groupUpdateFailed');
      }
    }
  }

  const editorWordError = (() => {
    const editor = ui.groupEditor;
    if (!editor?.attempted) return '';
    const trimmed = editor.word.trim();
    if (!isValidActionGroup(trimmed, original?.split(':')[0])) {
      return 'action-editor.invalidGroupWord';
    }
    if (duplicate || (trimmed !== original && existingWords.includes(trimmed))) {
      return 'action-editor.groupExists';
    }
    return '';
  })();

  const renaming =
    !!original &&
    !!ui.groupEditor?.word.trim() &&
    ui.groupEditor.word.trim() !== original;

  const canDrag = editable && !editing && !loading;

  return (
    <div className='grid grid-cols-1 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]'>
      <nav
        aria-label={textLabel('system-insights.businessGroups')}
        data-testid='management-permission-groups'
        className='min-w-0 rounded-lg border bg-card p-3'
      >
        <div className='mb-2 flex items-center gap-2 ps-2'>
          <h2 className='flex-1 text-xs font-medium text-muted-foreground'>
            {textLabel('system-insights.businessGroups')}
          </h2>
          {editable && (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              disabled={editing}
              aria-label={textLabel('action-editor.createGroup')}
              onClick={() => startEdit()}
              className='h-7 px-2 text-xs'
            >
              <Icons.add className='size-3.5' />
              {textLabel('system.common.create')}
            </Button>
          )}
        </div>

        <button
          type='button'
          disabled={editing}
          aria-pressed={!selected}
          onClick={() => {
            if (!ignoreClick.current) {
              workspace.mutate((d) => {
                d.ui.group = '';
              });
            }
          }}
          className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start text-xs transition ${
            !selected
              ? 'bg-primary/10 font-medium text-primary'
              : 'hover:bg-primary/5 hover:text-primary'
          }`}
        >
          <span className='min-w-0 flex-1 break-words'>
            {textLabel('system-insights.allGroups')}
          </span>
          <b className='shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums'>
            {loading || failed ? '—' : totalCount}
          </b>
        </button>

        <div className='mt-1 max-h-[clamp(360px,52vh,620px)] space-y-0.5 overflow-auto py-0.5'>
          {groups.map((group) => {
            const isSelected = selected === group.name;
            const edge = dropTarget?.key === group.name ? dropTarget.edge : undefined;
            return (
              <div
                key={group.name}
                data-testid='permission-group-row'
                draggable={canDrag}
                onDragStart={(event) => {
                  if (!canDrag) {
                    event.preventDefault();
                    return;
                  }
                  setDragged(group.name);
                  ignoreClick.current = true;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', group.name);
                }}
                onDragOver={(event) => {
                  if (!canDrag || !dragged || dragged === group.name) {
                    setDropTarget(undefined);
                    return;
                  }
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  const bounds = event.currentTarget.getBoundingClientRect();
                  setDropTarget({
                    key: group.name,
                    edge: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after'
                  });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!dragged || !dropTarget || !canDrag) return;
                  const order = groups.map((g) => g.name).filter((k) => k !== dragged);
                  const idx = order.indexOf(dropTarget.key);
                  if (idx !== -1) {
                    order.splice(idx + (dropTarget.edge === 'after' ? 1 : 0), 0, dragged);
                    saveOrder(order);
                  }
                  setDragged(undefined);
                  setDropTarget(undefined);
                  setTimeout(() => {
                    ignoreClick.current = false;
                  }, 0);
                }}
                onDragEnd={() => {
                  setDragged(undefined);
                  setDropTarget(undefined);
                  setTimeout(() => {
                    ignoreClick.current = false;
                  }, 0);
                }}
                className={`relative flex min-h-11 items-center rounded-md transition ${
                  isSelected
                    ? 'bg-primary/10 text-primary'
                    : 'hover:bg-primary/5 hover:text-primary'
                } ${dragged === group.name ? 'opacity-40' : ''}`}
              >
                {edge && (
                  <span
                    aria-hidden='true'
                    className={`pointer-events-none absolute inset-x-1 h-0.5 bg-primary ${
                      edge === 'before' ? 'top-0' : 'bottom-0'
                    }`}
                  />
                )}
                <button
                  type='button'
                  disabled={editing}
                  aria-pressed={isSelected}
                  aria-label={textLabel('system-insights.selectGroup', {
                    name: displayName(group.name)
                  })}
                  title={
                    editable
                      ? textLabel('action-editor.reorderGroup', {
                          name: displayName(group.name)
                        })
                      : undefined
                  }
                  aria-keyshortcuts={editable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
                  onClick={() => {
                    if (!ignoreClick.current) {
                      workspace.mutate((d) => {
                        d.ui.group = group.name;
                      });
                    }
                  }}
                  onKeyDown={(event) => {
                    if (
                      !canDrag ||
                      !event.altKey ||
                      !['ArrowUp', 'ArrowDown'].includes(event.key)
                    )
                      return;
                    event.preventDefault();
                    const order = groups.map((g) => g.name);
                    const idx = order.indexOf(group.name);
                    const nextIdx = idx + (event.key === 'ArrowUp' ? -1 : 1);
                    if (idx !== -1 && nextIdx >= 0 && nextIdx < order.length) {
                      [order[idx], order[nextIdx]] = [order[nextIdx]!, order[idx]!];
                      saveOrder(order);
                    }
                  }}
                  className='flex min-h-11 flex-1 items-center gap-1.5 px-2.5 py-2 text-start text-xs disabled:cursor-not-allowed'
                >
                  {editable && (
                    <Icons.gripVertical
                      aria-hidden='true'
                      className='h-4 w-3 shrink-0 cursor-grab text-muted-foreground opacity-60'
                    />
                  )}
                  <span className='min-w-0 flex-1 break-words'>{displayName(group.name)}</span>
                  <b className='shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums'>
                    {loading || failed ? '—' : group.count}
                  </b>
                </button>
              </div>
            );
          })}
        </div>
      </nav>

      <section className='min-w-0 rounded-lg border bg-card p-5 sm:p-6'>
        {failed && (
          <div className='mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-200'>
            <span className='inline-flex items-center gap-2'>
              <Icons.alertCircle aria-hidden='true' className='size-4 shrink-0' />
              {textLabel('action-editor.groupCountsFailed')}
            </span>
            <Button type='button' variant='outline' size='sm' onClick={() => void refreshCounts()}>
              {textLabel('developer.retry')}
            </Button>
          </div>
        )}

        {editing && ui.groupEditor ? (
          <form
            data-testid='permission-group-form'
            className='space-y-5'
            onSubmit={(event) => {
              event.preventDefault();
              handleSaveGroup();
            }}
          >
            <header className='mb-2'>
              <h2 className='text-lg font-semibold'>
                {textLabel(original ? 'action-editor.editGroup' : 'action-editor.createGroup')}
              </h2>
            </header>

            <div className='space-y-1.5'>
              <label className='block text-sm font-medium'>
                <span className='me-1 text-destructive'>*</span>
                {textLabel('action-editor.groupWord')}
              </label>
              <Input
                maxLength={128}
                disabled={!editable}
                value={ui.groupEditor.word}
                aria-invalid={!!editorWordError}
                placeholder={textLabel('action-editor.groupWordPlaceholder', {
                  scope: ui.scope || 'admin'
                })}
                onChange={(event) => {
                  const val = event.target.value;
                  setDuplicate(false);
                  workspace.mutate((draft) => {
                    if (draft.ui.groupEditor) draft.ui.groupEditor.word = val;
                  });
                }}
              />
              {editorWordError && (
                <p role='alert' className='text-xs text-destructive'>
                  {textLabel(editorWordError)}
                </p>
              )}
              {original && (
                <div className='space-y-2 pt-1'>
                  <p className='text-xs text-muted-foreground'>
                    {textLabel('action-editor.groupWordHint')}
                  </p>
                  {renaming && (
                    <div role='status' aria-live='polite' className='rounded-md border bg-muted/50 p-3 text-xs'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <code className='break-all'>{original}</code>
                        <span>→</span>
                        <code className='break-all font-medium text-primary'>
                          {ui.groupEditor.word.trim()}
                        </code>
                      </div>
                      <p className='mt-1.5 text-muted-foreground'>
                        {textLabel('action-editor.groupRenameDraftHint')}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className='space-y-1.5'>
              <label className='block text-sm font-medium'>
                {textLabel('action-editor.groupType')}
              </label>
              <div
                role='group'
                data-testid='permission-group-type'
                aria-label={textLabel('action-editor.groupType')}
                className='inline-flex rounded-md bg-muted p-0.5'
              >
                {(
                  [
                    [0, 'action-editor.groupTypeNormal'],
                    [1, 'action-editor.groupTypeDefault'],
                    [2, 'action-editor.groupTypeRisk']
                  ] as const
                ).map(([typeValue, labelKey]) => (
                  <button
                    key={typeValue}
                    type='button'
                    disabled={!editable}
                    aria-pressed={(ui.groupEditor?.type ?? 0) === typeValue}
                    onClick={() =>
                      workspace.mutate((draft) => {
                        if (draft.ui.groupEditor) draft.ui.groupEditor.type = typeValue;
                      })
                    }
                    className={`rounded px-3 py-1.5 text-sm font-medium transition ${
                      (ui.groupEditor?.type ?? 0) === typeValue
                        ? 'bg-background text-primary shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {textLabel(labelKey)}
                  </button>
                ))}
              </div>
              <p className='text-xs text-muted-foreground'>
                {textLabel('action-editor.groupTypePreviewHint')}
              </p>
            </div>

            <div className='space-y-1.5'>
              <div className='text-sm font-medium'>{textLabel('action-editor.groupIsDefault')}</div>
              <div data-testid='permission-group-default'>
                <Switch
                  disabled={!editable}
                  checked={ui.groupEditor.isDefault ?? false}
                  aria-label={textLabel('action-editor.groupIsDefault')}
                  onCheckedChange={(checked) =>
                    workspace.mutate((draft) => {
                      if (draft.ui.groupEditor) draft.ui.groupEditor.isDefault = checked;
                    })
                  }
                />
              </div>
              <p className='text-xs leading-relaxed text-muted-foreground'>
                {textLabel('action-editor.groupDefaultHint')}
              </p>
            </div>

            <div className='space-y-3'>
              <div className='text-sm font-medium'>{textLabel('action-editor.groupNames')}</div>
              <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
                {document.locales.map((lang) => {
                  const isDefaultLang = lang.tag === document.default_locale;
                  const missing =
                    !!ui.groupEditor?.attempted &&
                    isDefaultLang &&
                    !ui.groupEditor.names[lang.tag]?.trim();
                  return (
                    <div key={lang.tag} className='min-w-0 space-y-1.5'>
                      <label className='flex flex-wrap items-center gap-1.5 text-sm'>
                        {isDefaultLang && <span className='text-destructive'>*</span>}
                        <span>{lang.name}</span>
                        <span className='text-xs text-muted-foreground'>{lang.tag}</span>
                        {isDefaultLang ? (
                          <Badge variant='secondary' className='text-[11px]'>
                            {textLabel('action-editor.defaultLanguage')}
                          </Badge>
                        ) : !lang.enabled ? (
                          <Badge variant='outline' className='text-[11px]'>
                            {textLabel('action-editor.disabledLanguage')}
                          </Badge>
                        ) : null}
                      </label>
                      <Input
                        disabled={!editable}
                        aria-invalid={missing}
                        placeholder={textLabel('action-editor.groupNamePlaceholder')}
                        value={ui.groupEditor?.names[lang.tag] ?? ''}
                        onChange={(event) => {
                          const val = event.target.value;
                          workspace.mutate((draft) => {
                            if (draft.ui.groupEditor) {
                              draft.ui.groupEditor.names[lang.tag] = val;
                            }
                          });
                        }}
                      />
                      {missing && (
                        <p role='alert' className='text-xs text-destructive'>
                          {textLabel('action-editor.groupNameRequired')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {formFailed && (
              <p role='alert' className='text-sm text-destructive'>
                {textLabel(`action-editor.${formFailed}`)}
              </p>
            )}

            <div className='flex justify-end gap-2 pt-2'>
              <Button
                type='button'
                variant='outline'
                onClick={() =>
                  workspace.mutate((draft) => {
                    draft.ui.groupEditor = null;
                  })
                }
              >
                {textLabel('system-editor.cancel')}
              </Button>
              <Button type='submit' disabled={!editable}>
                {textLabel(original ? 'system-editor.save' : 'system.common.create')}
              </Button>
            </div>
          </form>
        ) : current ? (
          <>
            <header className='mb-6 flex flex-wrap items-center gap-3'>
              <h2 className='min-w-0 flex-1 text-lg font-semibold'>{displayName(current.name)}</h2>
              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  size='icon-sm'
                  disabled={loading}
                  title={textLabel('system.common.refresh')}
                  aria-label={textLabel('system.common.refresh')}
                  onClick={() => void refreshCounts()}
                >
                  <Icons.refresh className='size-4' />
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={!editable}
                  onClick={() => startEdit(current.name)}
                >
                  <Icons.pencil className='size-4' />
                  {textLabel('system.common.edit')}
                </Button>
                {!loading && !failed && current.count === 0 && (
                  <Button
                    type='button'
                    variant='destructive'
                    size='sm'
                    disabled={!editable}
                    onClick={() => setRemoveTarget(current.name)}
                  >
                    <Icons.trash className='size-4' />
                    {textLabel('system.common.delete')}
                  </Button>
                )}
              </div>
            </header>

            <dl className='grid grid-cols-1 gap-x-4 gap-y-4 text-sm sm:grid-cols-[120px_minmax(0,1fr)]'>
              <dt className='text-muted-foreground'>{textLabel('action-editor.groupWord')}</dt>
              <dd className='break-words'>{current.name}</dd>

              <dt className='text-muted-foreground'>{textLabel('action-editor.groupType')}</dt>
              <dd data-testid='permission-group-type-value'>
                <Badge
                  variant='outline'
                  className={
                    groupType(current.name) === 2
                      ? 'border-destructive/40 bg-destructive/10 text-destructive'
                      : groupType(current.name) === 1
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : ''
                  }
                >
                  {groupTypeLabel(current.name)}
                </Badge>
              </dd>

              <dt className='text-muted-foreground'>{textLabel('action-editor.groupIsDefault')}</dt>
              <dd data-testid='permission-group-default-value'>
                <Badge
                  variant='outline'
                  className={
                    document.group_defaults?.[current.name]
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : ''
                  }
                >
                  {textLabel(
                    document.group_defaults?.[current.name]
                      ? 'action-editor.groupDefaultYes'
                      : 'action-editor.groupDefaultNo'
                  )}
                </Badge>
                <p className='mt-2 text-xs leading-relaxed text-muted-foreground'>
                  {textLabel('action-editor.groupDefaultHint')}
                </p>
              </dd>

              <dt className='text-muted-foreground'>
                {textLabel('action-editor.groupPermissionCount')}
              </dt>
              <dd>
                <Badge variant='secondary'>{loading || failed ? '—' : current.count}</Badge>
              </dd>
            </dl>
          </>
        ) : (
          <p className='py-12 text-center text-sm text-muted-foreground'>
            {textLabel('action-editor.selectGroup')}
          </p>
        )}
      </section>

      <AdminConfirm
        open={!!removeTarget}
        title={textLabel('action-editor.deleteGroup')}
        description={textLabel('action-editor.deleteGroupConfirm', {
          name: removeTarget ? displayName(removeTarget) : ''
        })}
        confirmLabel={textLabel('system.common.delete')}
        cancelLabel={textLabel('system-editor.cancel')}
        busy={false}
        onClose={() => setRemoveTarget('')}
        onConfirm={() => {
          const word = removeTarget;
          setRemoveTarget('');
          if (!word || !editable) return;
          workspace.mutate((draft) => {
            delete draft.ui.groupTypes[word];
            draft.document = removePermissionGroup(draft.document, word);
          });
        }}
      />
    </div>
  );
}
