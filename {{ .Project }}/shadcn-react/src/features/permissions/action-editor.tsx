'use client';
import { useEffect, useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Icons } from '@/components/icons';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale } from '@/features/i18n/locale-context';
import { StyledSelect } from '@/features/system/components/record-selects';
import { useCatalogLabels } from './catalog-context';
import { groupWords } from './action-group-model';
import { GroupDialog } from './group-controls';
import { getPermissionCatalog } from './service';
import { filterGrantablePermissionCatalog } from './grantable-catalog';
import ResourceEditor from './resource-editor';
import {
  actionResourceBindings,
  resolveResourceBindings,
  resolveResourceSelectionConfig
} from './resource-catalog';
import { actionSelection } from './permission-selection';
import { actionWordPattern } from './action-config';
import type { ActionConfig, PermissionCatalog } from './types';

export default function ActionEditor({
  values,
  recordId,
  onChange,
  onValidity,
  issue,
  editExisting
}: {
  values: Record<string, unknown>;
  recordId?: number;
  issue?: string;
  onChange: (values: Record<string, unknown>) => void;
  onValidity: (value: string) => void;
  editExisting?: (id: number) => void;
}) {
  const { pick } = useLocale();
  const auth = useAuth();
  const canCreateGroup = auth.user?.permission.entries.some(
    (e) =>
      e.menu_path === '/system/action' && e.btns.includes('admin:btn:system:action:create-group')
  );
  const { catalog: translations, label } = useCatalogLabels();
  const [catalog, setCatalog] = useState<PermissionCatalog>();
  const [failed, setFailed] = useState(false);
  const [groupDialog, setGroupDialog] = useState(false);
  const [retry, setRetry] = useState(0);
  const config = values.config as ActionConfig | undefined;
  const [automatic, setAutomatic] = useState(!recordId);
  const [scope, setScope] = useState(String(values.scope || 'admin'));
  const word = String(values.word ?? '');
  const names = (values.names ?? {}) as Record<string, string>;
  useEffect(() => {
    let active = true;
    onValidity('loading');
    getPermissionCatalog()
      .then((data) => {
        if (active) {
          setCatalog(data);
          setFailed(false);
          if (!recordId && !values.scope) {
            const filtered = filterGrantablePermissionCatalog(data, {
              mode: 'definition',
              keepBindings: []
            });
            const firstEnabled = filtered.enabled_scopes?.[0] ?? filtered.scopes[0] ?? 'admin';
            setScope(firstEnabled);
            onChange({ scope: firstEnabled });
          }
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const selection = useMemo(() => {
    if (!catalog || !config) return [];
    try {
      return actionSelection(catalog.resource_catalog, { code: '', word: `${scope}:`, config });
    } catch {
      return actionResourceBindings(config);
    }
  }, [catalog, config, scope]);
  const editorCatalog = useMemo(() => {
    if (!catalog) return undefined;
    if (config?.builtin === 'default') return catalog;
    return filterGrantablePermissionCatalog(catalog, {
      mode: 'definition',
      keepBindings: selection
    });
  }, [catalog, config?.builtin, selection]);
  const existing = catalog?.defined_actions?.find(
    (entry) => entry.word === word && entry.id !== recordId
  );
  const problem = failed
    ? pick('Unable to load catalog', '无法加载权限目录')
    : !catalog
      ? pick('Loading catalog', '正在加载权限目录')
      : !actionWordPattern.test(word) || word.length > 128
        ? pick('Enter a valid scoped permission identifier', '请输入有效的作用域权限标识')
        : existing
          ? pick('Permission identifier already exists', '权限标识已存在')
          : word.split(':')[0] !== scope
            ? pick('Identifier and scope must match', '标识必须与作用域一致')
            : !config
              ? pick('Choose resources and operations', '请选择资源和操作')
              : '';
  useEffect(() => onValidity(problem), [problem, onValidity]);
  const groupKeys = (translations ? groupWords(translations) : []).filter((key) =>
    key.startsWith(`${scope}:`)
  );
  return (
    <div className='space-y-5' data-testid='action-editor'>
      <GroupDialog
        open={groupDialog}
        scope={scope}
        onClose={() => setGroupDialog(false)}
        onCreated={(group) => onChange({ group })}
      />
      {failed && (
        <div role='alert' className='flex items-center gap-3 rounded-lg border border-destructive/40 p-3'>
          <span>{problem}</span>
          <Button type='button' variant='outline' onClick={() => setRetry((value) => value + 1)}>
            {pick('Retry', '重试')}
          </Button>
        </div>
      )}
      <div className='space-y-2'>
        <Label htmlFor='action-business-group'>{pick('Business group', '业务分组')}</Label>
        <div className='flex items-center gap-2'>
          <StyledSelect
            id='action-business-group'
            ariaLabel={pick('Business group', '业务分组')}
            value={String(values.group ?? '')}
            className='min-w-0 flex-1'
            onChange={(group) => onChange({ group })}
            disabled={!catalog || failed}
            options={[
              { value: '', label: pick('Select group', '选择分组') },
              ...groupKeys.map((key) => ({
                value: key,
                label: label('groups', key) === key ? key : label('groups', key) + ' (' + key + ')'
              }))
            ]}
          />
          {canCreateGroup && (
            <Button
              type='button'
              variant='outline'
              aria-label={pick('Create business group', '新增业务分组')}
              disabled={!catalog || failed}
              onClick={() => setGroupDialog(true)}
            >
              <Icons.add />
              {pick('Create', '新建')}
            </Button>
          )}
        </div>
        {issue && !values.group && (
          <p role='alert' className='mt-1 text-xs text-destructive'>
            {pick('Select a business group', '请选择业务分组')}
          </p>
        )}
      </div>
      <div className='space-y-2'>
        <Label htmlFor='action-identifier'>{pick('Identifier', '标识')}</Label>
        <Input
          disabled={!catalog || failed}
          id='action-identifier'
          data-testid='action-word-input'
          value={word}
          aria-invalid={!!problem && !!word}
          onChange={(event) => {
            setAutomatic(false);
            onChange({ word: event.target.value });
          }}
        />
        {(word || issue) && (problem || issue) && values.group ? (
          <p role='alert' className='text-xs text-destructive'>
            {problem || issue}
          </p>
        ) : null}
        {existing && editExisting && (
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => editExisting(existing.id)}
          >
            {pick('Edit existing', '编辑现有权限')}
          </Button>
        )}
      </div>
      <div className='grid gap-4 sm:grid-cols-2'>
        {(
          translations?.locales ?? [
            { tag: 'zh-CN', name: '中文' },
            { tag: 'en-US', name: 'English' }
          ]
        ).map((language) => (
          <div key={language.tag} className='space-y-2'>
            <Label htmlFor={`action-name-${language.tag}`}>{language.name}</Label>
            <Input
              id={`action-name-${language.tag}`}
              value={names[language.tag] ?? ''}
              placeholder={word}
              onChange={(event) =>
                onChange({ names: { ...names, [language.tag]: event.target.value } })
              }
            />
          </div>
        ))}
      </div>
      {!catalog && !failed ? (
        <div className='space-y-3 rounded-lg border p-4' aria-busy='true' aria-hidden='true'>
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
        catalog &&
        editorCatalog && (
          <ResourceEditor
            key={scope}
            catalog={editorCatalog}
            scope={scope}
            onScopeChange={(value) => {
              if (value === scope) return;
              setScope(value);
              onChange({
                scope: value,
                group: '',
                ...(automatic ? { word: '' } : {}),
                config: { bindings: [], ui: [], endpoints: [] }
              });
            }}
            selection={selection}
            defaultMode={config?.builtin === 'default'}
            onChange={(bindings) => {
              const first = bindings[0];
              const generated =
                config?.builtin === 'default'
                  ? resolveResourceSelectionConfig(
                      catalog.resource_catalog,
                      scope,
                      bindings.map((binding) => binding.resource_key),
                      bindings.flatMap((binding) => binding.feature_keys ?? [])
                    )
                  : resolveResourceBindings(catalog.resource_catalog, scope, bindings);
              onChange({
                config: generated,
                ...(automatic && first
                  ? {
                      word: `${scope}:${first.operation === '*' ? 'all' : first.operation}:${first.resource_key.split(':').slice(1).join(':')}`
                    }
                  : {})
              });
            }}
          />
        )
      )}
    </div>
  );
}
