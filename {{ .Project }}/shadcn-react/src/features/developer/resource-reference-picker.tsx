'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Icons } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/features/i18n/locale-context';
import { resourceBreadcrumb, resourceTree } from '@/features/permissions/resource-catalog';
import {
  availableReferenceOperations,
  canReferenceResource,
  referencedOperations
} from '@/features/permissions/resource-references';
import { useAdminText } from '@/features/system/components/admin-ui';
import { text, type Catalog, type ResourceEditor } from './catalog-model';

type TreeNode = ReturnType<typeof resourceTree>[number];

export default function ResourceReferencePicker({
  catalog,
  scope,
  draft,
  disabled,
  onChange
}: {
  catalog: Catalog;
  scope: string;
  draft: ResourceEditor;
  disabled: boolean;
  onChange: (patch: Partial<ResourceEditor>) => void;
}) {
  const { locale } = useLocale();
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const [query, setQuery] = useState('');
  const [pendingReference, setPendingReference] = useState('');
  const [pendingOperations, setPendingOperations] = useState<string[]>([]);

  const label = (key: string) =>
    text(catalog, locale, 'resources', key) || text(catalog, 'en-US', 'resources', key) || key;
  const breadcrumb = (key: string) => resourceBreadcrumb(catalog.resource_catalog, key, label);

  const candidateCatalog = useMemo(
    () => ({
      ...catalog.resource_catalog,
      resources: {
        ...catalog.resource_catalog.resources,
        [draft.key]: {
          kind: 'directory' as const,
          sort: draft.sort,
          parent: draft.parent || undefined,
          references: draft.references,
          reference_operations: draft.referenceOperations
        }
      }
    }),
    [catalog.resource_catalog, draft]
  );

  const tree = useMemo(
    () => resourceTree(catalog.resource_catalog, scope, query, label),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, scope, query, locale]
  );

  const availableOps = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(catalog.resource_catalog.resources).map((key) => [
          key,
          availableReferenceOperations(candidateCatalog, key)
        ])
      ),
    [catalog.resource_catalog.resources, candidateCatalog]
  );

  const isReferenced = (key: string) => draft.references.includes(key);
  const canAdd = (key: string) => canReferenceResource(candidateCatalog, draft.key, key);
  const isDirectory = (key: string) => catalog.resource_catalog.resources[key]?.kind === 'directory';
  const selectedOperations = (key: string) =>
    isReferenced(key)
      ? (draft.referenceOperations?.[key] ??
        referencedOperations(candidateCatalog, draft.key, key))
      : [];

  function remove(key: string) {
    if (disabled) return;
    const nextOps = { ...(draft.referenceOperations ?? {}) };
    delete nextOps[key];
    onChange({
      references: draft.references.filter((target) => target !== key),
      referenceOperations: nextOps
    });
  }

  function toggleOperation(key: string, operation: string, checked: boolean) {
    if (disabled || !isReferenced(key)) return;
    if (checked && !availableOps[key]?.includes(operation)) return;
    const previous = selectedOperations(key);
    const nextSelected = catalog.operations.filter((op) =>
      op === operation ? checked : previous.includes(op)
    );
    if (nextSelected.length === 0) {
      remove(key);
      return;
    }
    onChange({
      referenceOperations: {
        ...(draft.referenceOperations ?? {}),
        [key]: nextSelected
      }
    });
  }

  function cancelAdd() {
    setPendingReference('');
    setPendingOperations([]);
  }

  function beginAdd(key: string) {
    if (disabled || isReferenced(key) || !canAdd(key) || !availableOps[key]?.length) return;
    setPendingReference(key);
    setPendingOperations([]);
  }

  function togglePending(operation: string, checked: boolean) {
    if (disabled) return;
    setPendingOperations((prev) =>
      catalog.operations.filter((op) => (op === operation ? checked : prev.includes(op)))
    );
  }

  function confirmAdd() {
    const key = pendingReference;
    if (
      disabled ||
      !key ||
      isReferenced(key) ||
      !canAdd(key) ||
      pendingOperations.length === 0 ||
      pendingOperations.some((op) => !availableOps[key]?.includes(op))
    )
      return;
    onChange({
      references: [...draft.references, key],
      referenceOperations: {
        ...(draft.referenceOperations ?? {}),
        [key]: [...pendingOperations]
      }
    });
    cancelAdd();
  }

  function renderNodes(items: TreeNode[], depth = 0): ReactNode {
    return (
      <ul className={depth > 0 ? 'ms-4 mt-1 space-y-1 border-s ps-3' : 'space-y-1'}>
        {items.map((item) => {
          const key = String(item.key);
          const referenced = isReferenced(key);
          const addable = canAdd(key);
          const ops = availableOps[key] ?? [];
          return (
            <li key={key}>
              <div className='flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50'>
                <span
                  className='flex min-w-[100px] flex-1 items-center gap-2 break-words'
                  title={breadcrumb(key)}
                >
                  {isDirectory(key) ? (
                    <Icons.workspace aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  ) : (
                    <Icons.product aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
                  )}
                  <span>{item.title}</span>
                </span>
                {referenced ? (
                  <Badge variant='outline' className='border-dashed text-xs'>
                    {t('referenceAdded')}
                  </Badge>
                ) : addable ? (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='h-auto p-0 text-xs'
                    disabled={disabled || !ops.length}
                    title={ops.length ? undefined : t('referenceNoOperations')}
                    aria-label={`${t('addReference')} ${breadcrumb(key)}`}
                    aria-expanded={pendingReference === key}
                    onClick={() => beginAdd(key)}
                  >
                    <Icons.add aria-hidden='true' className='size-3.5' />
                    {t('addReference')}
                  </Button>
                ) : (
                  <span
                    className='text-xs text-muted-foreground'
                    title={t('referenceUnavailableHint')}
                  >
                    {t('referenceUnavailable')}
                  </span>
                )}

                {referenced && (
                  <div
                    className='mt-1 flex w-full flex-wrap items-center gap-3 ps-5'
                    aria-label={`${label(key)} / ${t('operation')}`}
                  >
                    {catalog.operations.map((operation) => {
                      const checked = selectedOperations(key).includes(operation);
                      const opDisabled =
                        disabled || ((!addable || !ops.includes(operation)) && !checked);
                      return (
                        <label key={operation} className='flex items-center gap-1.5 text-xs'>
                          <Checkbox
                            checked={checked}
                            disabled={opDisabled}
                            aria-label={`${breadcrumb(key)} / ${textLabel(`operations.${operation}`)}`}
                            onCheckedChange={(next) => toggleOperation(key, operation, !!next)}
                          />
                          <span aria-hidden='true'>{textLabel(`operations.${operation}`)}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {!referenced && pendingReference === key && (
                  <div className='mt-1.5 w-full space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3'>
                    <strong className='block text-xs font-medium'>
                      {t('referenceOperationsTitle')}
                    </strong>
                    <div className='flex flex-wrap items-center gap-3'>
                      {catalog.operations.map((operation) => (
                        <label key={operation} className='flex items-center gap-1.5 text-xs'>
                          <Checkbox
                            checked={pendingOperations.includes(operation)}
                            disabled={disabled || !ops.includes(operation)}
                            aria-label={`${breadcrumb(key)} / ${textLabel(`operations.${operation}`)}`}
                            onCheckedChange={(next) => togglePending(operation, !!next)}
                          />
                          <span aria-hidden='true'>{textLabel(`operations.${operation}`)}</span>
                        </label>
                      ))}
                    </div>
                    <div className='flex flex-wrap items-center gap-2 pt-1'>
                      <span className='me-auto text-xs text-muted-foreground'>
                        {t('referenceChooseOperations')}
                      </span>
                      <Button
                        type='button'
                        variant='outline'
                        size='sm'
                        disabled={disabled}
                        onClick={cancelAdd}
                      >
                        {t('cancel')}
                      </Button>
                      <Button
                        type='button'
                        size='sm'
                        disabled={disabled || !pendingOperations.length}
                        onClick={confirmAdd}
                      >
                        {t('confirmAddReference')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              {!!item.children?.length && renderNodes(item.children, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className='space-y-3 rounded-lg border p-4' data-testid='resource-reference-picker'>
      <div className='flex items-start gap-2.5 rounded-md border border-primary/25 bg-primary/5 p-3'>
        <Icons.info aria-hidden='true' className='mt-0.5 size-4 shrink-0 text-primary' />
        <div className='min-w-0 text-xs leading-relaxed'>
          <div className='font-medium'>{t('referenceOperationsTitle')}</div>
          <p className='mt-0.5 text-muted-foreground'>{t('referencePermissionHint')}</p>
        </div>
      </div>

      <p className='text-xs leading-relaxed text-muted-foreground'>{t('referencePickerHint')}</p>

      <div className='relative'>
        <Input
          value={query}
          disabled={disabled}
          placeholder={t('searchReferences')}
          aria-label={t('searchReferences')}
          className='pe-8'
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            type='button'
            aria-label={textLabel('system.common.reset')}
            onClick={() => setQuery('')}
            className='absolute inset-y-0 end-0 grid w-8 place-items-center text-muted-foreground hover:text-foreground'
          >
            <Icons.close aria-hidden='true' className='size-3.5' />
          </button>
        )}
      </div>

      <div className='max-h-80 overflow-auto'>
        {tree.length ? (
          renderNodes(tree)
        ) : (
          <p className='py-6 text-center text-sm text-muted-foreground'>
            {t('noReferenceMatches')}
          </p>
        )}
      </div>

      <div className='space-y-2 border-t pt-3'>
        <div className='flex flex-wrap items-center gap-2 text-xs'>
          <strong className='font-semibold'>
            {t('selectedReferences')} {draft.references.length}
          </strong>
          <span className='text-muted-foreground'>{t('referenceSelectedOperationsHint')}</span>
        </div>
        {draft.references.map((key) => (
          <div
            key={key}
            className='flex flex-wrap items-center gap-2 rounded-md border border-dashed px-2.5 py-2 text-sm'
          >
            <Icons.link aria-hidden='true' className='size-3.5 shrink-0 text-muted-foreground' />
            <span className='min-w-0 flex-1 break-words'>{breadcrumb(key)}</span>
            <div className='flex flex-wrap gap-1'>
              {selectedOperations(key).map((op) => (
                <Badge key={op} variant='secondary' className='text-xs'>
                  {textLabel(`operations.${op}`)}
                </Badge>
              ))}
            </div>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              disabled={disabled}
              aria-label={`${t('removeReference')} ${breadcrumb(key)}`}
              onClick={() => remove(key)}
              className='h-auto px-2 py-0.5 text-xs text-muted-foreground hover:text-destructive'
            >
              {t('removeReference')}
            </Button>
          </div>
        ))}
        {!draft.references.length && (
          <p className='text-xs text-muted-foreground'>{t('noReferences')}</p>
        )}
      </div>
    </section>
  );
}
