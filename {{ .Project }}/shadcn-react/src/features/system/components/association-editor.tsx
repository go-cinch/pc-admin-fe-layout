'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AButton, AdminDrawer, useAdminIdentity, useAdminText, mutedClass } from './admin-ui';
import { associationOptions } from '@/features/admin/service';
import { type AdminRecord, recordName } from '@/features/admin/model';
import { hasManagementPage } from '../management-access';
import { messagePermissions } from '@/features/messages/permissions';
import { msgApi } from '@/features/messages/api/service';
import AssociationMemberSearch, { MemberMatch } from './association-member-search';
export default function AssociationEditor({
  resource,
  kind,
  value,
  onChange,
  seed = [],
  browseAllowed,
  disabled = false,
  excludeGroup,
  inline = false
}: {
  resource: 'action' | 'user';
  kind?: 'recipient';
  value: Array<string | number>;
  onChange: (value: Array<string | number>) => void;
  seed?: AdminRecord[];
  excludeGroup?: number;
  browseAllowed?: boolean;
  disabled?: boolean;
  inline?: boolean;
}) {
  const text = useAdminText();
  const user = useAdminIdentity();
  const canBrowse =
    !disabled &&
    (browseAllowed ??
      (kind === 'recipient' ? messagePermissions(user).send : hasManagementPage(user, resource)));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [options, setOptions] = useState<AdminRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [chosen, setChosen] = useState<Array<string | number>>([]);
  const [removed, setRemoved] = useState<Array<string | number>>([]);
  const [cached, setCached] = useState<Map<string, AdminRecord>>(() => new Map());
  const addTrigger = useRef<HTMLButtonElement>(null);
  const cache = useMemo(
    () =>
      new Map([
        ...cached,
        ...seed.map(
          (record) => [String(resource === 'action' ? record.code : record.id), record] as const
        )
      ]),
    [cached, seed, resource]
  );
  const key = (record: AdminRecord) => (resource === 'action' ? String(record.code) : record.id);
  const loadOptions = useCallback(async () => {
    if (kind === 'recipient') {
      const users = await msgApi.users(query.trim());
      return {
        items: users.slice((page - 1) * 20, page * 20).map((user): AdminRecord => ({ ...user })),
        p: page,
        s: 20,
        t: users.length
      };
    }
    const result = await associationOptions(resource, {
      p: page,
      s: 20,
      q: query.trim(),
      ...(excludeGroup ? { exclude_user_group_id: excludeGroup } : {})
    });
    if (resource === 'user') {
      return {
        ...result,
        items: result.items.filter((item) => item.manageable !== false)
      };
    }
    return result;
  }, [kind, query, page, resource, excludeGroup]);
  useEffect(() => {
    let active = true;
    if (!open || !canBrowse) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setLoading(true);
    setError(false);
    const timer = setTimeout(
      () =>
        loadOptions()
          .then((result) => {
            if (active) {
              setCached(
                (current) =>
                  new Map([
                    ...current,
                    ...result.items.map(
                      (record) =>
                        [String(resource === 'action' ? record.code : record.id), record] as const
                    )
                  ])
              );
              setOptions((current) =>
                page === 1
                  ? result.items
                  : [...new Map([...current, ...result.items].map((row) => [row.id, row])).values()]
              );
              setTotal(result.t);
            }
          })
          .catch(() => {
            if (active) setError(true);
          })
          .finally(() => {
            if (active) setLoading(false);
          }),
      200
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, loadOptions, retry, canBrowse, page, resource]);
  const entity = text(
    kind === 'recipient'
      ? 'system-editor.associations.recipient'
      : resource === 'action'
        ? 'system-editor.associations.action'
        : 'system-editor.associations.user'
  );
  function label(id: string | number) {
    const record = cache.get(String(id));
    return record
      ? kind === 'recipient'
        ? recordName(record)
        : `${recordName(record)} · ${String(record.word ?? record.code ?? '')}`
      : String(id);
  }
  function openPicker() {
    if (!canBrowse) return;
    setChosen([]);
    setQuery('');
    setPage(1);
    setOpen(true);
  }
  function closePicker() {
    setOpen(false);
    if (inline) requestAnimationFrame(() => addTrigger.current?.focus());
  }
  function updateQuery(value: string) {
    if (value === query) return;
    setQuery(value);
    setPage(1);
    setOptions([]);
  }
  function toggleMember(id: string | number) {
    if (!canBrowse || (inline && loading)) return;
    setChosen((old) => (old.includes(id) ? old.filter((item) => item !== id) : [...old, id]));
  }
  function addMembers() {
    if (!canBrowse || !chosen.length || (inline && loading)) return;
    onChange([...new Set([...value, ...chosen])]);
    closePicker();
  }
  const addSelection = (
    <AButton
      active
      disabled={!canBrowse || !chosen.length || (inline && loading)}
      onClick={addMembers}
    >
      {text('system-editor.addSelected', { count: chosen.length })}
    </AButton>
  );
  const unloaded = loading && options.length === 0;
  const candidates = (
    <>
      {error && (
        <div role='alert' className='flex items-center gap-3 rounded-lg border border-destructive/40 p-3'>
          <span>{text('system-cards.loadError')}</span>
          <AButton
            disabled={!canBrowse}
            onClick={() => {
              if (canBrowse) setRetry((value) => value + 1);
            }}
          >
            {text('system-cards.retry')}
          </AButton>
        </div>
      )}
      <div
        aria-busy={loading}
        className={inline ? 'max-h-80 space-y-2 overflow-auto' : 'space-y-2'}
      >
        {unloaded &&
          [0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              className='flex items-center gap-3 rounded-lg border p-3'
              aria-hidden='true'
            >
              <Skeleton className='size-4' />
              <div className='grid gap-1.5'>
                <Skeleton className='h-4 w-28' />
                <Skeleton className='h-3 w-16' />
              </div>
            </div>
          ))}
        {options.map((option) => {
          const id = key(option);
          const added = value.includes(id);
          return inline ? (
            <label
              key={id}
              className='flex items-start gap-3 rounded-lg border p-3 hover:bg-accent'
            >
              <Checkbox
                className='mt-1'
                aria-label={label(id)}
                checked={added || chosen.includes(id)}
                disabled={added || loading || !canBrowse}
                onCheckedChange={() => toggleMember(id)}
              />
              <span className='grid min-w-0 flex-1 gap-1'>
                <strong className='break-words'>
                  <MemberMatch value={recordName(option)} query={query} />
                </strong>
                <span className='break-words font-mono text-xs text-muted-foreground'>
                  <MemberMatch value={String(option.code ?? '')} query={query} />
                </span>
              </span>
              {added && <span className='text-xs'>{text('system-editor.alreadyAdded')}</span>}
            </label>
          ) : (
            <button
              type='button'
              key={id}
              disabled={added || !canBrowse}
              role='checkbox'
              aria-label={kind === 'recipient' ? recordName(option) + ' #' + id : label(id)}
              aria-checked={added || chosen.includes(id)}
              className='w-full rounded-lg border p-4 text-start aria-checked:ring-2 aria-checked:ring-current disabled:opacity-50'
              onClick={() => toggleMember(id)}
            >
              <strong>{recordName(option)}</strong>
              <span className='ms-2 font-mono text-xs'>
                {String(option.word ?? option.code ?? '')}
              </span>
              {added && <span className='ms-2 text-xs'>{text('system-editor.alreadyAdded')}</span>}
              {resource === 'action' && String(option.resource ?? '').includes('*') && (
                <p className='text-amber-600 dark:text-amber-400'>
                  {text('system-editor.highRiskPermission')}
                </p>
              )}
            </button>
          );
        })}
        {!loading && !options.length && (!inline || !error) && (
          <p>{text('system-editor.noMatches')}</p>
        )}
        {options.length < total && (!inline || options.length > 0) && (
          <div className='mt-4'>
            <AButton
              disabled={loading || !canBrowse}
              onClick={() => {
                if (canBrowse) setPage((value) => value + 1);
              }}
            >
              {text('system-editor.loadMore')}
            </AButton>
          </div>
        )}
      </div>
    </>
  );
  return (
    <div
      data-testid={kind === 'recipient' ? 'association-recipient' : 'association-' + resource}
      className='space-y-3'
    >
      <div className='space-y-2 empty:hidden'>
        {value.map((id) => {
          const record = cache.get(String(id));
          const name = record ? recordName(record) : String(id);
          const removeLabel = text('system-editor.removeItem', { name });
          const remove = () => {
            if (!canBrowse) return;
            setRemoved((old) => (inline ? [id] : [...new Set([...old, id])]));
            onChange(value.filter((item) => item !== id));
          };
          return inline ? (
            <article
              key={id}
              className='flex items-center gap-3 rounded-lg border p-3'
              aria-label={name}
            >
              <Avatar className='size-8' aria-hidden='true'>
                <AvatarFallback>{[...name][0]?.toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className='grid min-w-0 flex-1 break-words'>
                <strong>{name}</strong>
                <span className='font-mono text-xs text-muted-foreground'>
                  {String(record?.code ?? `#${id}`)}
                </span>
              </span>
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label={removeLabel}
                title={removeLabel}
                disabled={!canBrowse}
                onClick={remove}
              >
                <Icons.minus />
              </Button>
            </article>
          ) : (
            <div key={id} className='flex items-center justify-between gap-2 rounded-lg border p-3'>
              <span className='min-w-0 break-words'>{label(id)}</span>
              <AButton disabled={!canBrowse} onClick={remove}>
                {removeLabel}
              </AButton>
            </div>
          );
        })}
      </div>
      {removed
        .filter((id) => !value.includes(id))
        .map((id) => (
          <div
            key={id}
            className='flex justify-between gap-2 text-sm'
            role={inline ? 'status' : undefined}
          >
            <span className={mutedClass}>
              {text('system-editor.removedItem', { name: label(id) })}
            </span>
            <AButton
              disabled={!canBrowse}
              onClick={() => {
                if (canBrowse) onChange([...value, id]);
              }}
            >
              {text('system-editor.undo')}
            </AButton>
          </div>
        ))}
      {inline ? (
        open && canBrowse ? (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape dismisses the inline picker from any focused child.
          <section
            aria-label={text('system-editor.chooseExisting', { entity })}
            className='space-y-3 rounded-lg border bg-card p-3'
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.defaultPrevented) {
                if (
                  event.target instanceof HTMLElement &&
                  event.target.getAttribute('aria-expanded') === 'true'
                )
                  return;
                event.preventDefault();
                event.stopPropagation();
                closePicker();
              }
            }}
          >
            <header className='flex items-center justify-between gap-2'>
              <h4 className='font-medium'>{text('system-editor.chooseExisting', { entity })}</h4>
              <Button
                type='button'
                size='icon-sm'
                variant='ghost'
                aria-label={text('system-cards.close')}
                onClick={closePicker}
              >
                <Icons.close />
              </Button>
            </header>
            <AssociationMemberSearch value={query} candidates={options} onChange={updateQuery} />
            {candidates}
            <footer className='flex items-center justify-between gap-2 border-t pt-3'>
              <span aria-live='polite' className={mutedClass}>
                {text('system-editor.selectedCount', { count: chosen.length })}
              </span>
              {addSelection}
            </footer>
          </section>
        ) : (
          <Button
            ref={addTrigger}
            type='button'
            variant='outline'
            className='h-9 w-full border-dashed text-primary'
            disabled={!canBrowse}
            onClick={openPicker}
          >
            <Icons.add />
            {text('system-editor.addItem', { entity })}
          </Button>
        )
      ) : (
        <>
          <AButton disabled={!canBrowse} onClick={openPicker}>
            {text('system-editor.addItem', { entity })}
          </AButton>
          <AdminDrawer
            open={open && canBrowse}
            title={text('system-editor.chooseExisting', { entity })}
            onClose={closePicker}
            footer={addSelection}
          >
            <Input
              className='mb-4'
              aria-label={text(
                kind === 'recipient'
                  ? 'system-editor.searchRecipient'
                  : 'system-editor.searchPermission'
              )}
              placeholder={text(
                kind === 'recipient'
                  ? 'system-editor.searchRecipient'
                  : 'system-editor.searchPermission'
              )}
              value={query}
              disabled={!canBrowse}
              onChange={(event) => updateQuery(event.target.value)}
            />
            {candidates}
          </AdminDrawer>
        </>
      )}
    </div>
  );
}
