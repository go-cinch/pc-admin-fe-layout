'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useLocale } from '@/features/i18n/locale-context';
import { resourceBreadcrumb } from '@/features/permissions/resource-catalog';
import { resourceChildren } from '@/features/permissions/resource-order';
import { supportsResourceReferences } from '@/features/permissions/resource-references';
import { useAdminText } from '@/features/system/components/admin-ui';
import { StyledSelect } from '@/features/system/components/record-selects';
import {
  text,
  type Catalog,
  type ResourceEditor as Editor,
  type ResourceFeatureDraft
} from './catalog-model';
import { resourceTypeChangeIssue } from './resource-editor-model';
import ResourceReferencePicker from './resource-reference-picker';

const methods = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'HEAD', 'OPTIONS'].map((value) => ({
  value,
  label: value
}));

function OpIcon({ op, className = 'size-4' }: { op: string; className?: string }) {
  if (op === 'read') return <Icons.eye aria-hidden='true' className={className} />;
  if (op === 'create') return <Icons.add aria-hidden='true' className={className} />;
  if (op === 'update') return <Icons.pencil aria-hidden='true' className={className} />;
  if (op === 'delete') return <Icons.trash aria-hidden='true' className={className} />;
  return <Icons.bolt aria-hidden='true' className={className} />;
}

export default function ResourceNodeEditor({
  catalog,
  scope,
  editor,
  disabled,
  error,
  errorPath,
  onChange,
  onSave,
  onCancel
}: {
  catalog: Catalog;
  scope: string;
  editor: Editor;
  disabled: boolean;
  error: string;
  errorPath: string;
  onChange: (editor: Editor) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { locale } = useLocale();
  const textLabel = useAdminText();
  const t = (key: string, params?: Record<string, string | number>) =>
    textLabel(`developer.${key}`, params);
  const rootRef = useRef<HTMLElement>(null);
  const [expandedEntries, setExpandedEntries] = useState<number[]>(() =>
    editor.entries.length > 0 ? [0] : []
  );
  const [expandedFeatures, setExpandedFeatures] = useState<Record<string, number[]>>({});

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, []);

  const update = (patch: Partial<Editor>) => onChange({ ...editor, ...patch });

  const conflictingPaths = useMemo(() => {
    const conflicts = new Map<string, string>();
    const seen = new Map<string, string>();
    const visit = (entryScope: string, key: string, rawPath: string) => {
      const normalized = rawPath.trim();
      if (!entryScope || !normalized) return;
      const id = `${entryScope}:${normalized}`;
      const owner = seen.get(id);
      if (owner) {
        conflicts.set(key, owner);
        if (!conflicts.has(owner)) conflicts.set(owner, key);
      } else {
        seen.set(id, key);
      }
    };
    for (const [resource, node] of Object.entries(catalog.resource_catalog.resources)) {
      if (resource === editor.original) continue;
      const entryScope = resource.split(':')[0] ?? '';
      for (const [key, entry] of Object.entries(node.entries ?? {})) {
        visit(entryScope, key, entry.path);
      }
    }
    for (const entry of editor.entries) {
      visit(scope, entry.key, entry.path);
    }
    return conflicts;
  }, [catalog, scope, editor]);
  const hasPathConflict = editor.entries.some((entry) => conflictingPaths.has(entry.key));

  const siblings = useMemo(
    () => resourceChildren(catalog.resource_catalog, editor.parent, scope),
    [catalog.resource_catalog, editor.parent, scope]
  );
  const positionCount =
    siblings.filter((item) => !(item.kind === 'node' && item.key === editor.original)).length + 1;
  const initialPosition = editor.original
    ? siblings.findIndex((item) => item.kind === 'node' && item.key === editor.original) + 1
    : positionCount;

  const referenceCollection = supportsResourceReferences({
    kind: editor.nodeKind,
    parent: editor.parent,
    references: editor.references
  });

  const typeChangeIssue = resourceTypeChangeIssue(
    catalog,
    editor,
    editor.nodeKind === 'resource' ? 'directory' : 'resource'
  );
  const typeChangeError = [
    'directoryTypeHasChildren',
    'directoryTypeHasReferences',
    'resourceTypeHasConfiguration',
    'rootTypeFixed'
  ].includes(error);
  const identifierError =
    /^(nodeIdentifier|directoryIdentifier|resourceIdentifier)/.test(error) ||
    (error === 'duplicate' && errorPath === editor.key);

  const section = editor.editorTab || 'basic';
  const activeOperation =
    editor.editorOperation || editor.operations[0] || catalog.operations[0] || 'read';

  const activeFeatures = editor.features
    .map((feature, index) => ({ feature, index }))
    .filter(({ feature }) => feature.operation === activeOperation);

  useEffect(() => {
    setExpandedFeatures((prev) => {
      if (prev[activeOperation] !== undefined) return prev;
      const first = activeFeatures[0]?.index;
      return { ...prev, [activeOperation]: first !== undefined ? [first] : [] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOperation]);

  const label = (key: string) =>
    text(catalog, locale, 'resources', key) || text(catalog, 'en-US', 'resources', key) || key;

  const parentOptions = useMemo(() => {
    const items = Object.entries(catalog.resource_catalog.resources)
      .filter(([key, node]) => {
        if (node.kind !== 'directory' || !key.startsWith(`${scope}:`)) return false;
        const seen = new Set<string>();
        for (
          let current: string | undefined = key;
          current;
          current = catalog.resource_catalog.resources[current]?.parent
        ) {
          if (current === editor.original || seen.has(current)) return false;
          seen.add(current);
        }
        return true;
      })
      .map(([value]) => ({
        value,
        label: resourceBreadcrumb(catalog.resource_catalog, value, label)
      }));
    return [{ value: '', label: t('rootDirectory') }, ...items];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, scope, editor.original, locale]);

  const operationOptions = editor.operations.map((value) => ({
    value,
    label: textLabel(`operations.${value}`)
  }));

  const scopeEntryOptions = useMemo(
    () =>
      Object.entries(catalog.resource_catalog.resources)
        .filter(([key]) => key.startsWith(`${scope}:`))
        .flatMap(([, node]) =>
          Object.entries(node.entries ?? {}).map(([value, entry]) => ({
            value,
            label: `${entry.path} · ${value}`
          }))
        ),
    [catalog.resource_catalog.resources, scope]
  );

  function changeParent(nextParent: string) {
    const previous = editor.parent || scope;
    const nextSiblings = resourceChildren(catalog.resource_catalog, nextParent, scope);
    const nextCount =
      nextSiblings.filter((item) => !(item.kind === 'node' && item.key === editor.original))
        .length + 1;
    let nextKey = editor.key;
    if (!editor.original && editor.key.startsWith(`${previous}:`)) {
      nextKey = `${nextParent || scope}:${editor.key.slice(previous.length + 1)}`;
    }
    update({
      parent: nextParent,
      position: nextCount,
      key: nextKey,
      nodeKind: !nextParent && !editor.original ? 'directory' : editor.nodeKind
    });
  }

  function changeKind(kind: 'directory' | 'resource') {
    if (disabled || kind === editor.nodeKind || resourceTypeChangeIssue(catalog, editor, kind))
      return;
    let nextKey = editor.key;
    if (
      !editor.original &&
      kind === 'resource' &&
      nextKey.split(':').length === 2 &&
      !nextKey.endsWith(':')
    ) {
      nextKey += ':';
    }
    update({ nodeKind: kind, editorTab: 'basic', key: nextKey });
  }

  function toggleOperation(operation: string, checked: boolean) {
    const nextOps = catalog.operations.filter((op) =>
      op === operation ? checked : editor.operations.includes(op)
    );
    update({ operations: nextOps });
  }

  function addEntry() {
    if (editor.entries.length > 0) return;
    setExpandedEntries([0]);
    update({
      entries: [
        ...editor.entries,
        {
          key: editor.key.replace(':', ':menu:'),
          path: '',
          parentMenu: '',
          operations: editor.operations.includes('read') ? ['read'] : []
        }
      ]
    });
  }

  function addFeature(operation: string) {
    const nextIndex = editor.features.length;
    const feature: ResourceFeatureDraft = {
      key: `${editor.key}:`,
      zh: '',
      en: '',
      operation,
      buttons: [],
      http: [],
      grpc: []
    };
    update({ features: [...editor.features, feature] });
    setExpandedFeatures((prev) => ({ ...prev, [operation]: [nextIndex] }));
  }

  function patchFeature(index: number, patch: Partial<ResourceFeatureDraft>) {
    update({
      features: editor.features.map((f, i) => (i === index ? { ...f, ...patch } : f))
    });
  }

  function removeFeature(index: number) {
    const feature = editor.features[index];
    if (!feature) return;
    update({ features: editor.features.filter((_, i) => i !== index) });
    setExpandedFeatures((prev) => ({
      ...prev,
      [feature.operation]: (prev[feature.operation] ?? []).filter((i) => i !== index)
    }));
  }

  const headingTitle = editor.original
    ? t(editor.nodeKind === 'directory' ? 'editDirectory' : 'editResource')
    : t(
        editor.nodeKind === 'resource'
          ? 'newResource'
          : editor.parent
            ? 'newSubdirectory'
            : 'newDirectory'
      );

  const requiredMissing = (val: string) => !!error && !val.trim();

  return (
    <section ref={rootRef} className='min-w-0 p-5 sm:p-6' data-testid='resource-node-editor'>
      <header className='mb-6 flex flex-wrap items-start justify-between gap-4 border-b pb-5'>
        <div>
          <div className='flex flex-wrap items-center gap-2'>
            <h2 className='text-lg font-semibold'>{headingTitle}</h2>
            <Badge
              variant='outline'
              className='border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            >
              {t('unsaved')}
            </Badge>
          </div>
          <p className='mt-2 text-[13px] text-muted-foreground'>{t('saveNodeHint')}</p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button type='button' variant='outline' onClick={onCancel}>
            {t('cancel')}
          </Button>
          <Button
            type='button'
            data-testid='save-resource-node'
            disabled={disabled || hasPathConflict}
            onClick={onSave}
          >
            <Icons.save className='size-4' />
            {t('saveToDraft')}
          </Button>
        </div>
      </header>

      {error && (error !== 'invalidPosition' || section !== 'basic') && (
        <div
          role='alert'
          className='mb-5 flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive'
        >
          <Icons.alertCircle aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
          <div className='min-w-0'>
            <div className='font-medium'>{t(error)}</div>
            {errorPath && <code className='mt-0.5 block break-all text-xs'>{errorPath}</code>}
          </div>
        </div>
      )}

      <div className='max-w-[1120px]'>
        <div role='tablist' className='mb-6 flex flex-wrap gap-6 border-b'>
          <button
            id='resource-editor-tab-basic'
            type='button'
            role='tab'
            aria-controls='resource-editor-panel-basic'
            aria-selected={section === 'basic'}
            onClick={() => update({ editorTab: 'basic' })}
            className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
          >
            <Icons.product aria-hidden='true' className='size-4' />
            {t('basicInfo')}
          </button>
          {editor.nodeKind === 'resource' && (
            <>
              <button
                id='resource-editor-tab-entries'
                type='button'
                role='tab'
                aria-controls='resource-editor-panel-entries'
                aria-selected={section === 'entries'}
                onClick={() => update({ editorTab: 'entries' })}
                className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
              >
                <Icons.layoutTopLeft aria-hidden='true' className='size-4' />
                {t('entries')}
                <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                  {editor.entries.length}
                </span>
              </button>
              <button
                id='resource-editor-tab-operations'
                type='button'
                role='tab'
                aria-controls='resource-editor-panel-operations'
                aria-selected={section === 'operations'}
                onClick={() => update({ editorTab: 'operations' })}
                className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
              >
                <Icons.adjustments aria-hidden='true' className='size-4' />
                {t('operations')}
                <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                  {editor.permissionScope === '*' ? '*' : editor.operations.length}
                </span>
              </button>
            </>
          )}
        </div>

        {section === 'basic' && (
          <div
            role='tabpanel'
            id='resource-editor-panel-basic'
            aria-labelledby='resource-editor-tab-basic'
            className='space-y-5'
          >
            <div>
              <h3 className='text-[15px] font-semibold'>{t('basicInfo')}</h3>
              <p className='mt-1 text-[13px] text-muted-foreground'>{t('basicInfoDescription')}</p>
              <p className='mt-1 text-[13px] text-muted-foreground'>{t('resourceNameHint')}</p>
            </div>

            <div className='space-y-1.5'>
              <div className='text-sm font-medium'>{t('type')}</div>
              {editor.parent ? (
                <div
                  role='group'
                  aria-label={t('type')}
                  className='inline-flex rounded-md bg-muted p-0.5'
                >
                  {(
                    [
                      ['directory', t('subdirectory')],
                      ['resource', t('resource')]
                    ] as const
                  ).map(([val, textText]) => (
                    <button
                      key={val}
                      type='button'
                      disabled={disabled || !!typeChangeIssue}
                      aria-pressed={editor.nodeKind === val}
                      onClick={() => changeKind(val)}
                      className={`rounded px-3.5 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        editor.nodeKind === val
                          ? 'bg-background text-primary shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {textText}
                    </button>
                  ))}
                </div>
              ) : (
                <Badge variant='secondary'>
                  {t(
                    editor.nodeKind === 'resource'
                      ? 'resource'
                      : editor.parent
                        ? 'subdirectory'
                        : 'directory'
                  )}
                </Badge>
              )}
              <p
                className={
                  typeChangeError ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'
                }
              >
                {t(typeChangeError ? error : typeChangeIssue || 'typeChangeAvailable')}
              </p>
            </div>

            <div className='grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2'>
              <div className='space-y-1.5 md:col-span-2'>
                <label className='block text-sm font-medium'>
                  <span className='me-1 text-destructive'>*</span>
                  {t('identifier')}
                </label>
                <Input
                  data-testid='editor-key'
                  aria-label={t('identifier')}
                  aria-invalid={identifierError}
                  disabled={disabled || !!editor.original}
                  value={editor.key}
                  onChange={(event) => update({ key: event.target.value })}
                />
                <p
                  className={
                    identifierError ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'
                  }
                >
                  {identifierError
                    ? [t(error), errorPath].filter(Boolean).join(' · ')
                    : t('nodeIdentifierHint')}
                </p>
              </div>

              <div className='space-y-1.5'>
                <label className='block text-sm font-medium'>
                  <span className='me-1 text-destructive'>*</span>
                  {t('zh')}
                </label>
                <Input
                  data-testid='editor-zh'
                  aria-label={t('zh')}
                  aria-invalid={requiredMissing(editor.zh)}
                  disabled={disabled}
                  value={editor.zh}
                  onChange={(event) => update({ zh: event.target.value })}
                />
                <p
                  className={
                    requiredMissing(editor.zh)
                      ? 'text-xs text-destructive'
                      : 'text-xs text-muted-foreground'
                  }
                >
                  {requiredMissing(editor.zh) ? t('required') : t('resourceNameUsage')}
                </p>
              </div>

              <div className='space-y-1.5'>
                <label className='block text-sm font-medium'>
                  <span className='me-1 text-destructive'>*</span>
                  English
                </label>
                <Input
                  data-testid='editor-en'
                  aria-label='English'
                  aria-invalid={requiredMissing(editor.en)}
                  disabled={disabled}
                  value={editor.en}
                  onChange={(event) => update({ en: event.target.value })}
                />
                <p
                  className={
                    requiredMissing(editor.en)
                      ? 'text-xs text-destructive'
                      : 'text-xs text-muted-foreground'
                  }
                >
                  {requiredMissing(editor.en) ? t('required') : t('resourceNameUsage')}
                </p>
              </div>

              <div className='space-y-1.5'>
                <label className='block text-sm font-medium'>{t('parent')}</label>
                <StyledSelect
                  ariaLabel={t('parent')}
                  disabled={disabled || !!editor.original}
                  value={editor.parent}
                  options={parentOptions}
                  onChange={changeParent}
                />
                {editor.original && (
                  <p className='text-xs text-muted-foreground'>{t('useTreeToMove')}</p>
                )}
              </div>

              <div className='space-y-1.5'>
                <label className='block text-sm font-medium'>{t('position')}</label>
                <Input
                  type='number'
                  min={1}
                  max={positionCount}
                  aria-label={t('position')}
                  aria-invalid={error === 'invalidPosition'}
                  disabled={disabled}
                  value={
                    editor.position === null ? '' : String(editor.position ?? initialPosition)
                  }
                  onChange={(event) => {
                    const raw = event.target.value;
                    update({ position: raw === '' ? null : Number(raw) });
                  }}
                />
                <p
                  className={
                    error === 'invalidPosition'
                      ? 'text-xs text-destructive'
                      : 'text-xs text-muted-foreground'
                  }
                >
                  {error === 'invalidPosition' ? t('invalidPosition') : t('positionHint')}
                </p>
              </div>

              <div className='space-y-1.5 md:col-span-2'>
                <div className='text-sm font-medium'>{t('frontendVisible')}</div>
                <div data-testid='editor-frontend-visible'>
                  <Switch
                    checked={editor.frontendVisible ?? true}
                    disabled={disabled}
                    aria-label={t('frontendVisible')}
                    onCheckedChange={(checked) => update({ frontendVisible: checked })}
                  />
                </div>
                <p className='text-xs text-muted-foreground'>{t('frontendVisibleHint')}</p>
              </div>
            </div>

            {referenceCollection && (
              <div className='space-y-1.5 pt-1'>
                <div className='text-sm font-medium'>{t('references')}</div>
                <ResourceReferencePicker
                  catalog={catalog}
                  scope={scope}
                  draft={editor}
                  disabled={disabled}
                  onChange={update}
                />
                {['invalidReference', 'invalidReferenceOperations'].includes(error) && (
                  <p role='alert' className='text-xs text-destructive'>
                    {t(error)}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {section === 'entries' && editor.nodeKind === 'resource' && (
          <div
            role='tabpanel'
            id='resource-editor-panel-entries'
            aria-labelledby='resource-editor-tab-entries'
            className='space-y-4'
          >
            <div className='flex flex-wrap items-start justify-between gap-4'>
              <div>
                <h3 className='text-[15px] font-semibold'>{t('entries')}</h3>
                <p className='mt-1 text-[13px] text-muted-foreground'>{t('entriesDescription')}</p>
              </div>
              {!editor.entries.length && (
                <Button type='button' variant='outline' disabled={disabled} onClick={addEntry}>
                  <Icons.add className='size-4' />
                  {t('addEntry')}
                </Button>
              )}
            </div>

            {!editor.entries.length ? (
              <div className='flex flex-col items-center gap-2 rounded-lg border border-dashed bg-muted/20 px-6 py-10 text-center'>
                <Icons.panelTopDashed aria-hidden='true' className='size-8 text-muted-foreground' />
                <strong className='text-sm font-medium'>{t('noEntries')}</strong>
                <p className='text-[13px] text-muted-foreground'>{t('noEntriesHint')}</p>
                <div className='pt-2'>
                  <Button type='button' variant='outline' disabled={disabled} onClick={addEntry}>
                    <Icons.add className='size-4' />
                    {t('addEntry')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className='divide-y overflow-hidden rounded-lg border'>
                {editor.entries.map((entry, index) => {
                  const isOpen = expandedEntries.includes(index);
                  const conflictOwner = conflictingPaths.get(entry.key);
                  return (
                    <div key={index}>
                      <div className='flex items-center gap-3 px-5 py-3.5'>
                        <button
                          type='button'
                          onClick={() =>
                            setExpandedEntries((prev) =>
                              prev.includes(index)
                                ? prev.filter((i) => i !== index)
                                : [...prev, index]
                            )
                          }
                          className='flex min-w-0 flex-1 items-center gap-3 text-start'
                        >
                          <Icons.desktop
                            aria-hidden='true'
                            className='size-4 shrink-0 text-muted-foreground'
                          />
                          <div className='min-w-0 flex-1'>
                            <strong className='block text-sm font-medium'>
                              {editor.zh || editor.en || t('newEntry')}
                            </strong>
                            <code className='block text-xs text-muted-foreground'>
                              {entry.path || t('routePending')}
                            </code>
                          </div>
                        </button>
                        <Button
                          type='button'
                          variant='ghost'
                          size='sm'
                          disabled={disabled}
                          className='h-auto px-2 py-1 text-xs text-destructive hover:text-destructive'
                          onClick={() =>
                            update({
                              entries: editor.entries.filter((_, i) => i !== index)
                            })
                          }
                        >
                          {t('remove')}
                        </Button>
                        <Icons.chevronDown
                          aria-hidden='true'
                          className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                      {isOpen && (
                        <div className='grid grid-cols-1 gap-4 border-t p-5'>
                          <div className='space-y-1.5'>
                            <label className='block text-sm font-medium'>
                              <span className='me-1 text-destructive'>*</span>
                              {t('identifier')}
                            </label>
                            <Input
                              disabled={disabled}
                              aria-label={`${t('entries')} ${index + 1} ${t('identifier')}`}
                              aria-invalid={requiredMissing(entry.key)}
                              value={entry.key}
                              onChange={(event) => {
                                const val = event.target.value;
                                update({
                                  entries: editor.entries.map((e, i) =>
                                    i === index ? { ...e, key: val } : e
                                  )
                                });
                              }}
                            />
                            {requiredMissing(entry.key) && (
                              <p className='text-xs text-destructive'>{t('required')}</p>
                            )}
                          </div>
                          <div className='space-y-1.5'>
                            <label className='block text-sm font-medium'>
                              <span className='me-1 text-destructive'>*</span>
                              {t('route')}
                            </label>
                            <Input
                              disabled={disabled}
                              aria-label={t('route')}
                              placeholder='/system/resource'
                              aria-invalid={!!conflictOwner || requiredMissing(entry.path)}
                              value={entry.path}
                              onChange={(event) => {
                                const val = event.target.value;
                                update({
                                  entries: editor.entries.map((e, i) =>
                                    i === index ? { ...e, path: val } : e
                                  )
                                });
                              }}
                            />
                            {conflictOwner ? (
                              <p role='alert' className='text-xs text-destructive'>
                                {t('menuPathConflictOwner', { key: conflictOwner })}
                              </p>
                            ) : requiredMissing(entry.path) ? (
                              <p className='text-xs text-destructive'>{t('required')}</p>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {section === 'operations' && editor.nodeKind === 'resource' && (
          <div
            role='tabpanel'
            id='resource-editor-panel-operations'
            aria-labelledby='resource-editor-tab-operations'
            className='space-y-5'
          >
            <div className='space-y-4'>
              <div>
                <h3 className='text-[15px] font-semibold'>{t('operations')}</h3>
                {editor.permissionScope !== '*' && (
                  <p className='mt-1 text-[13px] text-muted-foreground'>{t('operationsHint')}</p>
                )}
              </div>

              <div className='space-y-1.5'>
                <div className='text-sm font-medium'>{t('permissionScope')}</div>
                <div
                  role='group'
                  data-testid='editor-permission-scope'
                  aria-label={t('permissionScope')}
                  className='inline-flex rounded-md bg-muted p-0.5'
                >
                  {(
                    [
                      ['', t('configuredScope')],
                      ['*', t('allScope')]
                    ] as const
                  ).map(([val, textText]) => (
                    <button
                      key={val}
                      type='button'
                      disabled={disabled}
                      aria-pressed={(editor.permissionScope ?? '') === val}
                      onClick={() => update({ permissionScope: val })}
                      className={`rounded px-3.5 py-1.5 text-sm font-medium transition ${
                        (editor.permissionScope ?? '') === val
                          ? 'bg-background text-primary shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {textText}
                    </button>
                  ))}
                </div>
                <p className='text-xs text-muted-foreground'>{t('permissionScopeHint')}</p>
              </div>
            </div>

            {editor.permissionScope !== '*' && (
              <div className='grid grid-cols-1 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]'>
                <nav aria-label={t('operation')} className='space-y-2'>
                  {catalog.operations.map((op) => {
                    const isActive = activeOperation === op;
                    const enabled = editor.operations.includes(op);
                    return (
                      <div
                        key={op}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition ${
                          isActive ? 'border-primary/50 bg-primary/5' : 'hover:bg-muted/40'
                        }`}
                      >
                        <button
                          type='button'
                          aria-current={isActive ? 'true' : undefined}
                          onClick={() => update({ editorOperation: op })}
                          className='flex min-w-0 flex-1 items-center gap-2.5 text-start'
                        >
                          <OpIcon
                            op={op}
                            className={`size-4 shrink-0 ${
                              isActive ? 'text-primary' : 'text-muted-foreground'
                            }`}
                          />
                          <span className='min-w-0'>
                            <strong className='block text-sm font-medium'>
                              {textLabel(`operations.${op}`)}
                            </strong>
                            <code className='block text-xs text-muted-foreground'>{op}</code>
                          </span>
                        </button>
                        <Switch
                          data-testid={`enable-operation-${op}`}
                          checked={enabled}
                          disabled={disabled}
                          aria-label={`${t('enable')} ${op}`}
                          onCheckedChange={(checked) => toggleOperation(op, checked)}
                        />
                      </div>
                    );
                  })}
                </nav>

                <div className='min-w-0 space-y-4'>
                  <div className='flex flex-wrap items-center justify-between gap-3'>
                    <div className='flex items-center gap-2'>
                      <h3 className='text-[15px] font-semibold'>
                        {textLabel(`operations.${activeOperation}`)}
                      </h3>
                      <Badge
                        variant={
                          editor.operations.includes(activeOperation) ? 'secondary' : 'outline'
                        }
                      >
                        {editor.operations.includes(activeOperation)
                          ? t('enabled')
                          : t('notEnabled')}
                      </Badge>
                    </div>
                    {editor.operations.includes(activeOperation) && (
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={disabled}
                        onClick={() => addFeature(activeOperation)}
                      >
                        <Icons.add className='size-4' />
                        {t('addFeature')}
                      </Button>
                    )}
                  </div>

                  {!editor.operations.includes(activeOperation) ? (
                    <div className='flex flex-col items-center gap-2 rounded-lg border border-dashed bg-muted/20 px-6 py-10 text-center'>
                      <Icons.toggleLeft aria-hidden='true' className='size-8 text-muted-foreground' />
                      <strong className='text-sm font-medium'>{t('operationDisabled')}</strong>
                      <p className='text-[13px] text-muted-foreground'>
                        {t('enableOperationHint')}
                      </p>
                      <div className='pt-2'>
                        <Button
                          type='button'
                          variant='outline'
                          disabled={disabled}
                          onClick={() => toggleOperation(activeOperation, true)}
                        >
                          {t('enable')} {textLabel(`operations.${activeOperation}`)}
                        </Button>
                      </div>
                    </div>
                  ) : !activeFeatures.length ? (
                    <div className='flex flex-col items-center gap-2 rounded-lg border border-dashed bg-muted/20 px-6 py-10 text-center'>
                      <Icons.blocks aria-hidden='true' className='size-8 text-muted-foreground' />
                      <strong className='text-sm font-medium'>{t('noFeatures')}</strong>
                      <p className='text-[13px] text-muted-foreground'>{t('noFeaturesHint')}</p>
                      <div className='pt-2'>
                        <Button
                          type='button'
                          variant='outline'
                          disabled={disabled}
                          onClick={() => addFeature(activeOperation)}
                        >
                          {t('addFeature')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className='divide-y overflow-hidden rounded-lg border'>
                      {activeFeatures.map(({ feature, index }) => {
                        const openList = expandedFeatures[activeOperation] ?? [];
                        const isOpen = openList.includes(index);
                        return (
                          <div key={index} data-testid='catalog-feature'>
                            <div className='flex items-center gap-3 px-4 py-3.5'>
                              <button
                                type='button'
                                aria-expanded={isOpen}
                                onClick={() =>
                                  setExpandedFeatures((prev) => {
                                    const cur = prev[activeOperation] ?? [];
                                    return {
                                      ...prev,
                                      [activeOperation]: cur.includes(index)
                                        ? cur.filter((i) => i !== index)
                                        : [...cur, index]
                                    };
                                  })
                                }
                                className='flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-start'
                              >
                                <strong className='text-sm font-medium'>
                                  {feature.zh || feature.en || t('newFeature')}
                                </strong>
                                <code className='text-xs text-muted-foreground'>{feature.key}</code>
                                <span className='ms-auto text-xs text-muted-foreground'>
                                  {feature.buttons.length} {t('buttonCountLabel')} /{' '}
                                  {feature.http.length + feature.grpc.length}{' '}
                                  {t('endpointCountLabel')}
                                </span>
                              </button>
                              <Button
                                type='button'
                                variant='ghost'
                                size='sm'
                                disabled={disabled}
                                className='h-auto px-2 py-1 text-xs text-destructive hover:text-destructive'
                                onClick={() => removeFeature(index)}
                              >
                                {t('remove')}
                              </Button>
                              <Icons.chevronDown
                                aria-hidden='true'
                                className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                            {isOpen && (
                              <div
                                data-testid='catalog-feature-form'
                                className='space-y-5 border-t p-4'
                              >
                                <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
                                  <div className='space-y-1.5 md:col-span-2'>
                                    <label className='block text-sm font-medium'>
                                      <span className='me-1 text-destructive'>*</span>
                                      {t('identifier')}
                                    </label>
                                    <Input
                                      disabled={disabled}
                                      aria-label={t('identifier')}
                                      aria-invalid={requiredMissing(feature.key)}
                                      value={feature.key}
                                      onChange={(event) =>
                                        patchFeature(index, { key: event.target.value })
                                      }
                                    />
                                  </div>
                                  <div className='space-y-1.5'>
                                    <label className='block text-sm font-medium'>
                                      <span className='me-1 text-destructive'>*</span>
                                      {t('zh')}
                                    </label>
                                    <Input
                                      disabled={disabled}
                                      aria-label={t('zh')}
                                      aria-invalid={requiredMissing(feature.zh)}
                                      value={feature.zh}
                                      onChange={(event) =>
                                        patchFeature(index, { zh: event.target.value })
                                      }
                                    />
                                    <p className='text-xs text-muted-foreground'>
                                      {t('featureNameUsage')}
                                    </p>
                                  </div>
                                  <div className='space-y-1.5'>
                                    <label className='block text-sm font-medium'>
                                      <span className='me-1 text-destructive'>*</span>
                                      English
                                    </label>
                                    <Input
                                      disabled={disabled}
                                      aria-label='English'
                                      aria-invalid={requiredMissing(feature.en)}
                                      value={feature.en}
                                      onChange={(event) =>
                                        patchFeature(index, { en: event.target.value })
                                      }
                                    />
                                    <p className='text-xs text-muted-foreground'>
                                      {t('featureNameUsage')}
                                    </p>
                                  </div>
                                  <div className='space-y-1.5'>
                                    <label className='block text-sm font-medium'>
                                      {t('permissionResource')}
                                    </label>
                                    <Input
                                      disabled={disabled}
                                      aria-label={t('permissionResource')}
                                      placeholder='user / role / action'
                                      value={feature.permissionResource ?? ''}
                                      onChange={(event) =>
                                        patchFeature(index, {
                                          permissionResource: event.target.value
                                        })
                                      }
                                    />
                                    <p className='text-xs text-muted-foreground'>
                                      {t('permissionResourceHint')}
                                    </p>
                                  </div>
                                  <div className='space-y-1.5'>
                                    <label className='block text-sm font-medium'>
                                      {t('operation')}
                                    </label>
                                    <StyledSelect
                                      ariaLabel={t('operation')}
                                      disabled={disabled}
                                      value={feature.operation}
                                      options={operationOptions}
                                      onChange={(val) => patchFeature(index, { operation: val })}
                                    />
                                  </div>
                                </div>

                                {!!scopeEntryOptions.length && (
                                  <div className='space-y-1.5'>
                                    <div className='text-sm font-medium'>
                                      {t('featureEntries')}
                                    </div>
                                    <div className='max-h-36 space-y-1.5 overflow-auto rounded-md border p-2.5'>
                                      {scopeEntryOptions.map((opt) => (
                                        <label
                                          key={opt.value}
                                          className='flex items-center gap-2 text-xs'
                                        >
                                          <Checkbox
                                            disabled={disabled}
                                            checked={(feature.entryKeys ?? []).includes(opt.value)}
                                            onCheckedChange={(checked) => {
                                              const current = feature.entryKeys ?? [];
                                              patchFeature(index, {
                                                entryKeys: checked
                                                  ? [...current, opt.value]
                                                  : current.filter((v) => v !== opt.value)
                                              });
                                            }}
                                          />
                                          <span>{opt.label}</span>
                                        </label>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <div className='space-y-2.5'>
                                  <div className='flex items-center justify-between gap-2'>
                                    <h4 className='flex items-center gap-2 text-sm font-medium'>
                                      <Icons.pointer
                                        aria-hidden='true'
                                        className='size-4 text-muted-foreground'
                                      />
                                      <span>{t('frontendButtons')}</span>
                                      <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                                        {feature.buttons.length}
                                      </span>
                                    </h4>
                                    <Button
                                      type='button'
                                      variant='outline'
                                      size='sm'
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, {
                                          buttons: [
                                            ...feature.buttons,
                                            `${editor.key.replace(':', ':btn:')}:`
                                          ]
                                        })
                                      }
                                    >
                                      <Icons.add className='size-3.5' />
                                      {t('addButton')}
                                    </Button>
                                  </div>
                                  {feature.buttons.map((btn, bi) => (
                                    <div
                                      key={bi}
                                      className='grid grid-cols-[minmax(0,1fr)_auto] gap-2'
                                    >
                                      <Input
                                        disabled={disabled}
                                        aria-label={t('buttonKey')}
                                        placeholder={t('buttonKey')}
                                        value={btn}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            buttons: feature.buttons.map((v, i) =>
                                              i === bi ? event.target.value : v
                                            )
                                          })
                                        }
                                      />
                                      <Button
                                        type='button'
                                        variant='ghost'
                                        size='icon'
                                        disabled={disabled}
                                        aria-label={`${t('remove')} ${t('buttonKey')} ${bi + 1}`}
                                        title={t('remove')}
                                        className='text-destructive hover:text-destructive'
                                        onClick={() =>
                                          patchFeature(index, {
                                            buttons: feature.buttons.filter((_, i) => i !== bi)
                                          })
                                        }
                                      >
                                        <Icons.trash className='size-4' />
                                      </Button>
                                    </div>
                                  ))}
                                  {!feature.buttons.length && (
                                    <p className='text-xs text-muted-foreground'>
                                      {t('noButtons')}
                                    </p>
                                  )}
                                </div>

                                <div className='space-y-2.5'>
                                  <div className='flex items-center justify-between gap-2'>
                                    <h4 className='flex items-center gap-2 text-sm font-medium'>
                                      <Icons.network
                                        aria-hidden='true'
                                        className='size-4 text-muted-foreground'
                                      />
                                      <span>{t('http')}</span>
                                      <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                                        {feature.http.length}
                                      </span>
                                    </h4>
                                    <Button
                                      type='button'
                                      variant='outline'
                                      size='sm'
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, {
                                          http: [...feature.http, { method: 'GET', path: '' }]
                                        })
                                      }
                                    >
                                      <Icons.add className='size-3.5' />
                                      {t('addHttp')}
                                    </Button>
                                  </div>
                                  {!!feature.http.length && (
                                    <div className='grid grid-cols-[110px_minmax(0,1fr)_40px] gap-2 text-xs text-muted-foreground'>
                                      <span>{t('method')}</span>
                                      <span>{t('path')}</span>
                                    </div>
                                  )}
                                  {feature.http.map((endpoint, hi) => (
                                    <div
                                      key={hi}
                                      className='grid grid-cols-[110px_minmax(0,1fr)_auto] gap-2'
                                    >
                                      <StyledSelect
                                        ariaLabel={t('method')}
                                        disabled={disabled}
                                        value={endpoint.method}
                                        options={methods}
                                        onChange={(val) =>
                                          patchFeature(index, {
                                            http: feature.http.map((item, i) =>
                                              i === hi ? { ...item, method: val } : item
                                            )
                                          })
                                        }
                                      />
                                      <Input
                                        disabled={disabled}
                                        aria-label={t('path')}
                                        placeholder='/api/resource'
                                        value={endpoint.path}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            http: feature.http.map((item, i) =>
                                              i === hi ? { ...item, path: event.target.value } : item
                                            )
                                          })
                                        }
                                      />
                                      <Button
                                        type='button'
                                        variant='ghost'
                                        size='icon'
                                        disabled={disabled}
                                        aria-label={`${t('remove')} ${t('http')} ${hi + 1}`}
                                        title={t('remove')}
                                        className='text-destructive hover:text-destructive'
                                        onClick={() =>
                                          patchFeature(index, {
                                            http: feature.http.filter((_, i) => i !== hi)
                                          })
                                        }
                                      >
                                        <Icons.trash className='size-4' />
                                      </Button>
                                    </div>
                                  ))}
                                  {!feature.http.length && (
                                    <p className='text-xs text-muted-foreground'>{t('noHttp')}</p>
                                  )}
                                </div>

                                <div className='space-y-2.5'>
                                  <div className='flex items-center justify-between gap-2'>
                                    <h4 className='flex items-center gap-2 text-sm font-medium'>
                                      <Icons.workflow
                                        aria-hidden='true'
                                        className='size-4 text-muted-foreground'
                                      />
                                      <span>{t('grpc')}</span>
                                      <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                                        {feature.grpc.length}
                                      </span>
                                    </h4>
                                    <Button
                                      type='button'
                                      variant='outline'
                                      size='sm'
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, { grpc: [...feature.grpc, ''] })
                                      }
                                    >
                                      <Icons.add className='size-3.5' />
                                      {t('addGrpc')}
                                    </Button>
                                  </div>
                                  {feature.grpc.map((grpcPath, gi) => (
                                    <div
                                      key={gi}
                                      className='grid grid-cols-[minmax(0,1fr)_auto] gap-2'
                                    >
                                      <Input
                                        disabled={disabled}
                                        aria-label={t('grpc')}
                                        placeholder='/package.Service/Method'
                                        value={grpcPath}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            grpc: feature.grpc.map((v, i) =>
                                              i === gi ? event.target.value : v
                                            )
                                          })
                                        }
                                      />
                                      <Button
                                        type='button'
                                        variant='ghost'
                                        size='icon'
                                        disabled={disabled}
                                        aria-label={`${t('remove')} ${t('grpc')} ${gi + 1}`}
                                        title={t('remove')}
                                        className='text-destructive hover:text-destructive'
                                        onClick={() =>
                                          patchFeature(index, {
                                            grpc: feature.grpc.filter((_, i) => i !== gi)
                                          })
                                        }
                                      >
                                        <Icons.trash className='size-4' />
                                      </Button>
                                    </div>
                                  ))}
                                  {!feature.grpc.length && (
                                    <p className='text-xs text-muted-foreground'>{t('noGrpc')}</p>
                                  )}
                                </div>

                                <p className='flex items-start gap-2 text-xs text-muted-foreground'>
                                  <Icons.info aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
                                  <span>{t('mappingHint')}</span>
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
