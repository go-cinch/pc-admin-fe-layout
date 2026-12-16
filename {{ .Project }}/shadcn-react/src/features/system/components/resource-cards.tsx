'use client';
import { permissionResult } from '@/features/permissions/permission-result';
import { useCatalogLabels } from '@/features/permissions/catalog-context';
import type { ActionConfig } from '@/features/permissions/types';
import { type ReactNode } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { ACheck, useAdminText, useAdminTimezone, panelClass, mutedClass } from './admin-ui';
import {
  type AdminRecord,
  type AdminResource,
  recordName,
  adminJsonType,
  adminJsonStructure,
  countMembers,
  previewMembers,
  permissionRecords,
  adminDate
} from '@/features/admin/model';

const cardIcons = {
  action: Icons.key,
  dictionary: Icons.book2,
  role: Icons.shieldCheck,
  user: Icons.user,
  'user-group': Icons.users,
  whitelist: Icons.shieldCheck
};
const cardGridClass = 'grid gap-4 min-[761px]:grid-cols-2 min-[1201px]:grid-cols-5';

export default function ResourceCards({
  resource,
  records,
  loading,
  selected,
  onSelect,
  onDetail,
  onEdit,
  onDelete,
  canEdit,
  canDelete,
  canSelect,
  renderValue
}: {
  resource: AdminResource;
  records: AdminRecord[];
  loading: boolean;
  selected: number[];
  onSelect: (id: number) => void;
  onDetail?: (record: AdminRecord) => void;
  onEdit?: (record: AdminRecord) => void;
  onDelete?: (id: number) => void;
  canEdit?: (record: AdminRecord) => boolean;
  canDelete?: (record: AdminRecord) => boolean;
  canSelect?: (record: AdminRecord) => boolean;
  renderValue: (key: string, value: unknown, record: AdminRecord) => ReactNode;
}) {
  const text = useAdminText();
  const timezone = useAdminTimezone();
  const { label } = useCatalogLabels();
  const CardIcon = cardIcons[resource];
  const cardSize = resource === 'dictionary' ? 'h-[430px]' : 'h-[340px]';
  if (loading && !records.length)
    return (
      <div aria-busy='true'>
        <div className='mb-3 flex flex-wrap items-center gap-3' aria-hidden='true'>
          <Skeleton className='size-4 rounded-[4px]' />
        </div>
        <div className={cardGridClass}>
          {Array.from({ length: 10 }, (_, index) => index).map((id) => (
            <div key={id} className={cn(panelClass, cardSize, 'flex flex-col overflow-hidden')}>
              <div className='flex items-start gap-3'>
                <Skeleton className='size-10 shrink-0 rounded-lg' />
                <div className='flex-1 space-y-2'>
                  <Skeleton className='h-5 w-3/4' />
                  <Skeleton className='h-3 w-1/2' />
                </div>
              </div>
              <Skeleton className='mt-4 flex-1' />
              <Skeleton className='mt-4 h-12' />
            </div>
          ))}
        </div>
      </div>
    );
  const selectable = records.filter((record) => !canSelect || canSelect(record));
  const allSelected =
    selectable.length > 0 && selectable.every((record) => selected.includes(record.id));
  return (
    <div aria-busy={loading} data-testid='management-cards'>
      <div className='mb-3 flex flex-wrap items-center gap-3'>
        <label className='inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none'>
          <Checkbox
            aria-label={text('system-insights.selectAllPage')}
            checked={allSelected}
            indeterminate={!allSelected && selected.length > 0}
            disabled={loading || !selectable.length}
            onCheckedChange={(checked) => {
              for (const record of selectable)
                if (selected.includes(record.id) !== checked) onSelect(record.id);
            }}
          />
          <span>{text('system-insights.selectAllPage')}</span>
        </label>
        {selected.length > 0 && (
          <span className={mutedClass}>
            {text('system-insights.selected', { count: selected.length })}
          </span>
        )}
      </div>
      <div>
        {!records.length && (
          <div className='py-20 text-center text-sm text-muted-foreground'>
            {text('system-insights.empty')}
          </div>
        )}
        <div className={cardGridClass}>
          {records.map((record) => (
            <article
              key={record.id}
              aria-label={recordName(record)}
              data-testid={'management-card-' + record.id}
              className={cn(
                'flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card',
                cardSize,
                selected.includes(record.id) && 'ring-1 ring-ring'
              )}
            >
              <div className='min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-5'>
                <div className='mb-4 flex items-start gap-3'>
                  <span
                    className='grid size-10 shrink-0 place-items-center rounded-lg bg-muted'
                    aria-hidden='true'
                  >
                    <CardIcon className='size-5' />
                  </span>
                  <div className='min-w-0 flex-1'>
                    <h3 className='min-w-0'>
                      <button
                        type='button'
                        title={recordName(record)}
                        className='block max-w-full truncate text-start font-semibold enabled:hover:underline'
                        disabled={!onDetail}
                        onClick={() => onDetail?.(record)}
                      >
                        {recordName(record)}
                      </button>
                    </h3>
                    <p
                      title={String(record.word ?? record.code ?? record.key ?? `#${record.id}`)}
                      className='mt-1 truncate text-xs text-muted-foreground'
                    >
                      {String(record.word ?? record.code ?? record.key ?? `#${record.id}`)}
                    </p>
                  </div>
                  <ACheck
                    label={text('system-cards.select', { name: recordName(record) })}
                    checked={selected.includes(record.id)}
                    disabled={!!canSelect && !canSelect(record)}
                    onChange={() => {
                      if (!canSelect || canSelect(record)) onSelect(record.id);
                    }}
                  />
                </div>
                <div className='space-y-2 text-sm wrap-anywhere'>
                  {resource === 'dictionary' && (
                    <>
                      {renderValue('enabled', record.enabled, record)}
                      <p className='min-h-10 text-xs text-muted-foreground'>
                        {String(record.description || text('system-cards.noDescription'))}
                      </p>
                      <div className='flex items-center gap-2 text-xs opacity-70'>
                        <span className='rounded border px-2 py-1'>
                          {text(`system-cards.types.${adminJsonType(record.value)}`)}
                        </span>
                        <span>
                          {text(`system-cards.${adminJsonStructure(record.value).key}`, {
                            count: adminJsonStructure(record.value).count
                          })}
                        </span>
                      </div>
                      <div className='relative overflow-hidden rounded border'>
                        <div
                          data-testid='json-scroll'
                          role='textbox'
                          aria-readonly='true'
                          aria-multiline='true'
                          aria-label={text('system.fields.dictionaryValue')}
                          tabIndex={0}
                          className='h-[132px] overflow-auto px-3 py-2.5 pb-5 text-xs leading-[18px] wrap-anywhere whitespace-pre-wrap'
                        >
                          <pre className='whitespace-pre-wrap break-words'>
                            {JSON.stringify(record.value, null, 2)}
                          </pre>
                        </div>
                        <div
                          aria-hidden='true'
                          className='pointer-events-none absolute right-0 bottom-0 left-0 h-5 bg-linear-to-t from-card to-transparent'
                        />
                      </div>
                    </>
                  )}
                  {resource === 'whitelist' && (
                    <>
                      {renderValue('category', record.category, record)}
                      {renderValue('resource', record.resource, record)}
                    </>
                  )}
                  {resource === 'action' &&
                    (() => {
                      const result = permissionResult(record.config as ActionConfig | undefined);
                      return (
                        <>
                          <p>
                            {result.all
                              ? text('permission-display.allResources')
                              : result.resources.map((key) => label('resources', key)).join(', ') ||
                                '—'}
                          </p>
                          <div className='flex flex-wrap gap-1'>
                            {result.operations.map((operation) => {
                              const opLabel = label('operations', operation);
                              return (
                                <span
                                  className='max-w-full truncate rounded border px-2 py-1 text-xs'
                                  title={opLabel}
                                  key={operation}
                                >
                                  {opLabel}
                                </span>
                              );
                            })}
                          </div>
                          <div className='flex flex-wrap gap-1'>
                            {result.features.map((feature) => {
                              const featureLabel = label('features', feature);
                              return (
                                <span
                                  className='max-w-full truncate rounded border px-2 py-1 text-xs'
                                  title={featureLabel}
                                  key={feature}
                                >
                                  {featureLabel}
                                </span>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  {(resource === 'role' || resource === 'user' || resource === 'user-group') && (
                    <>
                      <div className='flex flex-wrap gap-4'>
                        {resource === 'user-group' && (
                          <div className='flex items-baseline gap-1.5'>
                            <strong className='text-2xl tabular-nums'>
                              {countMembers(record)}
                            </strong>
                            <span className='text-xs text-muted-foreground'>
                              {text('system.fields.members')}
                            </span>
                          </div>
                        )}
                        <div className='flex items-baseline gap-1.5'>
                          <strong className='text-2xl tabular-nums'>
                            {permissionRecords(record).length}
                          </strong>
                          <span className='text-xs text-muted-foreground'>
                            {text('system-cards.associatedPermissions')}
                          </span>
                        </div>
                      </div>
                      {resource === 'user-group' && (
                        <div className='flex flex-wrap items-center gap-1'>
                          {previewMembers(record)
                            .slice(0, 5)
                            .map((member) => (
                              <Avatar
                                className='size-7'
                                key={member.id}
                                aria-label={recordName(member)}
                                title={recordName(member)}
                              >
                                <AvatarFallback>
                                  {Array.from(recordName(member))[0]?.toUpperCase() || '?'}
                                </AvatarFallback>
                              </Avatar>
                            ))}
                          {countMembers(record) === 0 && (
                            <span className='text-xs text-muted-foreground'>
                              {text('system-cards.noMembers')}
                            </span>
                          )}
                        </div>
                      )}
                      <div className='flex flex-wrap gap-1'>
                        {permissionRecords(record)
                          .slice(0, 3)
                          .map((action) => {
                            const actionLabel = String(action.name || action.code);
                            return (
                              <span
                                key={String(action.code)}
                                title={actionLabel}
                                className='max-w-full truncate rounded border border-primary/25 bg-primary/8 px-2 py-1 text-xs text-primary'
                              >
                                {actionLabel}
                              </span>
                            );
                          })}
                        {permissionRecords(record).length === 0 && (
                          <span className='text-xs text-muted-foreground'>
                            {text('system-cards.noPermissions')}
                          </span>
                        )}
                      </div>
                      <div className='flex flex-wrap gap-1'>
                        {[
                          ...new Set(
                            permissionRecords(record).map((action) => String(action.group))
                          )
                        ]
                          .slice(0, 4)
                          .map((group) => {
                            const groupLabel = group
                              ? label('groups', group)
                              : text('system-insights.ungrouped');
                            return (
                              <span
                                className='max-w-full truncate rounded border px-2 py-1 text-xs'
                                title={groupLabel}
                                key={group}
                              >
                                {groupLabel}
                              </span>
                            );
                          })}
                      </div>
                    </>
                  )}
                  {resource === 'user' && (
                    <>
                      {renderValue('status', record.status, record)}
                      <p>
                        {text('system-cards.loginCount')}: {Number(record.login_count ?? 0)}
                      </p>
                    </>
                  )}
                </div>
              </div>
              <footer className='shrink-0 border-t px-4 pt-3 pb-2.5'>
                <dl className='space-y-1 text-[11px] text-muted-foreground'>
                  <div className='flex flex-wrap justify-between gap-x-2'>
                    <dt className='whitespace-nowrap'>{text('system.fields.createdAt')}</dt>
                    <dd className='ms-auto whitespace-nowrap tabular-nums'>
                      {adminDate(record.created_at, timezone)}
                    </dd>
                  </div>
                  <div className='flex flex-wrap justify-between gap-x-2'>
                    <dt className='whitespace-nowrap'>{text('system.fields.updatedAt')}</dt>
                    <dd className='ms-auto whitespace-nowrap tabular-nums'>
                      {adminDate(record.updated_at, timezone)}
                    </dd>
                  </div>
                </dl>
                <div className='mt-2 flex flex-wrap justify-end gap-2'>
                  {onDetail && (
                    <Button size='xs' variant='link' onClick={() => onDetail(record)}>
                      {text('system-cards.details')}
                    </Button>
                  )}
                  {onEdit && (!canEdit || canEdit(record)) && (
                    <Button size='xs' variant='ghost' onClick={() => onEdit(record)}>
                      {text('system.common.edit')}
                    </Button>
                  )}
                  {onDelete && (!canDelete || canDelete(record)) && (
                    <Button
                      size='xs'
                      variant='ghost'
                      className='text-destructive'
                      onClick={() => onDelete(record.id)}
                    >
                      {text('system.common.delete')}
                    </Button>
                  )}
                </div>
              </footer>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
