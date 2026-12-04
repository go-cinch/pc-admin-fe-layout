/* oxlint-disable react/set-state-in-effect -- Reset form state when opening the modal. */
'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useLocale } from '@/features/i18n/locale-context';
import { useAuth } from '@/features/auth/auth-context';
import { request } from '@/features/auth/api';
import { groupNames, groupWords } from './action-group-model';
import { refreshCatalog, useCatalogLabels } from './catalog-context';

async function writeGroups(path: string, payload: Record<string, unknown>) {
  try {
    await request(path, { method: 'PATCH', body: JSON.stringify(payload) });
  } catch (error) {
    const conflict = error as { status?: number; data?: { error_code?: string } };
    if (conflict.status === 409 && conflict.data?.error_code === 'ACTION_GROUP_CONFLICT')
      await refreshCatalog();
    throw error;
  }
  await refreshCatalog();
}
export function GroupDialog({
  open,
  scope,
  onClose,
  onCreated,
  original
}: {
  open: boolean;
  scope: string;
  original?: string;
  onClose: () => void;
  onCreated: (word: string) => void;
}) {
  const { pick } = useLocale();
  const { catalog } = useCatalogLabels();
  const [previous, setPrevious] = useState<Record<string, string>>({});
  const [word, setWord] = useState(`${scope}:system:`),
    [names, setNames] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      const initial = original && catalog ? groupNames(catalog, original) : {};
      setWord(original ?? `${scope}:system:`);
      setPrevious(initial);
      setNames(initial);
      setError('');
    }
  }, [open, scope, original]);
  async function save() {
    if (busy) return;
    if (
      !word.startsWith(`${scope}:`) ||
      !/^[a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*){2,}$/.test(word) ||
      !names[catalog?.default_locale ?? 'en-US']?.trim()
    ) {
      setError(
        pick(
          'Enter a valid identifier and a default language name.',
          '请输入有效标识及默认语言名称。'
        )
      );
      return;
    }
    setBusy(true);
    try {
      await writeGroups(
        '/action/group',
        original
          ? { operation: 'update', original_word: original, word, names, expected_names: previous }
          : { operation: 'create', word, names }
      );
      onCreated(word);
      onClose();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : pick('Unable to save group', '无法保存分组')
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {original
              ? pick('Edit business group', '编辑业务分组')
              : pick('Create business group', '新增业务分组')}
          </DialogTitle>
        </DialogHeader>
        <label className='space-y-2'>
          <span>{pick('Group identifier', '分组标识')}</span>
          <Input
            value={word}
            aria-invalid={!!error}
            onChange={(event) => setWord(event.target.value)}
          />
        </label>
        {(catalog?.locales ?? []).map((language) => (
          <label key={language.tag} className='space-y-2'>
            <span>
              {language.name}（{language.tag}）
            </span>
            <Input
              value={names[language.tag] ?? ''}
              onChange={(event) =>
                setNames((old) => ({ ...old, [language.tag]: event.target.value }))
              }
            />
          </label>
        ))}
        {error && (
          <p role='alert' className='text-destructive'>
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type='button' variant='outline' onClick={onClose} disabled={busy}>
            {pick('Cancel', '取消')}
          </Button>
          <Button type='button' onClick={() => void save()} disabled={busy}>
            {original ? pick('Save changes', '保存修改') : pick('Create', '新建')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export function PermissionGroupNav({
  selected,
  onSelect,
  selectable = true,
  revision
}: {
  selected: string[];
  selectable?: boolean;
  onSelect: (words: string[]) => void;
  revision: number;
}) {
  const { pick } = useLocale();
  const { user } = useAuth();
  const { catalog, label } = useCatalogLabels();
  const [counts, setCounts] = useState<{ name: string; count: number }[]>([]),
    [failed, setFailed] = useState(false),
    [dialog, setDialog] = useState(false),
    [error, setError] = useState('');
  const [editGroup, setEditGroup] = useState<string>();
  const [deleteGroup, setDeleteGroup] = useState<{ word: string; names: Record<string, string> }>();
  const [reordering, setReordering] = useState(false);
  const can = (key: string) =>
    !!user?.permission.entries.some(
      (entry) =>
        entry.menu_path === '/system/action' &&
        entry.btns.includes('admin:btn:system:action:' + key)
    );
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void request<{ groups: { name: string; count: number }[] }>('/action/summary?f=groups')
        .then((value) => {
          if (active) {
            setCounts(value.groups);
            setFailed(false);
          }
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [revision, catalog]);
  const words = [
    ...new Set([
      ...(catalog?.group_order ?? []),
      ...(catalog ? groupWords(catalog) : []),
      ...counts.map((group) => group.name)
    ])
  ];
  const canReorder = can('reorder-groups') && selectable && !reordering;
  async function reorder(order: string[]) {
    if (!canReorder || order.every((word, index) => word === words[index])) return;
    setReordering(true);
    try {
      await writeGroups('/action/group/order', {
        order,
        expected_order: catalog?.group_order ?? []
      });
      setError('');
    } catch (error) {
      setError(
        error instanceof Error ? error.message : pick('Unable to save order', '无法保存顺序')
      );
    } finally {
      setReordering(false);
    }
  }
  return (
    <nav
      className='space-y-2 rounded-lg border bg-card p-3'
      data-testid='management-permission-groups'
      aria-label={pick('Business groups', '业务分组')}
      aria-busy={reordering}
    >
      <div className='flex items-center justify-between gap-1'>
        <h2 className='text-xs font-medium text-muted-foreground'>
          {pick('Business groups', '业务分组')}
        </h2>
        {can('create-group') && (
          <Button
            type='button'
            size='xs'
            variant='ghost'
            aria-label={pick('Create business group', '新增业务分组')}
            disabled={reordering}
            onClick={() => {
              setEditGroup(undefined);
              setDialog(true);
            }}
          >
            <Icons.add />
            {pick('Create', '新建')}
          </Button>
        )}
      </div>
      <Button
        type='button'
        variant={!selected.length ? 'secondary' : 'ghost'}
        aria-pressed={!selected.length}
        className='h-auto min-h-11 w-full justify-between gap-2 whitespace-normal'
        disabled={!selectable}
        onClick={() => {
          if (selectable) onSelect([]);
        }}
      >
        {pick('All groups', '全部分组')}
        <Badge variant='secondary'>
          {failed ? '—' : counts.reduce((total, item) => total + item.count, 0)}
        </Badge>
      </Button>
      <div className='max-h-[clamp(360px,52vh,620px)] overflow-auto'>
        {words.map((word, index) => (
          <div
            key={word}
            data-testid='permission-group-row'
            className={cn(
              'flex min-h-11 items-center rounded-lg',
              selected.includes(word) && 'bg-secondary'
            )}
            draggable={canReorder}
            onDragStart={(event) => event.dataTransfer.setData('text/plain', word)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!canReorder) return;
              const from = event.dataTransfer.getData('text/plain');
              if (from === word || !words.includes(from)) return;
              const order = words.filter((key) => key !== from);
              const row = event.currentTarget.getBoundingClientRect();
              const insertAfter = event.clientY >= row.top + row.height / 2;
              order.splice(order.indexOf(word) + Number(insertAfter), 0, from);
              void reorder(order);
            }}
          >
            <Button
              type='button'
              aria-label={pick(
                'Filter permission group: ' + label('groups', word),
                '筛选权限分组：' + label('groups', word)
              )}
              aria-pressed={selected.includes(word)}
              aria-keyshortcuts={canReorder ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
              variant='ghost'
              className='h-auto min-h-11 min-w-0 flex-1 justify-start gap-1 px-2 text-left text-xs whitespace-normal'
              disabled={!selectable}
              onKeyDown={(event) => {
                if (!canReorder || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key))
                  return;
                event.preventDefault();
                const neighborIndex = index + (event.key === 'ArrowUp' ? -1 : 1);
                const neighbor = words[neighborIndex];
                if (neighbor === undefined) return;
                const order = [...words];
                order[index] = neighbor;
                order[neighborIndex] = word;
                void reorder(order);
              }}
              onClick={() => {
                if (selectable)
                  onSelect(
                    selected.includes(word)
                      ? selected.filter((key) => key !== word)
                      : [...selected, word]
                  );
              }}
            >
              {can('reorder-groups') && (
                <Icons.gripVertical className='size-3 shrink-0 text-muted-foreground' />
              )}
              <span className='min-w-0 flex-1 wrap-anywhere'>{label('groups', word)}</span>
              <Badge variant='outline'>
                <b>{failed ? '—' : (counts.find((group) => group.name === word)?.count ?? 0)}</b>
              </Badge>
            </Button>
            {can('edit-group') && (
              <Button
                type='button'
                size='icon-xs'
                variant='ghost'
                disabled={reordering}
                aria-label={pick(
                  'Edit group ' + label('groups', word),
                  '编辑分组' + label('groups', word)
                )}
                onClick={() => {
                  setEditGroup(word);
                  setDialog(true);
                }}
              >
                <Icons.pencil />
              </Button>
            )}
            {can('delete-group') &&
              !failed &&
              (counts.find((group) => group.name === word)?.count ?? 0) === 0 && (
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-xs'
                  disabled={reordering}
                  aria-label={pick(
                    `Delete group ${label('groups', word)}`,
                    `删除${label('groups', word)}分组`
                  )}
                  onClick={() => {
                    if (catalog) setDeleteGroup({ word, names: groupNames(catalog, word) });
                  }}
                >
                  <Icons.trash />
                </Button>
              )}
          </div>
        ))}
      </div>
      {error && (
        <p role='alert' className='text-destructive'>
          {error}
        </p>
      )}
      <Dialog
        open={!!deleteGroup}
        onOpenChange={(open) => {
          if (!open) setDeleteGroup(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>{pick('Delete group', '删除分组')}</DialogTitle>
          <p>
            {pick(
              'Delete the group “' + deleteGroup?.word + '”?',
              '确认删除分组“' + deleteGroup?.word + '”？'
            )}
          </p>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDeleteGroup(undefined)}>
              {pick('Cancel', '取消')}
            </Button>
            <Button
              variant='destructive'
              onClick={async () => {
                if (!deleteGroup) return;
                try {
                  await writeGroups('/action/group', {
                    operation: 'delete',
                    word: deleteGroup.word,
                    expected_names: deleteGroup.names
                  });
                  if (selected.includes(deleteGroup.word))
                    onSelect(selected.filter((key) => key !== deleteGroup.word));
                  setDeleteGroup(undefined);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            >
              {pick('Delete', '删除')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <GroupDialog
        open={dialog}
        original={editGroup}
        scope={(editGroup ?? selected[0])?.split(':')[0] || 'admin'}
        onClose={() => setDialog(false)}
        onCreated={(word) => {
          if (editGroup && selected.includes(editGroup))
            onSelect(selected.map((key) => (key === editGroup ? word : key)));
        }}
      />
    </nav>
  );
}
