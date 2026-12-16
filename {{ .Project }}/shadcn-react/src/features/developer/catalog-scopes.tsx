'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { MetadataScope, MetadataScopeAccess } from '@/features/permissions/types';
import { useAdminText } from '@/features/system/components/admin-ui';
import { enabledScopes, setText, text, type Catalog } from './catalog-model';

const normalizeScopeIdentifier = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');

function MaybeTooltip({ tip, children }: { tip?: string; children: ReactNode }) {
  if (!tip) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className='inline-flex' />}>{children}</TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

export default function CatalogScopes({
  catalog,
  scopeAccess,
  newScope,
  disabled,
  onChangeNewScope,
  onChange
}: {
  catalog: Catalog;
  scopeAccess?: MetadataScopeAccess;
  newScope: string;
  disabled: boolean;
  onChangeNewScope: (value: string) => void;
  onChange: (mutate: (document: Catalog) => void) => void;
}) {
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  const [error, setError] = useState('');

  const activeScopeCount = enabledScopes(catalog).length;
  const canAddScope = !scopeAccess || scopeAccess.all;
  const canManageScope = (key: string) =>
    !scopeAccess || scopeAccess.all || scopeAccess.scopes.includes(key);
  const canMoveScope = (index: number, delta: number) => {
    const target = index + delta;
    const current = catalog.scopes[index];
    const neighbor = catalog.scopes[target];
    if (!current || !neighbor) return false;
    return canManageScope(current.key) && canManageScope(neighbor.key);
  };
  const isLastEnabledScope = (scope: MetadataScope) => scope.enabled && activeScopeCount <= 1;

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const raw = input.value;
    const cursor = input.selectionStart;
    const normalized = normalizeScopeIdentifier(raw);
    onChangeNewScope(normalized);
    if (raw !== normalized && cursor !== null) {
      const pos = normalizeScopeIdentifier(raw.slice(0, cursor)).length;
      requestAnimationFrame(() => input.setSelectionRange(pos, pos));
    }
    setError('');
  }

  function toggleScope(scope: MetadataScope, enabled: boolean) {
    if (disabled || !canManageScope(scope.key)) return;
    if (!enabled && isLastEnabledScope(scope)) {
      setError('atLeastOneEnabledScope');
      return;
    }
    onChange((document) => {
      const target = document.scopes.find((item) => item.key === scope.key);
      if (target) target.enabled = enabled;
    });
    setError('');
  }

  function addScope() {
    if (disabled || !canAddScope) return;
    const normalized = normalizeScopeIdentifier(newScope);
    onChangeNewScope(normalized);
    if (!/^[a-z]+$/.test(normalized)) {
      setError('scopeIdentifierInvalid');
      return;
    }
    if (catalog.scopes.some((item) => item.key === normalized)) {
      setError('duplicate');
      return;
    }
    onChange((document) => {
      document.scopes.push({ key: normalized, enabled: true });
    });
    onChangeNewScope('');
    setError('');
  }

  function removeScope(scope: MetadataScope) {
    if (disabled || !canManageScope(scope.key)) return;
    if (isLastEnabledScope(scope)) {
      setError('atLeastOneEnabledScope');
      return;
    }
    if (
      Object.keys(catalog.resource_catalog.resources).some((key) =>
        key.startsWith(`${scope.key}:`)
      )
    ) {
      setError('scopeInUse');
      return;
    }
    onChange((document) => {
      const idx = document.scopes.findIndex((item) => item.key === scope.key);
      if (idx !== -1) document.scopes.splice(idx, 1);
    });
    setError('');
  }

  function move(index: number, delta: number) {
    if (disabled || !canMoveScope(index, delta)) return;
    const target = index + delta;
    if (target < 0 || target >= catalog.scopes.length) return;
    onChange((document) => {
      const first = document.scopes[index];
      const second = document.scopes[target];
      if (first !== undefined && second !== undefined) {
        document.scopes[target] = first;
        document.scopes[index] = second;
      }
    });
  }

  return (
    <TooltipProvider>
      <section className='max-w-[1040px]' aria-label={t('scopes')}>
        <header className='mb-4'>
          <h2 className='text-lg font-semibold leading-6'>{t('scopes')}</h2>
          <p className='mt-1.5 text-[13px] leading-relaxed text-muted-foreground'>
            {t('scopesHint')}
          </p>
        </header>

        <div className='overflow-x-auto rounded-lg border'>
          <table className='w-full min-w-[740px] text-start text-sm'>
            <thead className='border-b bg-muted/50 text-xs text-muted-foreground'>
              <tr>
                <th className='px-4 py-3 text-start font-medium'>{t('identifier')}</th>
                <th className='w-[110px] px-4 py-3 text-start font-medium'>{t('status')}</th>
                <th className='px-4 py-3 text-start font-medium'>{t('zh')}</th>
                <th className='px-4 py-3 text-start font-medium'>English</th>
                <th className='w-[180px] px-4 py-3 text-start font-medium'>{t('actions')}</th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {catalog.scopes.map((scope, index) => {
                const manageable = canManageScope(scope.key);
                const lastEnabled = isLastEnabledScope(scope);
                const switchTip = !manageable
                  ? t('scopeAdminRequired')
                  : lastEnabled
                    ? t('atLeastOneEnabledScope')
                    : undefined;
                const upAllowed = canMoveScope(index, -1);
                const downAllowed = canMoveScope(index, 1);
                const removeTip = !manageable
                  ? t('scopeAdminRequired')
                  : lastEnabled
                    ? t('atLeastOneEnabledScope')
                    : undefined;

                return (
                  <tr key={scope.key}>
                    <td className='px-4 py-3 align-middle'>
                      <code className='inline-block whitespace-nowrap rounded border bg-muted/65 px-2 py-1 text-xs'>
                        {scope.key}
                      </code>
                    </td>
                    <td className='px-4 py-3 align-middle'>
                      <MaybeTooltip tip={switchTip}>
                        <Switch
                          data-testid={`scope-enabled-${scope.key}`}
                          aria-label={`${scope.key} ${t('status')}`}
                          checked={scope.enabled}
                          disabled={disabled || !manageable || lastEnabled}
                          onCheckedChange={(checked) => toggleScope(scope, checked)}
                        />
                      </MaybeTooltip>
                    </td>
                    <td className='px-4 py-3 align-middle'>
                      <Input
                        disabled={disabled || !manageable}
                        aria-label={`${scope.key} zh-CN`}
                        value={text(catalog, 'zh-CN', 'scopes', scope.key)}
                        onChange={(event) =>
                          onChange((document) =>
                            setText(document, 'zh-CN', 'scopes', scope.key, event.target.value)
                          )
                        }
                      />
                    </td>
                    <td className='px-4 py-3 align-middle'>
                      <Input
                        disabled={disabled || !manageable}
                        aria-label={`${scope.key} en-US`}
                        value={text(catalog, 'en-US', 'scopes', scope.key)}
                        onChange={(event) =>
                          onChange((document) =>
                            setText(document, 'en-US', 'scopes', scope.key, event.target.value)
                          )
                        }
                      />
                    </td>
                    <td className='px-4 py-3 align-middle'>
                      <div className='flex items-center gap-2 whitespace-nowrap'>
                        <MaybeTooltip
                          tip={index > 0 && !upAllowed ? t('scopeAdminRequired') : undefined}
                        >
                          <Button
                            type='button'
                            variant='outline'
                            size='icon-sm'
                            disabled={disabled || index === 0 || !upAllowed}
                            aria-label={`${t('up')} ${scope.key}`}
                            title={t('up')}
                            onClick={() => move(index, -1)}
                          >
                            <Icons.arrowUp className='size-4' />
                          </Button>
                        </MaybeTooltip>
                        <MaybeTooltip
                          tip={
                            index < catalog.scopes.length - 1 && !downAllowed
                              ? t('scopeAdminRequired')
                              : undefined
                          }
                        >
                          <Button
                            type='button'
                            variant='outline'
                            size='icon-sm'
                            disabled={
                              disabled || index === catalog.scopes.length - 1 || !downAllowed
                            }
                            aria-label={`${t('down')} ${scope.key}`}
                            title={t('down')}
                            onClick={() => move(index, 1)}
                          >
                            <Icons.arrowDown className='size-4' />
                          </Button>
                        </MaybeTooltip>
                        <MaybeTooltip tip={removeTip}>
                          <Button
                            type='button'
                            variant='ghost'
                            size='sm'
                            disabled={disabled || !manageable || lastEnabled}
                            className='text-destructive hover:text-destructive'
                            onClick={() => removeScope(scope)}
                          >
                            {t('remove')}
                          </Button>
                        </MaybeTooltip>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className='catalog-add-scope mt-5 max-w-[320px] space-y-1.5'>
          <MaybeTooltip tip={!canAddScope ? t('addScopeAdminRequired') : undefined}>
            <div className='flex w-full items-center gap-2'>
              <Input
                value={newScope}
                disabled={disabled || !canAddScope}
                aria-label={t('newScope')}
                aria-invalid={!!error}
                aria-describedby='developer-new-scope-hint'
                placeholder={t('newScope')}
                autoCapitalize='none'
                spellCheck={false}
                onChange={handleInput}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addScope();
                  }
                }}
              />
              <Button
                type='button'
                variant='outline'
                disabled={disabled || !canAddScope}
                onClick={addScope}
              >
                <Icons.add className='size-4' />
                {t('add')}
              </Button>
            </div>
          </MaybeTooltip>
          <p
            id='developer-new-scope-hint'
            role={error ? 'alert' : undefined}
            className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
          >
            {error ? t(error) : t('scopeIdentifierHint')}
          </p>
        </div>
      </section>
    </TooltipProvider>
  );
}
