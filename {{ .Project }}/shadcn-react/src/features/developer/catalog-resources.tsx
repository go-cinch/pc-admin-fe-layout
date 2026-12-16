'use client';

import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { API_BASE } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { resourceBreadcrumb } from '@/features/permissions/resource-catalog';
import { childOrderKey, resourceChildren } from '@/features/permissions/resource-order';
import {
  referencedOperations,
  supportsResourceReferences
} from '@/features/permissions/resource-references';
import { AdminConfirm, useAdminText } from '@/features/system/components/admin-ui';
import { StyledSelect } from '@/features/system/components/record-selects';
import {
  enabledScopes,
  isResourceHidden,
  setResourceVisibility,
  text,
  type Draft,
  type ResourceDetailTab
} from './catalog-model';
import groupPreview from './data/permission-groups.json';
import {
  referenceStep,
  resourceDropTarget,
  resourceRowId,
  type ResourceDrop,
  type ResourceTreeRow
} from './resource-drag';
import {
  applyResourceEditor,
  createResourceEditor,
  ResourceEditorError
} from './resource-editor-model';
import ResourceFeatureMappings from './resource-feature-mappings';
import {
  canMoveResource,
  moveReference,
  moveResource,
  resourceStep,
  type ResourceDestination,
  type ResourceKeyChange
} from './resource-movement';
import ResourceNodeEditor from './resource-node-editor';
import { mergeKeyRenames } from './resource-renames';
import {
  expandedCacheKey,
  mergeScopeExpanded,
  readScopeExpandedCache,
  remapScopeExpandedCache,
  resolveScopeExpanded,
  writeScopeExpandedCache
} from './resource-tree-expanded-cache';

function OpIcon({ op }: { op: string }) {
  if (op === 'read') return <Icons.eye aria-hidden='true' className='size-4' />;
  if (op === 'create') return <Icons.add aria-hidden='true' className='size-4' />;
  if (op === 'update') return <Icons.pencil aria-hidden='true' className='size-4' />;
  if (op === 'delete') return <Icons.trash aria-hidden='true' className='size-4' />;
  return <Icons.bolt aria-hidden='true' className='size-4' />;
}

export default function CatalogResources({
  draft,
  disabled,
  navigate,
  onMutate
}: {
  draft: Draft;
  disabled: boolean;
  navigate: (action: () => void) => void;
  onMutate: (mutate: (draft: Draft) => void) => void;
}) {
  const { user } = useAuth();
  const { locale } = useLocale();
  const cacheKey = expandedCacheKey(user?.id ?? '', API_BASE);
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const catalog = draft.document;
  const ui = draft.ui;
  const resources = catalog.resource_catalog.resources;
  const visibleScopes = useMemo(() => enabledScopes(catalog), [catalog]);

  useEffect(() => {
    if (visibleScopes.length > 0 && !visibleScopes.includes(ui.scope)) {
      const nextScope = visibleScopes[0]!;
      onMutate((next) => {
        next.ui.scope = nextScope;
        if (next.ui.resource && !next.ui.resource.startsWith(`${nextScope}:`)) {
          next.ui.resource = '';
        }
      });
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleScopes.join(','), ui.scope]);

  const [formError, setFormError] = useState('');
  const [errorPath, setErrorPath] = useState('');
  const [keyChanges, setKeyChanges] = useState<ResourceKeyChange[]>([]);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveParent, setMoveParent] = useState('');
  const [removeTarget, setRemoveTarget] = useState('');
  const [jumpTarget, setJumpTarget] = useState('');
  const [openOps, setOpenOps] = useState<string[]>([]);
  const [dragging, setDragging] = useState<string>();
  const [dropPreview, setDropPreview] = useState<ResourceDrop | null>(null);

  const dragSource = useRef<ResourceTreeRow | null>(null);
  const expandTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expandCandidate = useRef('');
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const treeRef = useRef<HTMLElement>(null);
  const scopeViews = useRef(new Map<string, { query: string; resource: string }>());

  useEffect(
    () => () => {
      clearTimeout(expandTimer.current);
      clearTimeout(jumpTimer.current);
    },
    []
  );

  const selected = ui.resource.startsWith(`${ui.scope}:`) ? resources[ui.resource] : undefined;

  useEffect(() => {
    setOpenOps([]);
  }, [ui.resource]);

  const label = (key: string) =>
    text(catalog, locale, 'resources', key) || text(catalog, 'en-US', 'resources', key) || key;
  const breadcrumb = (key: string) => resourceBreadcrumb(catalog.resource_catalog, key, label);

  const nodeType = (key: string) => {
    if (resources[key]?.kind === 'resource') return 'resource';
    if (resources[key]?.parent) return 'subdirectory';
    return 'directory';
  };

  const selectedSiblings = useMemo(
    () => resourceChildren(catalog.resource_catalog, selected?.parent ?? '', ui.scope),
    [catalog.resource_catalog, selected?.parent, ui.scope]
  );
  const selectedPosition =
    selectedSiblings.findIndex((item) => item.kind === 'node' && item.key === ui.resource) + 1;

  const moveOptions = useMemo(() => {
    const key = ui.resource;
    const parent = selected?.parent ?? '';
    const options = Object.keys(resources)
      .filter((target) => target !== parent && canMoveResource(catalog, key, target))
      .map((value) => ({ value, label: breadcrumb(value) }))
      .toSorted((a, b) => a.label.localeCompare(b.label));
    if (parent && canMoveResource(catalog, key, '')) {
      options.unshift({ value: '', label: t('rootDirectory') });
    }
    return options;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, resources, ui.resource, selected?.parent, locale]);

  const referenceCollection = supportsResourceReferences(selected);
  const detailTab: ResourceDetailTab = (() => {
    const tab = ui.resourceTab;
    if (tab === 'references' && referenceCollection) return tab;
    if ((tab === 'entries' || tab === 'operations') && selected?.kind === 'resource') return tab;
    return 'basic';
  })();

  const upDestination = resourceStep(catalog, ui.resource, -1);
  const downDestination = resourceStep(catalog, ui.resource, 1);

  const stepHint = (direction: -1 | 1) => {
    const destination = direction < 0 ? upDestination : downDestination;
    if (!destination) return t(direction < 0 ? 'up' : 'down');
    return destination.parent === (selected?.parent ?? '')
      ? t('moveSiblingHint')
      : `${t('moveTo')} ${
          destination.parent ? breadcrumb(destination.parent) : t('rootDirectory')
        }`;
  };

  const entries = Object.entries(selected?.entries ?? {});
  const dragEnabled = !disabled && !ui.resourceEditor && !ui.groupEditor && !ui.buffer && !ui.query.trim();

  function finishDrag() {
    dragSource.current = null;
    setDragging(undefined);
    setDropPreview(null);
    clearTimeout(expandTimer.current);
    expandCandidate.current = '';
  }

  function resolveDrop(event: DragEvent<HTMLElement>, target: ResourceTreeRow) {
    if (!dragEnabled || !dragSource.current) return null;
    const bounds = event.currentTarget.getBoundingClientRect();
    return resourceDropTarget(
      catalog,
      ui.scope,
      dragSource.current,
      target,
      (event.clientY - bounds.top) / Math.max(bounds.height, 1)
    );
  }

  function isExpandedKey(key: string) {
    return (
      ui.expanded.includes(key) ||
      ui.expanded.some((entry) => entry.endsWith(`|node|${key}`))
    );
  }

  function persistScopeExpanded(
    scope: string,
    expanded: string[],
    sourceResources: typeof resources = resources
  ) {
    const prefix = `${scope}:`;
    const keys = [
      ...new Set(
        expanded.filter((key) => key.startsWith(prefix) && sourceResources[key]?.kind === 'directory')
      )
    ];
    const cache = readScopeExpandedCache(localStorage, cacheKey);
    writeScopeExpandedCache(localStorage, cacheKey, { ...cache, [scope]: keys });
  }

  useEffect(() => {
    const cache = readScopeExpandedCache(localStorage, cacheKey);
    const resolved = resolveScopeExpanded(cache, resources, ui.scope);
    if (!resolved.hit) {
      writeScopeExpandedCache(localStorage, cacheKey, { ...cache, [ui.scope]: resolved.keys });
    }
    const merged = mergeScopeExpanded(ui.expanded, ui.scope, resolved.keys);
    const changed =
      merged.length !== ui.expanded.length || merged.some((item, index) => item !== ui.expanded[index]);
    if (changed) {
      onMutate((next) => {
        next.ui.expanded = mergeScopeExpanded(next.ui.expanded, ui.scope, resolved.keys);
      });
    }
    // Sync when mounting or switching active scope/user cache.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.scope, cacheKey]);

  function toggleExpand(key: string) {
    onMutate((next) => {
      if (isExpandedKey(key)) {
        next.ui.expanded = next.ui.expanded.filter(
          (entry) => entry !== key && !entry.endsWith(`|node|${key}`)
        );
      } else {
        next.ui.expanded = [...next.ui.expanded, key];
      }
      persistScopeExpanded(next.ui.scope, next.ui.expanded, next.document.resource_catalog.resources);
    });
  }

  function ensureExpand(key: string) {
    if (isExpandedKey(key)) return;
    onMutate((next) => {
      next.ui.expanded = [...next.ui.expanded, key];
      persistScopeExpanded(next.ui.scope, next.ui.expanded, next.document.resource_catalog.resources);
    });
  }

  function jumpToResource(key: string, nextResources: typeof resources = resources) {
    if (!nextResources[key] || !key.startsWith(`${ui.scope}:`)) {
      toast.error(t('invalidReference'));
      return;
    }
    navigate(() => {
      onMutate((next) => {
        next.ui.resource = key;
        next.ui.query = '';
        const expanded = new Set(next.ui.expanded);
        const ancestors = new Set<string>();
        for (
          let parent = next.document.resource_catalog.resources[key]?.parent;
          parent && !ancestors.has(parent);
          parent = next.document.resource_catalog.resources[parent]?.parent
        ) {
          ancestors.add(parent);
          expanded.add(parent);
        }
        next.ui.expanded = [...expanded];
        persistScopeExpanded(next.ui.scope, next.ui.expanded, next.document.resource_catalog.resources);
      });
      clearTimeout(jumpTimer.current);
      setJumpTarget(key);
      requestAnimationFrame(() => {
        const el = [
          ...(treeRef.current?.querySelectorAll<HTMLElement>('[data-resource-key]') ?? [])
        ].find((node) => node.dataset.resourceKey === key);
        el?.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth'
        });
      });
      jumpTimer.current = setTimeout(() => setJumpTarget(''), 1800);
    });
  }

  function relocate(key: string, destination: ResourceDestination) {
    if (disabled) return false;
    let movedKey = '';
    let movedResources: typeof resources | undefined;
    navigate(() => {
      try {
        const result = moveResource(catalog, key, destination, ui.resourceRenames);
        if (!result.moved) {
          toast.info(t('positionUnchanged'));
          return;
        }
        onMutate((next) => {
          next.document = result.document;
          next.ui.resource = result.key;
          next.ui.resourceRenames = mergeKeyRenames(next.ui.resourceRenames, result.resourceKeys);
          next.ui.featureRenames = mergeKeyRenames(next.ui.featureRenames, result.featureKeys);
          next.ui.expanded = [
            ...new Set(next.ui.expanded.map((id) => result.resourceKeys[id] ?? id))
          ];
          const cache = readScopeExpandedCache(localStorage, cacheKey);
          const remapped = remapScopeExpandedCache(cache, result.resourceKeys);
          writeScopeExpandedCache(localStorage, cacheKey, remapped);
          persistScopeExpanded(next.ui.scope, next.ui.expanded, next.document.resource_catalog.resources);
        });
        setKeyChanges(result.changes);
        movedKey = result.key;
        movedResources = result.document.resource_catalog.resources;
        toast.success(t(result.changes.length > 0 ? 'movedWithWords' : 'orderSaved'));
      } catch (err) {
        toast.error(
          t(
            err instanceof Error && err.message === 'identifierTooLong'
              ? 'identifierTooLong'
              : 'invalidMove'
          )
        );
      }
    });
    if (movedKey) jumpToResource(movedKey, movedResources);
    return !!movedKey;
  }

  function reorderReference(owner: string, key: string, destination: ResourceDestination) {
    if (disabled) return;
    try {
      const before = resourceChildren(catalog.resource_catalog, owner, ui.scope)
        .map(childOrderKey)
        .join('|');
      const next = moveReference(catalog, owner, key, destination);
      const after = resourceChildren(next.resource_catalog, owner, ui.scope)
        .map(childOrderKey)
        .join('|');
      if (before === after) {
        toast.info(t('positionUnchanged'));
        return;
      }
      onMutate((draftState) => {
        draftState.document = next;
      });
      toast.success(t('referenceOrderSaved'));
    } catch {
      toast.error(t('invalidMove'));
    }
  }

  function openCreate() {
    navigate(() => {
      setFormError('');
      setErrorPath('');
      const parent = selected?.kind === 'directory' ? ui.resource : '';
      onMutate((next) => {
        next.ui.resourceEditor = createResourceEditor(next.document, ui.scope, '', parent);
      });
    });
  }

  function openEdit(section: 'basic' | 'entries' | 'operations' = 'basic', operation = '') {
    if (!selected) return;
    navigate(() => {
      setFormError('');
      setErrorPath('');
      onMutate((next) => {
        const editor = createResourceEditor(next.document, ui.scope, ui.resource);
        editor.editorTab = section;
        editor.editorOperation = operation;
        next.ui.resourceEditor = editor;
      });
    });
  }

  function handleSaveEditor() {
    const editor = ui.resourceEditor;
    if (!editor || disabled) return;
    setFormError('');
    setErrorPath('');
    try {
      const nextDoc = applyResourceEditor(catalog, ui.scope, editor, ui.resourceRenames);
      onMutate((next) => {
        next.document = nextDoc;
        next.ui.resource = editor.key;
        next.ui.query = '';
        const expanded = new Set(next.ui.expanded);
        for (
          let parent = editor.parent;
          parent;
          parent = nextDoc.resource_catalog.resources[parent]?.parent ?? ''
        ) {
          expanded.add(parent);
        }
        next.ui.expanded = [...expanded];
        persistScopeExpanded(next.ui.scope, next.ui.expanded, nextDoc.resource_catalog.resources);
        next.ui.resourceTab = editor.editorTab || 'basic';
        next.ui.resourceEditor = null;
      });
      toast.success(t('savedToDraft'));
    } catch (err) {
      setFormError(err instanceof ResourceEditorError ? err.code : 'invalid');
      setErrorPath(err instanceof ResourceEditorError ? err.path : '');
    }
  }

  function handleRequestRemove() {
    const key = ui.resource;
    if (Object.values(resources).some((node) => node.references?.includes(key))) {
      toast.error(t('referenceInUse'));
      return;
    }
    if (Object.values(resources).some((node) => node.parent === key)) {
      toast.error(t('hasChildren'));
      return;
    }
    setRemoveTarget(key);
  }

  const trimmedQuery = ui.query.trim().toLocaleLowerCase();

  function matchesSubtree(key: string, seen = new Set<string>()): boolean {
    if (!trimmedQuery) return true;
    if (seen.has(key)) return false;
    const nextSeen = new Set(seen).add(key);
    if (`${key} ${label(key)}`.toLocaleLowerCase().includes(trimmedQuery)) return true;
    return resourceChildren(catalog.resource_catalog, key, ui.scope).some((child) =>
      matchesSubtree(child.key, nextSeen)
    );
  }

  function renderBranch(parent = '', seen = new Set<string>()): ReactNode {
    const order = resourceChildren(catalog.resource_catalog, parent, ui.scope);
    const visibleItems = order.filter((item) => {
      if (!resources[item.key]) return false;
      return !trimmedQuery || matchesSubtree(item.key, seen);
    });
    if (!visibleItems.length) return null;

    return (
      <ul className={parent ? 'ms-4 mt-0.5 space-y-0.5 border-s ps-2' : 'space-y-0.5'}>
        {visibleItems.map((item) => {
          const node = resources[item.key];
          if (!node) return null;
          const row: ResourceTreeRow = { ...item, parent };
          const id = resourceRowId(row);
          if (seen.has(id)) return null;
          const nextSeen = new Set(seen).add(id);
          const reference = item.kind === 'reference';
          const children =
            !reference && node.kind === 'directory'
              ? resourceChildren(catalog.resource_catalog, item.key, ui.scope)
              : [];
          const hasChildren = children.length > 0;
          const isExpanded = !!trimmedQuery || isExpandedKey(item.key);
          const isSelected = !reference && ui.resource === item.key;
          const isHidden = !reference && isResourceHidden(resources, item.key);
          const activeDrop =
            dropPreview && resourceRowId(dropPreview.row) === id ? dropPreview.mode : undefined;
          const type = nodeType(item.key);
          const refUp = reference ? referenceStep(catalog, parent, item.key, -1) : null;
          const refDown = reference ? referenceStep(catalog, parent, item.key, 1) : null;

          return (
            <li key={id} data-tree-kind={item.kind} data-tree-owner={parent}>
              <div
                data-tree-key={id}
                data-resource-key={reference ? undefined : item.key}
                data-reference-key={reference ? item.key : undefined}
                data-drop-mode={activeDrop}
                draggable={dragEnabled}
                onDragStart={(event) => {
                  event.stopPropagation();
                  if (!dragEnabled) {
                    event.preventDefault();
                    return;
                  }
                  dragSource.current = row;
                  setDragging(id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', id);
                }}
                onDragEnd={(event) => {
                  event.stopPropagation();
                  finishDrag();
                }}
                onDragOver={(event) => {
                  event.stopPropagation();
                  const next = resolveDrop(event, row);
                  setDropPreview(next);
                  event.dataTransfer.dropEffect = next ? 'move' : 'none';
                  if (next) event.preventDefault();
                  const candidate =
                    next?.mode === 'inside' && row.kind === 'node' ? row.key : '';
                  if (candidate !== expandCandidate.current) {
                    clearTimeout(expandTimer.current);
                    expandCandidate.current = candidate;
                    if (candidate && !isExpandedKey(candidate)) {
                      expandTimer.current = setTimeout(() => {
                        if (expandCandidate.current === candidate) ensureExpand(candidate);
                      }, 550);
                    }
                  }
                }}
                onDrop={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                  const next = resolveDrop(event, row);
                  const src = dragSource.current;
                  finishDrag();
                  if (!next || !src) return;
                  if (src.kind === 'reference') {
                    reorderReference(src.parent, src.key, next.destination);
                  } else {
                    relocate(src.key, next.destination);
                  }
                }}
                onDragLeave={(event) => {
                  const related = event.relatedTarget;
                  if (!(related instanceof Node) || !event.currentTarget.contains(related)) {
                    setDropPreview(null);
                  }
                }}
                className={`relative flex min-h-8 items-center gap-1 rounded-md px-1.5 py-1 text-sm transition ${
                  reference
                    ? 'my-0.5 border border-dashed border-muted-foreground/50 bg-muted/20 hover:border-primary hover:text-primary'
                    : isSelected
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'hover:bg-muted'
                } ${isHidden ? 'catalog-tree-hidden border border-dashed border-border/80 opacity-65' : ''} ${
                  dragging === id ? 'opacity-40' : ''
                } ${activeDrop === 'inside' ? 'bg-primary/10 ring-2 ring-primary' : ''} ${
                  jumpTarget === item.key && !reference ? 'bg-primary/15 ring-2 ring-primary/50' : ''
                }`}
              >
                {activeDrop && activeDrop !== 'inside' && (
                  <span
                    aria-hidden='true'
                    className={`pointer-events-none absolute inset-x-0 h-0.5 bg-primary ${
                      activeDrop === 'before' ? 'top-0' : 'bottom-0'
                    }`}
                  />
                )}
                {hasChildren ? (
                  <button
                    type='button'
                    aria-expanded={isExpanded}
                    aria-label={label(item.key)}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleExpand(item.key);
                    }}
                    className='grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted-foreground/15 hover:text-foreground'
                  >
                    <Icons.chevronDown
                      aria-hidden='true'
                      className={`size-3.5 transition-transform ${isExpanded ? '' : '-rotate-90'}`}
                    />
                  </button>
                ) : (
                  <span className='inline-block size-5 shrink-0' aria-hidden='true' />
                )}
                <button
                  type='button'
                  data-testid='resource-node-select'
                  aria-pressed={isSelected}
                  title={
                    reference ? `${t('goToOriginal')}: ${breadcrumb(item.key)}` : label(item.key)
                  }
                  onClick={() => {
                    if (reference) {
                      jumpToResource(item.key);
                      return;
                    }
                    if (item.key === ui.resource && !ui.resourceEditor) return;
                    navigate(() => {
                      onMutate((next) => {
                        next.ui.resource = item.key;
                      });
                    });
                  }}
                  className='flex min-w-0 flex-1 items-center gap-1.5 text-start'
                >
                  {type === 'resource' ? (
                    <Icons.product aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  ) : type === 'subdirectory' ? (
                    <Icons.folders aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  ) : (
                    <Icons.workspace aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  )}
                  <span className='min-w-0 truncate'>{label(item.key)}</span>
                  {reference && (
                    <Icons.link aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  )}
                </button>
                {reference && !disabled && (
                  <span className='inline-flex shrink-0 items-center gap-0.5'>
                    <button
                      type='button'
                      aria-label={t('referenceUp')}
                      disabled={!dragEnabled || !refUp}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (refUp) reorderReference(parent, item.key, refUp);
                      }}
                      className='grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted disabled:opacity-30'
                    >
                      <Icons.arrowUp aria-hidden='true' className='size-3' />
                    </button>
                    <button
                      type='button'
                      aria-label={t('referenceDown')}
                      disabled={!dragEnabled || !refDown}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (refDown) reorderReference(parent, item.key, refDown);
                      }}
                      className='grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted disabled:opacity-30'
                    >
                      <Icons.arrowDown aria-hidden='true' className='size-3' />
                    </button>
                  </span>
                )}
                <small className='ms-1 shrink-0 text-[11px] font-normal text-muted-foreground'>
                  {reference ? t('reference') : t(type)}
                </small>
              </div>
              {hasChildren && isExpanded && renderBranch(item.key, nextSeen)}
            </li>
          );
        })}
      </ul>
    );
  }

  const treeContent = renderBranch();

  return (
    <div className='space-y-5'>
      {visibleScopes.length > 1 && (
        <div className='catalog-scope-switch flex flex-wrap items-center gap-4'>
          <span className='text-sm font-medium'>{t('scope')}</span>
          <div
            role='group'
            aria-label={t('scope')}
            className='inline-flex max-w-full overflow-x-auto rounded-md bg-muted p-0.5'
          >
            {visibleScopes.map((key) => (
              <button
                key={key}
                type='button'
                disabled={disabled}
                aria-pressed={ui.scope === key}
                onClick={() => {
                  if (key === ui.scope) return;
                  navigate(() => {
                    persistScopeExpanded(ui.scope, ui.expanded);
                    scopeViews.current.set(ui.scope, { query: ui.query, resource: ui.resource });
                    const view = scopeViews.current.get(key);
                    onMutate((next) => {
                      next.ui.scope = key;
                      next.ui.resource =
                        view && next.document.resource_catalog.resources[view.resource]
                          ? view.resource
                          : '';
                      next.ui.query = view?.query ?? '';
                      const cache = readScopeExpandedCache(localStorage, cacheKey);
                      const resolved = resolveScopeExpanded(
                        cache,
                        next.document.resource_catalog.resources,
                        key
                      );
                      next.ui.expanded = mergeScopeExpanded(next.ui.expanded, key, resolved.keys);
                      if (!resolved.hit) {
                        writeScopeExpandedCache(localStorage, cacheKey, {
                          ...cache,
                          [key]: resolved.keys
                        });
                      }
                    });
                  });
                }}
                className={`min-w-16 rounded px-4 py-1 text-sm font-medium transition ${
                  ui.scope === key
                    ? 'bg-background text-primary shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className='grid min-h-[550px] grid-cols-1 overflow-hidden rounded-lg border bg-card lg:grid-cols-[360px_minmax(0,1fr)]'>
        <aside ref={treeRef} className='border-b p-4.5 lg:border-e lg:border-b-0'>
          <span className='sr-only' role='status' aria-live='polite'>
            {jumpTarget ? `${t('jumpedToResource')} ${breadcrumb(jumpTarget)}` : ''}
          </span>
          <div className='mb-4 flex items-center justify-between gap-3'>
            <h3 className='text-base font-semibold'>{t('resourceTree')}</h3>
            <Button
              type='button'
              size='sm'
              data-testid='add-resource-node'
              disabled={disabled}
              onClick={openCreate}
            >
              <Icons.add className='size-4' />
              {t('add')}
            </Button>
          </div>
          <div className='relative'>
            <Input
              aria-label={t('searchResources')}
              placeholder={t('searchResources')}
              value={ui.query}
              className='pe-8'
              onChange={(event) => {
                const value = event.target.value;
                onMutate((next) => {
                  next.ui.query = value;
                });
              }}
            />
            {ui.query && (
              <button
                type='button'
                aria-label={textLabel('system.common.reset')}
                onClick={() =>
                  onMutate((next) => {
                    next.ui.query = '';
                  })
                }
                className='absolute inset-y-0 end-0 grid w-8 place-items-center text-muted-foreground hover:text-foreground'
              >
                <Icons.close aria-hidden='true' className='size-3.5' />
              </button>
            )}
          </div>
          <p className='mt-3 mb-1 text-xs leading-relaxed text-muted-foreground'>
            {t('treeHierarchyHint')}
          </p>
          <div className='mt-3 max-h-[40rem] overflow-auto' data-testid='resource-catalog-tree'>
            {treeContent ?? (
              <p className='py-8 text-center text-sm text-muted-foreground'>{t('empty')}</p>
            )}
          </div>
        </aside>

        {ui.resourceEditor ? (
          <ResourceNodeEditor
            catalog={catalog}
            scope={ui.scope}
            editor={ui.resourceEditor}
            disabled={disabled}
            error={formError}
            errorPath={errorPath}
            onChange={(nextEditor) => {
              setFormError('');
              setErrorPath('');
              onMutate((next) => {
                next.ui.resourceEditor = nextEditor;
              });
            }}
            onSave={handleSaveEditor}
            onCancel={() => navigate(() => {})}
          />
        ) : selected ? (
          <section className='min-w-0 p-5 sm:p-6' data-testid='developer-resource'>
            <div className='flex flex-wrap items-start justify-between gap-4'>
              <div className='min-w-0 space-y-1'>
                <h2 className='flex flex-wrap items-center gap-2 text-lg font-semibold'>
                  <span>{label(ui.resource)}</span>
                  <Badge variant='secondary'>{t(nodeType(ui.resource))}</Badge>
                </h2>
                <code
                  className={`block break-all text-xs ${
                    keyChanges.some((c) => c.after === ui.resource)
                      ? 'font-medium text-primary'
                      : 'text-muted-foreground'
                  }`}
                >
                  {ui.resource}
                </code>
                {selected.parent && (
                  <p className='text-xs text-muted-foreground'>{breadcrumb(ui.resource)}</p>
                )}
              </div>

              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  data-testid='toggle-resource-visibility'
                  disabled={disabled}
                  onClick={() => {
                    const hidden = isResourceHidden(resources, ui.resource);
                    onMutate((next) => {
                      setResourceVisibility(
                        next.document.resource_catalog.resources,
                        ui.resource,
                        hidden
                      );
                    });
                  }}
                >
                  {isResourceHidden(resources, ui.resource) ? (
                    <Icons.eye className='size-4' />
                  ) : (
                    <Icons.eyeOff className='size-4' />
                  )}
                  {t(isResourceHidden(resources, ui.resource) ? 'showNode' : 'hideNode')}
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={disabled || !moveOptions.length}
                  onClick={() => {
                    setMoveParent(moveOptions[0]?.value ?? '');
                    setMoveDialogOpen(true);
                  }}
                >
                  <Icons.folderMove className='size-4' />
                  {t('moveTo')}
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='icon-sm'
                  disabled={disabled || !upDestination}
                  aria-label={t('up')}
                  title={stepHint(-1)}
                  onClick={() => {
                    if (upDestination) relocate(ui.resource, upDestination);
                  }}
                >
                  <Icons.arrowUp className='size-4' />
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='icon-sm'
                  disabled={disabled || !downDestination}
                  aria-label={t('down')}
                  title={stepHint(1)}
                  onClick={() => {
                    if (downDestination) relocate(ui.resource, downDestination);
                  }}
                >
                  <Icons.arrowDown className='size-4' />
                </Button>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={disabled}
                  onClick={() => openEdit(detailTab === 'references' ? 'basic' : detailTab)}
                >
                  <Icons.pencil className='size-4' />
                  {t('edit')}
                </Button>
                <Button
                  type='button'
                  variant='destructive'
                  size='sm'
                  disabled={disabled}
                  onClick={handleRequestRemove}
                >
                  {t('delete')}
                </Button>
              </div>
            </div>

            {keyChanges.some((change) => change.after === ui.resource) && (
              <section
                role='status'
                aria-live='polite'
                className='mt-4 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4 text-xs'
              >
                <strong className='flex items-center gap-1.5 text-sm font-medium'>
                  <Icons.replace aria-hidden='true' className='size-4 text-primary' />
                  {t('wordsChanged')}
                </strong>
                <p className='text-muted-foreground'>{t('wordMigrationHint')}</p>
                <div className='space-y-1'>
                  {keyChanges.map((change) => (
                    <div key={change.after} className='flex flex-wrap items-center gap-2'>
                      <code className='break-all text-muted-foreground'>{change.before}</code>
                      <Icons.arrowRight aria-hidden='true' className='size-3.5 shrink-0' />
                      <code className='break-all font-medium text-primary'>{change.after}</code>
                      {change.numbered && (
                        <Badge variant='outline' className='text-[11px]'>
                          {t('conflictNumbered')}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className='mt-5'>
              <div role='tablist' className='mb-6 flex flex-wrap gap-6 border-b'>
                <button
                  type='button'
                  role='tab'
                  aria-selected={detailTab === 'basic'}
                  onClick={() =>
                    onMutate((next) => {
                      next.ui.resourceTab = 'basic';
                    })
                  }
                  className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
                >
                  <Icons.product aria-hidden='true' className='size-4' />
                  {t('basicInfo')}
                </button>
                {selected.kind === 'resource' && (
                  <>
                    <button
                      type='button'
                      role='tab'
                      aria-selected={detailTab === 'entries'}
                      onClick={() =>
                        onMutate((next) => {
                          next.ui.resourceTab = 'entries';
                        })
                      }
                      className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
                    >
                      <Icons.layoutTopLeft aria-hidden='true' className='size-4' />
                      {t('entries')}
                      <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                        {entries.length}
                      </span>
                    </button>
                    <button
                      type='button'
                      role='tab'
                      aria-selected={detailTab === 'operations'}
                      onClick={() =>
                        onMutate((next) => {
                          next.ui.resourceTab = 'operations';
                        })
                      }
                      className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
                    >
                      <Icons.adjustments aria-hidden='true' className='size-4' />
                      {t('operations')}
                      <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                        {selected.permission_scope === '*'
                          ? '*'
                          : Object.keys(selected.operations ?? {}).length}
                      </span>
                    </button>
                  </>
                )}
                {referenceCollection && (
                  <button
                    type='button'
                    role='tab'
                    aria-selected={detailTab === 'references'}
                    onClick={() =>
                      onMutate((next) => {
                        next.ui.resourceTab = 'references';
                      })
                    }
                    className='inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-muted-foreground transition hover:text-primary aria-selected:border-primary aria-selected:text-primary'
                  >
                    <Icons.link aria-hidden='true' className='size-4' />
                    {t('references')}
                    <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                      {selected.references?.length ?? 0}
                    </span>
                  </button>
                )}
              </div>

              {detailTab === 'basic' && (
                <div className='space-y-5'>
                  <div>
                    <h3 className='text-[15px] font-semibold'>{t('basicInfo')}</h3>
                    <p className='mt-1 text-[13px] text-muted-foreground'>
                      {t('basicInfoDescription')}
                    </p>
                    <p className='mt-1 text-[13px] text-muted-foreground'>
                      {t('resourceNameHint')}
                    </p>
                  </div>
                  <dl className='grid grid-cols-1 gap-x-6 gap-y-5 rounded-lg border p-5 text-sm sm:grid-cols-2'>
                    <div>
                      <dt className='mb-1.5 text-[13px] text-muted-foreground'>{t('zh')}</dt>
                      <dd className='break-words'>
                        {text(catalog, 'zh-CN', 'resources', ui.resource) || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className='mb-1.5 text-[13px] text-muted-foreground'>English</dt>
                      <dd className='break-words'>
                        {text(catalog, 'en-US', 'resources', ui.resource) || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className='mb-1.5 text-[13px] text-muted-foreground'>{t('parent')}</dt>
                      <dd className='break-words'>
                        {selected.parent ? breadcrumb(selected.parent) : t('rootDirectory')}
                      </dd>
                    </div>
                    <div>
                      <dt className='mb-1.5 text-[13px] text-muted-foreground' title={t('positionHint')}>
                        {t('position')}
                      </dt>
                      <dd data-testid='resource-position' className='tabular-nums'>
                        {selectedPosition} / {selectedSiblings.length}
                      </dd>
                    </div>
                    {selected.permission_group && (
                      <div>
                        <dt className='mb-1.5 text-[13px] text-muted-foreground'>
                          {t('linkedPermissionGroup')}
                        </dt>
                        <dd data-testid='resource-permission-group' className='break-words'>
                          {groupPreview.groups.find((g) => g.key === selected.permission_group)
                            ?.names[locale as 'zh-CN' | 'en-US'] || selected.permission_group}
                        </dd>
                      </div>
                    )}
                    {selected.kind === 'resource' && (
                      <div>
                        <dt className='mb-1.5 text-[13px] text-muted-foreground'>
                          {t('permissionScope')}
                        </dt>
                        <dd data-testid='resource-permission-scope'>
                          {selected.permission_scope === '*' ? '*' : t('configuredScope')}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className='mb-1.5 text-[13px] text-muted-foreground'>
                        {t('frontendVisible')}
                      </dt>
                      <dd data-testid='resource-frontend-visible'>
                        {t(
                          !isResourceHidden(resources, ui.resource)
                            ? 'frontendShown'
                            : 'frontendHidden'
                        )}
                      </dd>
                    </div>
                  </dl>
                  {selected.kind === 'directory' && (
                    <p className='text-[13px] text-muted-foreground'>
                      {t('directoryContentsHint')}
                    </p>
                  )}
                </div>
              )}

              {detailTab === 'entries' && selected.kind === 'resource' && (
                <section className='space-y-4'>
                  <div className='flex flex-wrap items-center justify-between gap-4'>
                    <div className='flex items-center gap-3'>
                      <span className='grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary'>
                        <Icons.layoutTopLeft aria-hidden='true' className='size-4.5' />
                      </span>
                      <div>
                        <h3 className='flex items-center gap-2 text-[15px] font-semibold'>
                          <span>{t('entries')}</span>
                          <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                            {entries.length}
                          </span>
                        </h3>
                        <p className='mt-0.5 text-[13px] text-muted-foreground'>
                          {t('entriesDescription')}
                        </p>
                      </div>
                    </div>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={disabled}
                      onClick={() => openEdit('entries')}
                    >
                      <Icons.pencil className='size-4' />
                      {t('editEntry')}
                    </Button>
                  </div>

                  {!entries.length ? (
                    <div className='flex flex-wrap items-center gap-3.5 rounded-lg border border-dashed bg-muted/20 p-5'>
                      <Icons.panelTopDashed
                        aria-hidden='true'
                        className='size-6 shrink-0 text-muted-foreground'
                      />
                      <div className='min-w-0 flex-1'>
                        <strong className='block text-sm font-medium'>{t('noEntries')}</strong>
                        <p className='mt-1 text-[13px] text-muted-foreground'>
                          {t('noEntriesDescription')}
                        </p>
                      </div>
                      <Button
                        type='button'
                        variant='link'
                        size='sm'
                        disabled={disabled}
                        onClick={() => openEdit('entries')}
                      >
                        {t('addEntry')}
                      </Button>
                    </div>
                  ) : (
                    <div className='grid gap-3'>
                      {entries.map(([key, entry]) => (
                        <article key={key} className='rounded-lg border p-4.5'>
                          <div className='flex items-start gap-2.5'>
                            <Icons.panelTop
                              aria-hidden='true'
                              className='mt-0.5 size-4.5 shrink-0 text-muted-foreground'
                            />
                            <div className='min-w-0 flex-1'>
                              <strong className='block text-sm font-medium'>
                                {text(catalog, locale, 'menus', key) || key}
                              </strong>
                              <code className='mt-0.5 block break-all text-xs text-muted-foreground'>
                                {key}
                              </code>
                            </div>
                          </div>
                          <dl className='mt-4 border-t pt-4 text-sm'>
                            <dt className='mb-1 text-xs text-muted-foreground'>{t('route')}</dt>
                            <dd className='break-all'>
                              <code>{entry.path}</code>
                            </dd>
                          </dl>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {detailTab === 'operations' && selected.kind === 'resource' && (
                <section className='space-y-4'>
                  <div className='flex flex-wrap items-center justify-between gap-4'>
                    <div className='flex items-center gap-3'>
                      <span className='grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary'>
                        <Icons.adjustments aria-hidden='true' className='size-4.5' />
                      </span>
                      <div>
                        <h3 className='flex items-center gap-2 text-[15px] font-semibold'>
                          <span>{t('operations')}</span>
                          <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-xs font-normal'>
                            {selected.permission_scope === '*'
                              ? '*'
                              : Object.keys(selected.operations ?? {}).length}
                          </span>
                        </h3>
                        {selected.permission_scope !== '*' && (
                          <p className='mt-0.5 text-[13px] text-muted-foreground'>
                            {t('operationsDescription')}
                          </p>
                        )}
                      </div>
                    </div>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={disabled}
                      onClick={() => openEdit('operations')}
                    >
                      <Icons.tableSettings className='size-4' />
                      {t('configure')}
                    </Button>
                  </div>

                  {selected.permission_scope === '*' ? (
                    <div
                      data-testid='resource-all-permissions'
                      className='space-y-2 rounded-lg border p-4.5'
                    >
                      <div className='flex items-center gap-2.5'>
                        <span className='grid size-7.5 shrink-0 place-items-center rounded bg-primary/10 text-primary'>
                          <Icons.shieldCheck aria-hidden='true' className='size-4' />
                        </span>
                        <strong className='text-sm font-semibold'>{t('allScope')}</strong>
                      </div>
                      <p className='text-[13px] text-muted-foreground'>
                        {t('allScopeDescription')}
                      </p>
                    </div>
                  ) : !Object.keys(selected.operations ?? {}).length ? (
                    <div className='flex items-center gap-3.5 rounded-lg border border-dashed bg-muted/20 p-5'>
                      <Icons.adjustments
                        aria-hidden='true'
                        className='size-6 shrink-0 text-muted-foreground'
                      />
                      <div>
                        <strong className='block text-sm font-medium'>{t('noOperations')}</strong>
                        <p className='mt-1 text-[13px] text-muted-foreground'>
                          {t('operationsDescription')}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className='divide-y overflow-hidden rounded-lg border'>
                      {Object.entries(selected.operations ?? {}).map(([operation, binding]) => {
                        const isOpen = openOps.includes(operation);
                        return (
                          <div key={operation}>
                            <div className='flex items-center gap-3 px-5 py-4'>
                              <button
                                type='button'
                                aria-expanded={isOpen}
                                onClick={() =>
                                  setOpenOps((prev) =>
                                    prev.includes(operation)
                                      ? prev.filter((o) => o !== operation)
                                      : [...prev, operation]
                                  )
                                }
                                className='flex min-w-0 flex-1 items-center gap-2.5 text-start'
                              >
                                <span className='grid size-7.5 shrink-0 place-items-center rounded bg-muted text-muted-foreground'>
                                  <OpIcon op={operation} />
                                </span>
                                <strong className='text-sm font-semibold'>
                                  {textLabel(`operations.${operation}`)}
                                </strong>
                                <code className='text-xs text-muted-foreground'>{operation}</code>
                                <span className='ms-auto text-xs text-muted-foreground'>
                                  {binding.button_keys.length} {t('featureCountLabel')}
                                </span>
                              </button>
                              <Button
                                type='button'
                                variant='link'
                                size='sm'
                                className='h-auto p-0 text-xs'
                                disabled={disabled}
                                aria-label={`${t('configure')} ${textLabel(`operations.${operation}`)}`}
                                onClick={() => openEdit('operations', operation)}
                              >
                                {t('configure')}
                              </Button>
                              <Icons.chevronDown
                                aria-hidden='true'
                                className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                            {isOpen && (
                              <div className='space-y-3 border-t px-5 pt-3 pb-5'>
                                {binding.button_keys.map((key) => (
                                  <article key={key} className='rounded-lg border p-4.5'>
                                    <div className='mb-4 flex items-start gap-2.5'>
                                      <Icons.blocks
                                        aria-hidden='true'
                                        className='mt-0.5 size-4.5 shrink-0 text-primary'
                                      />
                                      <div className='min-w-0 flex-1'>
                                        <strong className='block text-sm font-medium'>
                                          {text(catalog, locale, 'features', key) || key}
                                        </strong>
                                        <code className='mt-0.5 block break-all text-xs text-muted-foreground'>
                                          {key}
                                        </code>
                                      </div>
                                    </div>
                                    <ResourceFeatureMappings
                                      feature={catalog.resource_catalog.buttons[key]}
                                    />
                                  </article>
                                ))}
                                {!binding.button_keys.length && (
                                  <p className='text-xs text-muted-foreground'>
                                    {t('noFeaturesHint')}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {detailTab === 'references' && referenceCollection && (
                <section className='space-y-4'>
                  <div className='flex flex-wrap items-center justify-between gap-3'>
                    <h3 className='text-[15px] font-semibold'>{t('references')}</h3>
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={disabled}
                      onClick={() => openEdit('basic')}
                    >
                      <Icons.link className='size-4' />
                      {t('manageReferences')}
                    </Button>
                  </div>
                  <p className='text-[13px] text-muted-foreground'>
                    {t('referenceOwnershipHint')}
                  </p>
                  <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                    {(selected.references ?? []).map((key) => (
                      <button
                        key={key}
                        type='button'
                        disabled={!resources[key]}
                        aria-label={`${t('goToOriginal')} ${breadcrumb(key)}`}
                        onClick={() => jumpToResource(key)}
                        className='flex items-center gap-3 rounded-lg border border-dashed border-muted-foreground/50 bg-card p-4 text-start transition hover:border-primary hover:bg-primary/5 hover:text-primary disabled:opacity-40'
                      >
                        {resources[key]?.kind === 'directory' ? (
                          <Icons.workspace aria-hidden='true' className='size-4.5 shrink-0' />
                        ) : (
                          <Icons.product aria-hidden='true' className='size-4.5 shrink-0' />
                        )}
                        <span className='min-w-0 flex-1'>
                          <strong className='block text-sm font-medium'>{label(key)}</strong>
                          <small className='mt-1 block break-words text-xs text-muted-foreground'>
                            {breadcrumb(key)}
                          </small>
                          <span className='mt-2 flex flex-wrap gap-1'>
                            {referencedOperations(
                              catalog.resource_catalog,
                              ui.resource,
                              key
                            ).map((op) => (
                              <Badge key={op} variant='secondary' className='text-xs'>
                                {textLabel(`operations.${op}`)}
                              </Badge>
                            ))}
                          </span>
                        </span>
                        <Icons.cornerUpRight aria-hidden='true' className='size-4.5 shrink-0' />
                      </button>
                    ))}
                  </div>
                  {!selected.references?.length && (
                    <p className='text-[13px] text-muted-foreground'>{t('noReferences')}</p>
                  )}
                </section>
              )}
            </div>
          </section>
        ) : (
          <div className='grid place-items-center p-10 text-center text-sm text-muted-foreground'>
            {t('selectResource')}
          </div>
        )}
      </div>

      <Dialog open={moveDialogOpen} onOpenChange={setMoveDialogOpen}>
        <DialogContent className='sm:max-w-lg'>
          <DialogTitle>{t('moveTo')}</DialogTitle>
          {ui.resource && (
            <p className='text-sm text-muted-foreground'>{breadcrumb(ui.resource)}</p>
          )}
          <div className='grid gap-2'>
            <Label htmlFor='developer-move-parent'>{t('parent')}</Label>
            <StyledSelect
              id='developer-move-parent'
              ariaLabel={t('parent')}
              disabled={disabled}
              value={moveParent}
              options={moveOptions}
              onChange={setMoveParent}
            />
            <p className='text-xs text-muted-foreground'>{t('moveDestinationHint')}</p>
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setMoveDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              type='button'
              disabled={disabled || !moveOptions.some((o) => o.value === moveParent)}
              onClick={() => {
                if (relocate(ui.resource, { parent: moveParent })) {
                  setMoveDialogOpen(false);
                }
              }}
            >
              {t('confirmMove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AdminConfirm
        open={!!removeTarget}
        title={t('deleteConfirm')}
        description={removeTarget ? label(removeTarget) : ''}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        busy={false}
        onClose={() => setRemoveTarget('')}
        onConfirm={() => {
          const key = removeTarget;
          setRemoveTarget('');
          if (!key) return;
          onMutate((next) => {
            const nodes = next.document.resource_catalog.resources;
            const node = nodes[key];
            for (const binding of Object.values(node?.operations ?? {})) {
              for (const feature of binding.button_keys) {
                delete next.document.resource_catalog.buttons[feature];
              }
            }
            delete nodes[key];
            for (const sibling of Object.values(nodes)) {
              if (sibling.child_order) {
                sibling.child_order = sibling.child_order.filter((item) => item.key !== key);
              }
            }
            next.ui.resource = '';
          });
        }}
      />
    </div>
  );
}
