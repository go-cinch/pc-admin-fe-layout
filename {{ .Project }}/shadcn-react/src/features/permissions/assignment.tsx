/* oxlint-disable react/set-state-in-effect -- Reset async catalog state when the controlled record changes. */
'use client';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/features/i18n/locale-context';
import ResourceEditor from './resource-editor';
import { filterGrantablePermissionCatalog } from './grantable-catalog';
import { getPermissionCatalog, hydrateActions } from './service';
import { actionSelection, normalizeSelection, selectionFingerprint } from './permission-selection';
import type { ActionResourceBinding, PermissionCatalog } from './types';

export default function PermissionAssignment({
  codes,
  onChange,
  onValidity
}: {
  codes: string[];
  onChange: (value: ActionResourceBinding[] | undefined) => void;
  onValidity: (value: string) => void;
}) {
  const { pick } = useLocale();
  const [catalog, setCatalog] = useState<PermissionCatalog>();
  const [selection, setSelection] = useState<ActionResourceBinding[]>([]);
  const [scope, setScope] = useState('admin');
  const [original, setOriginal] = useState('');
  const [missing, setMissing] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = codes.join(',');
  const editorCatalog = useMemo(
    () =>
      catalog
        ? filterGrantablePermissionCatalog(catalog, {
            mode: 'assignment',
            keepBindings: selection
          })
        : undefined,
    [catalog, selection]
  );
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    onValidity('loading');
    Promise.all([
      getPermissionCatalog('scopes,enabled_scopes,operations,resource_catalog,grantable'),
      hydrateActions(key.split(',').filter(Boolean))
    ])
      .then(([document, actions]) => {
        if (!active) return;
        const codes = key.split(',').filter(Boolean);
        const initial = normalizeSelection(
          document.resource_catalog,
          codes
            .filter((code) => actions.has(code))
            .flatMap((code) => actionSelection(document.resource_catalog, actions.get(code)!))
        );
        const missing = codes.filter((code) => !actions.has(code)).length;
        const filtered = filterGrantablePermissionCatalog(document, {
          mode: 'assignment',
          keepBindings: initial
        });
        const enabledScopes = filtered.enabled_scopes?.length
          ? filtered.enabled_scopes
          : filtered.scopes;
        const enabledSet = new Set(enabledScopes);
        const initialScope =
          initial
            .map((binding) => binding.resource_key.split(':')[0] ?? '')
            .find((item) => enabledSet.has(item)) ??
          enabledScopes[0] ??
          'admin';
        setCatalog(document);
        setSelection(initial);
        setScope(initialScope);
        setOriginal(selectionFingerprint(initial));
        setMissing(missing);
        if (missing) onChange(initial);
        onValidity('');
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          onValidity('error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key, retry]);
  return (
    <div data-testid='association-action' className='space-y-3' aria-busy={loading}>
      {failed && (
        <div role='alert' className='flex items-center gap-3 text-destructive'>
          <span>{pick('Unable to load permission catalog', '无法加载权限目录')}</span>
          <Button type='button' variant='outline' onClick={() => setRetry((value) => value + 1)}>
            {pick('Retry', '重试')}
          </Button>
        </div>
      )}
      {missing > 0 && (
        <p role='status'>
          {pick(
            `${missing} revoked definitions will be removed when saved.`,
            `${missing} 个已撤销权限定义将在保存时移除。`
          )}
        </p>
      )}
      {loading ? (
        <div className='space-y-3 rounded-lg border p-4' aria-hidden='true'>
          <div className='flex items-center justify-between gap-2'>
            <Skeleton className='h-8 w-36' />
            <Skeleton className='h-8 w-24' />
          </div>
          <div className='grid gap-4 md:grid-cols-[14rem_1fr]'>
            <div className='space-y-2 border-e pe-3'>
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className='h-8 w-full' />
              ))}
            </div>
            <div className='space-y-3'>
              <Skeleton className='h-5 w-40' />
              <div className='flex flex-wrap gap-2'>
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className='h-8 w-24' />
                ))}
              </div>
              <Skeleton className='h-24 w-full' />
            </div>
          </div>
        </div>
      ) : (
        editorCatalog &&
        catalog &&
        !failed && (
          <div data-testid='action-resource-selector'>
            <ResourceEditor
              catalog={editorCatalog}
              scope={scope}
              onScopeChange={setScope}
              assignment
              selection={selection}
              onChange={(next) => {
                const preservedOtherScopes = selection.filter(
                  (binding) => !binding.resource_key.startsWith(`${scope}:`)
                );
                const scopedNext = next.filter((binding) =>
                  binding.resource_key.startsWith(`${scope}:`)
                );
                const merged = normalizeSelection(catalog.resource_catalog, [
                  ...preservedOtherScopes,
                  ...scopedNext
                ]);
                setSelection(merged);
                onChange(!missing && selectionFingerprint(merged) === original ? undefined : merged);
              }}
            />
          </div>
        )
      )}
    </div>
  );
}
