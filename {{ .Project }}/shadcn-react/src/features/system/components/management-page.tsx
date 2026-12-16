'use client';
import {
  authorizedGroupMemberDelta,
  groupMemberAccess,
  hasManagementControl,
  hasManagementPage
} from '../management-access';
import { usePublicOptions } from '@/features/auth/public-options';
import type { UserInfo } from '@/features/auth/api';
import { systemListFields } from '../list-fields';
import PermissionResultCell from '@/features/permissions/result-cell';
import { PermissionGroupNav } from '@/features/permissions/group-controls';
import ActionEditor from '@/features/permissions/action-editor';
import PermissionAssignment from '@/features/permissions/assignment';
import { sanitizeActionConfig } from '@/features/permissions/service';
import type { ActionResourceBinding, ActionConfig } from '@/features/permissions/types';
import {
  authorizedEditorPayload,
  canManageDefinition,
  isAssignmentField,
  isExistingCredentialField
} from '@/features/permissions/assignment-policy';
import { cn } from '@/lib/utils';
import { useDefaultPageSize } from '@/features/admin/page-size';
import { StyledSelect, RelationPicker } from './record-selects';
import ResultToolbar, { ResultFullscreen, ResultRefresh, TableRowsIcon } from './result-toolbar';
import ResultPagination from './result-pagination';
import ActiveFilters from './active-filters';
import ManagementOverview from './management-overview';
import ResourceCards from './resource-cards';
import RecordDetail from './record-detail';
import RecordOperationConfirmation from './record-operation-confirmation';
import AssociationEditor from './association-editor';
import GroupMemberEditor from './group-member-editor';
import { AdminDrawer, useAdminText } from './admin-ui';
import { getAdminRecord } from '@/features/admin/service';
import {
  adminDate,
  changedFields,
  parseAdminDateTime,
  recordName,
  selectedGroupNames,
  type AdminQuery,
  type AdminRecord
} from '@/features/admin/model';

import PageContainer from '@/components/layout/page-container';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/auth-context';
import { useLocale, type Locale } from '@/features/i18n/locale-context';
import { Icons } from '@/components/icons';
import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  lockAccount,
  unlockAccount,
  resetAccountPassword,
  resetAuthenticator,
  createRecord,
  deleteRecords,
  listRecords,
  updateRecord
} from '../api';
import { normalizeFilterDraft, resourceConfigs } from '../config';
import type { FieldConfig, ResourceKind, SystemRecord } from '../types';
import { isValidPassword, isValidUsername } from '@/features/auth/validation';

type Density = 'compact' | 'default' | 'loose';
const dictionaryKeyPattern = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const defaultUserColumns = [
  'username',
  'email',
  'role',
  'status',
  'login_count',
  'last_logged_in_at',
  'metadata'
];
type ListSnapshot = { projection: string; size: number; records: SystemRecord[]; total: number };
const recentLists = new WeakMap<UserInfo, Map<ResourceKind, ListSnapshot>>();

function initialValues(resource: ResourceKind, record?: SystemRecord) {
  const result: Record<string, unknown> = {};
  for (const field of resourceConfigs[resource].fields) {
    let value = record?.[field.key] ?? field.defaultValue ?? '';
    if (field.key === 'user_ids' && record && Array.isArray(record.users)) {
      value = record.users.map((user) => (user as { id: number }).id);
    }
    if (field.type === 'json') value = JSON.stringify(value, null, 2);
    if (field.type === 'action-select' && !Array.isArray(value)) value = [];
    if (field.type === 'user-select' && !Array.isArray(value)) value = [];
    result[field.key] = value;
  }
  if (resource === 'user' && record) result.password = '';
  if (resource === 'action') {
    result.config = record?.config;
    result.names = record?.names ?? {};
    result.scope = record?.scope ?? 'admin';
  }
  return result;
}

function formPayload(fields: FieldConfig[], values: Record<string, unknown>, editing: boolean) {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = values[field.key];
    if (editing && field.key === 'password' && !raw) continue;
    if (field.type === 'json') {
      payload[field.key] = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    } else if (field.type === 'csv') {
      payload[field.key] = String(raw || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    } else if (field.type === 'number-csv') {
      payload[field.key] = String(raw || '')
        .split(',')
        .map(Number)
        .filter((item) => Number.isInteger(item) && item > 0);
    } else if (field.type === 'role-select') {
      payload[field.key] =
        raw === '' || raw === undefined ? (editing ? 0 : undefined) : Number(raw);
    } else if (field.type === 'number' || field.type === 'status' || field.type === 'category') {
      payload[field.key] = raw === '' || raw === undefined ? 0 : Number(raw);
    } else if (field.type === 'boolean') {
      payload[field.key] = raw === true || raw === 'true';
    } else if (field.type === 'action-select') {
      payload[field.key] = Array.isArray(raw) ? raw.map(String) : [];
    } else if (field.type === 'user-select') {
      payload[field.key] = Array.isArray(raw) ? raw.map(Number) : [];
    } else {
      payload[field.key] = typeof raw === 'string' ? raw.trim() : raw;
    }
  }
  return payload;
}

function changedPayload(current: Record<string, unknown>, initial: Record<string, unknown>) {
  return changedFields(current, initial);
}

function localize(value: string, locale: Locale) {
  const separator = value.indexOf(' / ');
  if (separator < 0) return value;
  return locale === 'zh-CN' ? value.slice(separator + 3) : value.slice(0, separator);
}

function semanticBadgeClass(color: 'blue' | 'green' | 'orange' | 'red' | 'yellow' | 'default') {
  return {
    blue: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    orange: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    red: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    yellow: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    default: 'border-border bg-muted text-muted-foreground'
  }[color];
}

function formatDateTimeInput(value: number, zone?: string) {
  return adminDate(value, zone).slice(0, 16).replace(' ', 'T');
}

function resourceRuleColor(rule: string, category?: unknown) {
  if (typeof category === 'number') return category === 0 ? 'blue' : 'green';
  const method = rule.split('|', 1)[0]?.trim().toUpperCase();
  return (
    ({ DELETE: 'red', GET: 'green', PATCH: 'orange', POST: 'blue' } as const)[
      method as 'DELETE' | 'GET' | 'PATCH' | 'POST'
    ] ?? 'default'
  );
}

function displayValue(
  key: string,
  value: unknown,
  record: SystemRecord,
  locale: Locale,
  _timezone: string
) {
  if (key === 'last_logged_in_at' && !value)
    return <span className='whitespace-nowrap'>{localize('Never signed in / 从未登录', locale)}</span>;
  if (key.endsWith('_at') && typeof value === 'number')
    return <span className='whitespace-nowrap tabular-nums'>{adminDate(value, _timezone)}</span>;
  if (key === 'status') {
    const label = localize(
      value === 1 ? 'Active / 正常' : value === 2 ? 'Locked / 已锁定' : 'Pending / 待审核',
      locale
    );
    const lockExpiredAt = Number(
      (record.metadata as Record<string, unknown> | undefined)?.lock_expired_at
    );
    const color = value === 1 ? 'green' : value === 2 ? 'red' : 'yellow';
    return (
      <div className='space-y-1'>
        <Badge variant='outline' className={semanticBadgeClass(color)}>
          {label}
        </Badge>
        {value === 2 && (
          <div className='text-xs whitespace-nowrap tabular-nums text-muted-foreground'>
            {lockExpiredAt === 0
              ? localize('Permanent / 永久', locale)
              : Number.isFinite(lockExpiredAt)
                ? adminDate(lockExpiredAt, _timezone)
                : ''}
          </div>
        )}
      </div>
    );
  }
  if (key === 'category')
    return (
      <Badge
        variant='outline'
        className={semanticBadgeClass(Number(value) === 0 ? 'blue' : 'green')}
      >
        {Number(value) === 0 ? localize('Permission / 权限', locale) : 'JWT'}
      </Badge>
    );
  if (typeof value === 'boolean')
    return (
      <Badge variant='outline' className={semanticBadgeClass(value ? 'green' : 'default')}>
        {value ? localize('Enabled / 已启用', locale) : localize('Disabled / 已停用', locale)}
      </Badge>
    );
  if (key === 'role' && value && typeof value === 'object') {
    const role = value as { name?: string; word?: string };
    return (
      <Link
        className='text-primary hover:underline'
        href={`/system/role?word=${encodeURIComponent(role.word ?? '')}`}
      >
        {role.name ?? '—'}
      </Link>
    );
  }
  if (key === 'value') return <JsonPreview value={value} locale={locale} />;
  if (['menu', 'button'].includes(key) && typeof value === 'string')
    return (
      <div className='flex max-w-80 flex-wrap gap-1'>
        {value
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => (
            <Badge
              key={line}
              variant='outline'
              className='h-auto max-w-full py-0.5 whitespace-normal break-words'
            >
              {line}
            </Badge>
          ))}
      </div>
    );
  if (key === 'resource' && typeof value === 'string') {
    return (
      <div className='flex max-w-80 flex-col items-start gap-1'>
        {value
          .split(/\r?\n/)
          .map((item) => item.trim())
          .filter(Boolean)
          .map((item, index) => (
            <Badge
              key={`${item}-${index}`}
              variant='outline'
              className={cn(
                'h-auto max-w-full py-0.5 whitespace-normal',
                semanticBadgeClass(resourceRuleColor(item, record.category))
              )}
            >
              {item}
            </Badge>
          ))}
      </div>
    );
  }
  if (key === 'action_codes' && Array.isArray(value)) {
    return (
      <div className='flex max-w-80 flex-wrap gap-1'>
        {value.map((item) => (
          <Link key={String(item)} href={`/system/action?code=${encodeURIComponent(String(item))}`}>
            <Badge variant='outline' className={semanticBadgeClass('blue')}>
              {String(item)}
            </Badge>
          </Link>
        ))}
      </div>
    );
  }
  if (Array.isArray(value)) {
    return (
      <div className='flex max-w-80 flex-wrap gap-1'>
        {value.map((item, index) => {
          const label =
            typeof item === 'object' && item
              ? String(
                  (item as { username?: string; name?: string; code?: string }).username ??
                    (item as { name?: string }).name ??
                    (item as { code?: string }).code ??
                    JSON.stringify(item)
                )
              : String(item);
          return (
            <Badge key={`${label}-${index}`} variant='outline'>
              {label}
            </Badge>
          );
        })}
      </div>
    );
  }
  if (value && typeof value === 'object') {
    const serialized = JSON.stringify(value);
    return (
      <code className='block max-w-full truncate text-xs' title={serialized}>
        {serialized}
      </code>
    );
  }
  if (typeof value === 'string' && value.length > 0 && ['username', 'email', 'code', 'word', 'key', 'name'].includes(key)) {
    return (
      <span className='block max-w-full truncate' title={value}>
        {value}
      </span>
    );
  }
  return value == null || value === '' ? '—' : String(value);
}

function JsonPreview({ value, locale }: { value: unknown; locale: Locale }) {
  const encoded = JSON.stringify(value, null, 2) ?? String(value ?? '');
  return (
    <details className='group max-w-80 rounded-md border bg-muted/20 open:bg-muted/30'>
      <summary className='cursor-pointer select-none px-3 py-2 text-xs font-medium text-primary marker:text-muted-foreground'>
        {locale === 'zh-CN' ? '查看 JSON' : 'View JSON'}
        <span className='ml-2 text-muted-foreground'>
          ({encoded.length} {locale === 'zh-CN' ? '字符' : 'chars'})
        </span>
      </summary>
      <pre className='max-h-64 overflow-auto border-t p-3 text-xs whitespace-pre-wrap'>
        {encoded}
      </pre>
    </details>
  );
}

function loadHistory(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
}

export function ManagementPage({ resource }: { resource: ResourceKind }) {
  const publicOptions = usePublicOptions();
  const config = React.useMemo(() => {
    const base = resourceConfigs[resource];
    if (resource !== 'user' || !publicOptions?.email_enabled) return base;
    const columns = [...base.columns];
    columns.splice(2, 0, { key: 'email', label: 'Email / 邮箱' });
    return { ...base, columns };
  }, [resource, publicOptions?.email_enabled]);
  const auth = useAuth();
  const latestUser = React.useRef(auth.user);
  React.useEffect(() => {
    latestUser.current = auth.user;
  }, [auth.user]);
  const { locale, pick, timezone } = useLocale();
  const text = useAdminText();
  const entity = {
    action: text('system.action.entity'),
    dictionary: text('system.dictionary.entity'),
    role: pick('Role', '角色'),
    user: text('system.user.entity'),
    'user-group': text('system.userGroup.entity'),
    whitelist: text('system.whitelist.entity')
  }[resource];
  const defaultView = resource === 'user' ? 'table' : resource === 'action' ? 'matrix' : 'cards';
  const initialColumns =
    resource === 'user' ? defaultUserColumns : config.columns.map(({ key }) => key);
  const defaultProjection = systemListFields(
    resource,
    defaultView,
    initialColumns.filter((key) => key !== 'email' || publicOptions?.email_enabled)
  );
  const [view, setView] = React.useState<'cards' | 'matrix' | 'table'>(defaultView);
  const [summaryRevision, setSummaryRevision] = React.useState(0);
  const [detailRecord, setDetailRecord] = React.useState<AdminRecord>();
  const [detailFocus, setDetailFocus] = React.useState<'button' | 'menu'>();
  const [memberAdded, setMemberAdded] = React.useState<number[]>([]);
  const [memberRemoved, setMemberRemoved] = React.useState<number[]>([]);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const returnToDetails = React.useRef(false);
  function finishClosingEditor() {
    setOpen(false);
    if (returnToDetails.current && editing && canNow('view-detail')) setDetailRecord(editing);
    returnToDetails.current = false;
  }
  function editorHasChanges() {
    return (
      JSON.stringify(values) !== JSON.stringify(initialEditorValues) ||
      bindings !== undefined ||
      memberAdded.length > 0 ||
      memberRemoved.length > 0
    );
  }
  function closeEditor(showDetails = false) {
    if (saving) return;
    returnToDetails.current = showDetails;
    if (editorHasChanges()) setDiscardOpen(true);
    else finishClosingEditor();
  }
  const defaultSize = useDefaultPageSize();
  const routeQuery = useSearchParams().toString();
  const routeFilterDraft = React.useMemo(() => {
    const query = new URLSearchParams(routeQuery);
    const keys = [
      ...config.filters.map(({ key }) => key),
      'created_from',
      'created_to',
      'last_logged_in_from',
      'last_logged_in_to',
      'has_permissions',
      'has_members',
      'group_exact',
      'groups_all',
      'groups_exact'
    ];
    return Object.fromEntries(
      keys.map((key) => [key, query.get(key) ?? '']).filter(([, value]) => value !== '')
    );
  }, [config.filters, routeQuery]);
  const snapshot =
    auth.user && typeof window !== 'undefined' && !window.location.search
      ? recentLists.get(auth.user)?.get(resource)
      : undefined;
  const cachedList =
    snapshot?.projection === defaultProjection && snapshot.size === defaultSize
      ? snapshot
      : undefined;
  const [records, setRecords] = React.useState<SystemRecord[]>(() => cachedList?.records ?? []);
  const [total, setTotal] = React.useState(() => cachedList?.total ?? 0);
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(defaultSize);
  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setSize(defaultSize);
    setPage(1);
  }, [defaultSize]);
  const [filterDraft, setFilterDraft] = React.useState(routeFilterDraft);
  const [activeFilters, setActiveFilters] = React.useState(() =>
    normalizeFilterDraft(resource, routeFilterDraft)
  );
  const filterDraftRef = React.useRef(routeFilterDraft);
  const lastRouteFilterDraft = React.useRef(routeFilterDraft);
  const filtersDirtyRef = React.useRef(false);
  const filterSearchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelFilterSearch = React.useCallback(() => {
    if (filterSearchTimer.current) clearTimeout(filterSearchTimer.current);
    filterSearchTimer.current = null;
  }, []);
  function applyInsight(updates: AdminQuery) {
    if (!canNow('query')) return;
    cancelFilterSearch();
    filtersDirtyRef.current = false;
    const next = { ...filterDraftRef.current };
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) delete next[key];
      else next[key] = String(value);
    }
    filterDraftRef.current = next;
    setFilterDraft(next);
    setActiveFilters(normalizeFilterDraft(resource, next));
    setPage(1);
  }

  const historyStorageKey = 'shadcn-system-filter-history:' + auth.user?.id;
  const [filterHistory, setFilterHistory] = React.useState<Record<string, string[]>>({});
  const [searchExpanded, setSearchExpanded] = React.useState(false);
  const [selected, setSelected] = React.useState<number[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SystemRecord>();
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const [initialEditorValues, setInitialEditorValues] = React.useState<Record<string, unknown>>({});
  const [formError, setFormError] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [bindings, setBindings] = React.useState<ActionResourceBinding[] | undefined>();
  const [permissionProblem, setPermissionProblem] = React.useState('');
  const canAssign =
    ['role', 'user', 'user-group'].includes(resource) &&
    hasManagementControl(auth.user, resource, editing ? 'edit' : 'create');
  const editorFields = config.fields.filter(
    (field) =>
      !(editing && resource === 'user' && field.key === 'password') &&
      (canAssign || !isAssignmentField(resource, field.key)) &&
      (!editing || canAssign || !isExistingCredentialField(resource, field.key))
  );
  const canManageRecord = (record: SystemRecord, user: UserInfo | null = auth.user) => {
    if (record?.manageable === false) return false;
    if (resource !== 'action') return true;
    if (!record.config || typeof record.config !== 'object' || Array.isArray(record.config))
      return false;
    const definition = record.config as Partial<ActionConfig>;
    return canManageDefinition(
      String(record.word ?? ''),
      definition.builtin,
      user?.permission.permission_scope === '*',
      !!user?.permission.entries.some(
        (entry) =>
          entry.menu_path === '/system/developer' &&
          entry.btns.includes('admin:btn:system:developer:publish')
      ),
      definition.permission_scope
    );
  };
  const canDeleteRecord = (
    record: SystemRecord,
    control: 'delete' | 'delete-selected' = 'delete',
    user: UserInfo | null = auth.user
  ) => hasManagementControl(user, resource, control) && canManageRecord(record, user);
  const [reviewUser, setReviewUser] = React.useState<SystemRecord>();
  const [reviewDecision, setReviewDecision] = React.useState<'approve' | 'reject'>('approve');
  const [reviewReason, setReviewReason] = React.useState('');
  const [reviewSaving, setReviewSaving] = React.useState(false);
  const [lockUser, setLockUser] = React.useState<SystemRecord>();
  const [minimumLockTime] = React.useState(() => formatDateTimeInput(Date.now(), timezone));
  const [lockMode, setLockMode] = React.useState<'until' | 'permanent'>('until');
  const [lockUntil, setLockUntil] = React.useState('');
  const [lockSaving, setLockSaving] = React.useState(false);
  const [density, setDensity] = React.useState<Density>('default');
  const [visibleColumns, setVisibleColumns] = React.useState(() => new Set(initialColumns));
  const [showSelection, setShowSelection] = React.useState(true);
  const [bordered, setBordered] = React.useState(true);
  const [striped, setStriped] = React.useState(true);
  const [sticky, setSticky] = React.useState(true);
  const [fullscreen, setFullscreen] = React.useState(false);
  const requestedFullscreen = React.useRef(false);
  const canOpenPage = hasManagementPage(auth.user, resource);
  const can = React.useCallback(
    (operation: string) =>
      operation === 'read'
        ? hasManagementPage(auth.user, resource)
        : hasManagementControl(auth.user, resource, operation === 'update' ? 'edit' : operation),
    [auth.user, resource]
  );
  function canNow(operation: string) {
    return operation === 'read'
      ? hasManagementPage(latestUser.current, resource)
      : hasManagementControl(
          latestUser.current,
          resource,
          operation === 'update' ? 'edit' : operation
        );
  }
  function openDetail(record: AdminRecord, field?: 'button' | 'menu') {
    if (!canNow('view-detail')) return;
    setDetailFocus(field);
    setDetailRecord(record);
  }
  function refreshRecords() {
    if (!canNow(view === 'cards' ? 'read' : 'refresh')) return;
    setSummaryRevision((value) => value + 1);
    void load();
  }
  const visibleFilterFields = searchExpanded ? config.filters : config.filters.slice(0, 3);
  const shownColumns = config.columns.filter(
    (column) =>
      visibleColumns.has(column.key) &&
      (view !== 'matrix' || ['name', 'resource', 'menu', 'button'].includes(column.key))
  );
  const listFields = systemListFields(
    resource,
    view,
    [...visibleColumns].filter((key) => key !== 'email' || publicOptions?.email_enabled)
  );
  const listGeneration = React.useRef(0);
  const cellPadding = density === 'compact' ? 'p-1.5' : density === 'loose' ? 'p-4' : 'p-3';

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- browser-only persisted filter history
    setFilterHistory(loadHistory(historyStorageKey));
  }, [historyStorageKey]);

  React.useEffect(() => {
    if (lastRouteFilterDraft.current === routeFilterDraft) return;
    lastRouteFilterDraft.current = routeFilterDraft;
    if (!Object.keys(routeFilterDraft).length) return;
    cancelFilterSearch();
    filtersDirtyRef.current = false;
    filterDraftRef.current = routeFilterDraft;
    // oxlint-disable-next-line react/set-state-in-effect -- Apply the filters from client navigation.
    setFilterDraft(routeFilterDraft);
    setActiveFilters(normalizeFilterDraft(resource, routeFilterDraft));
    setPage(1);
  }, [cancelFilterSearch, filterDraftRef, lastRouteFilterDraft, resource, routeFilterDraft]);

  const load = React.useCallback(async () => {
    const run = ++listGeneration.current;
    if (!canOpenPage || !can('read')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    const owner = auth.user;
    const useSnapshot =
      owner && page === 1 && listFields === defaultProjection && !Object.keys(activeFilters).length;
    try {
      const result = await listRecords(resource, {
        p: page,
        s: size,
        f: listFields,
        ...activeFilters
      });
      if (run !== listGeneration.current) return;
      const entries = result.items.map((record) =>
        resource === 'user-group'
          ? { ...record, users: record.member_preview ?? [] }
          : resource === 'user'
            ? { ...record, role: record.role_summary ?? record.role }
            : record
      );
      if (useSnapshot) {
        const snapshots = recentLists.get(owner) ?? new Map<ResourceKind, ListSnapshot>();
        snapshots.set(resource, {
          projection: listFields,
          size,
          records: entries,
          total: result.t
        });
        recentLists.set(owner, snapshots);
      }
      setRecords(entries);
      setTotal(result.t);
      setSelected([]);
    } catch {
      if (run !== listGeneration.current) return;
      if (useSnapshot) recentLists.get(owner)?.delete(resource);
      setLoadError(true);
      setRecords([]);
      setTotal(0);
    } finally {
      if (run === listGeneration.current) setLoading(false);
    }
  }, [
    activeFilters,
    auth.user,
    can,
    canOpenPage,
    defaultProjection,
    page,
    resource,
    size,
    listFields
  ]);
  const latestLoad = React.useRef(load);
  React.useLayoutEffect(() => {
    latestLoad.current = load;
  }, [load]);

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- synchronize remote records with query state
    void load();
    return () => {
      // A request for the previous query or account must not replace the current records.
      listGeneration.current += 1;
    };
  }, [load]);

  function updateFilterDraft(key: string, value: string) {
    const next = { ...filterDraftRef.current, [key]: value };
    filterDraftRef.current = next;
    filtersDirtyRef.current = true;
    setFilterDraft(next);
  }

  function runSearch(event?: React.FormEvent) {
    event?.preventDefault();
    if (!canNow('query')) return;
    cancelFilterSearch();
    filtersDirtyRef.current = false;
    const normalized = normalizeFilterDraft(resource, filterDraftRef.current);
    const nextHistory = { ...filterHistory };
    for (const [key, value] of Object.entries(normalized)) {
      const historyKey = `${resource}:${key}`;
      nextHistory[historyKey] = [
        value,
        ...(nextHistory[historyKey] ?? []).filter((item) => item !== value)
      ].slice(0, 10);
    }
    setFilterHistory(nextHistory);
    localStorage.setItem(historyStorageKey, JSON.stringify(nextHistory));
    setPage(1);
    setActiveFilters(normalized);
  }

  function scheduleFilterSearch() {
    cancelFilterSearch();
    if (!canNow('query')) return;
    filterSearchTimer.current = setTimeout(() => {
      filterSearchTimer.current = null;
      if (filtersDirtyRef.current && canNow('query')) runSearch();
    }, 500);
  }

  React.useEffect(() => cancelFilterSearch, [cancelFilterSearch]);

  function resetSearch() {
    if (!canNow('reset-query')) return;
    cancelFilterSearch();
    filtersDirtyRef.current = false;
    filterDraftRef.current = {};
    setFilterDraft({});
    setActiveFilters({});
    setPage(1);
  }

  const editorGeneration = React.useRef(0);
  async function openEditor(record?: SystemRecord) {
    const run = ++editorGeneration.current;
    if (!canNow(record ? 'update' : 'create')) return;
    if (record) {
      try {
        const full = await getAdminRecord(resource, record.id, 'edit');
        if (
          run !== editorGeneration.current ||
          !canNow('update') ||
          !canManageRecord(full as SystemRecord, latestUser.current)
        )
          return;
        record = full as SystemRecord;
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : pick('Unable to load record', '无法加载记录')
        );
        return;
      }
    }
    if (record && !canManageRecord(record, latestUser.current)) return;
    setBindings(undefined);
    setPermissionProblem('');
    setDetailRecord(undefined);
    setDetailFocus(undefined);
    setMemberAdded([]);
    setMemberRemoved([]);
    const next = initialValues(resource, record);
    setEditing(record);
    setValues(next);
    setInitialEditorValues(next);
    setFormError('');
    setFieldErrors({});
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      !canNow(editing ? 'update' : 'create') ||
      (editing && !canManageRecord(editing, latestUser.current))
    )
      return;
    setFormError('');
    const errors: Record<string, string> = {};
    for (const field of resource === 'action' ? [] : editorFields) {
      const required = Boolean(field.required || (!editing && field.key === 'password'));
      const value = values[field.key];
      if (
        required &&
        (value == null ||
          String(value).trim() === '' ||
          (Array.isArray(value) && value.length === 0))
      ) {
        errors[field.key] = pick(
          `${localize(field.label, locale)} is required`,
          `请输入${localize(field.label, locale)}`
        );
      }
      if (field.type === 'json' && typeof value === 'string' && value.trim()) {
        try {
          JSON.parse(value);
        } catch {
          errors[field.key] = pick('Enter valid JSON', '请输入有效的 JSON');
        }
      }
    }
    if (
      resource === 'user' &&
      (!editing || canAssign) &&
      !isValidUsername(String(values.username ?? ''))
    ) {
      errors.username = pick('Username is required', '请输入用户名');
    }
    const password = values.password;
    if (
      resource === 'user' &&
      typeof password === 'string' &&
      password &&
      !isValidPassword(password)
    ) {
      errors.password = pick('Password is required', '请输入密码');
    }
    if (resource === 'dictionary' && !dictionaryKeyPattern.test(String(values.key ?? ''))) {
      errors.key = pick(
        'Use uppercase letters, digits, and underscore-separated segments',
        '请使用大写字母、数字，并以下划线分隔各段'
      );
    }
    if (resource === 'action' && (!values.group || permissionProblem))
      errors.word = permissionProblem || pick('Select a group', '请选择分组');
    if (canAssign && permissionProblem)
      errors.action_codes = pick('Permission catalog is not ready', '权限目录尚未就绪');
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      (event.currentTarget as HTMLFormElement).querySelector<HTMLElement>('#'+CSS.escape(Object.keys(errors)[0]!))?.focus();
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const fullPayload =
        resource === 'action'
          ? {
              word: values.word,
              group: values.group,
              names: values.names,
              config: sanitizeActionConfig(values.config as ActionConfig | undefined)
            }
          : formPayload(editorFields, values, Boolean(editing));
      const initialPayload = editing
        ? resource === 'action'
          ? {
              word: initialEditorValues.word,
              group: initialEditorValues.group,
              names: initialEditorValues.names,
              config: sanitizeActionConfig(initialEditorValues.config as ActionConfig | undefined)
            }
          : formPayload(editorFields, initialEditorValues, true)
        : {};
      let payload = editing ? changedPayload(fullPayload, initialPayload) : fullPayload;
      if (bindings !== undefined && canAssign) {
        delete payload.action_codes;
        payload.action_bindings = bindings;
      }
      if (resource === 'user-group' && editing) {
        delete payload.user_ids;
        Object.assign(
          payload,
          authorizedGroupMemberDelta(latestUser.current, memberAdded, memberRemoved)
        );
      }
      payload = authorizedEditorPayload(resource, payload, !!canAssign, !!canAssign, !!editing);
      if (editing && Object.keys(payload).length === 0) {
        toast.info(pick('No changes to save', '没有需要保存的修改'));
        returnToDetails.current = true;
        finishClosingEditor();
        return;
      }
      if (editing) {
        const updated = await updateRecord(resource, editing.id, payload);
        if (can('view-detail')) setDetailRecord({ ...editing, ...updated });
      } else {
        const created = await createRecord(resource, payload);
        if (created?.id && can('view-detail')) setDetailRecord(created);
      }
      toast.success(
        editing
          ? pick('Updated successfully', '修改成功')
          : pick('Created successfully', '创建成功')
      );
      setOpen(false);
      setSummaryRevision((value) => value + 1);
      await load();
    } catch (error) {
      const reason = (error as { data?: { error_code?: string } }).data?.error_code;
      if (reason === 'ACTION_PERMISSION_CONFLICT') {
        setFieldErrors((old) => ({
          ...old,
          word: pick(
            'An action with these permissions already exists',
            '已有权限定义使用相同的授权内容'
          )
        }));
        return;
      }
      if (
        reason === 'ROLE_CONFLICT' ||
        reason === 'USER_GROUP_CONFLICT' ||
        reason === 'ACTION_CONFLICT'
      ) {
        setFieldErrors((old) => ({
          ...old,
          word: pick('Identifier already exists', '标识已存在')
        }));
        return;
      }
      if (
        resource === 'dictionary' &&
        (error as { data?: { error_code?: string } }).data?.error_code === 'DICTIONARY_CONFLICT'
      ) {
        setFieldErrors((old) => ({
          ...old,
          key: pick('Dictionary key already exists', '字典键已存在')
        }));
        return;
      }
      setFormError(error instanceof Error ? error.message : pick('Save failed', '保存失败'));
    } finally {
      setSaving(false);
    }
  }

  const [deletion, setDeletion] = React.useState<{
    ids: number[];
    control: 'delete' | 'delete-selected';
  }>();
  const [deleting, setDeleting] = React.useState(false);
  function canRemove(ids: number[], control: 'delete' | 'delete-selected') {
    return (
      ids.length > 0 &&
      canNow(control) &&
      ids.every((id) =>
        records.some(
          (record) => record.id === id && canDeleteRecord(record, control, latestUser.current)
        )
      )
    );
  }
  function remove(ids: number[], control: 'delete' | 'delete-selected' = 'delete') {
    if (canRemove(ids, control)) setDeletion({ ids: [...ids], control });
  }
  async function confirmDelete(
    ids: number[],
    control: 'delete' | 'delete-selected' = 'delete'
  ): Promise<boolean> {
    if (deleting) return false;
    if (!canRemove(ids, control)) {
      setDeletion(undefined);
      toast.error(pick('The selected records or permissions changed. Refresh and try again.', '所选记录或权限已变化，请刷新后重试。'));
      return true;
    }
    const generation = listGeneration.current;
    const onPrompt = () => setDeletion(undefined);
    window.addEventListener('go-cinch-sensitive-prompt', onPrompt);
    setDeleting(true);
    try {
      await deleteRecords(resource, ids);
      setDeletion(undefined);
      toast.success(pick('Deleted successfully', '删除成功'));
      setSummaryRevision((value) => value + 1);
      if (generation === listGeneration.current && page > 1 && records.length === ids.length)
        setPage(page - 1);
      else await latestLoad.current();
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : pick('Delete failed', '删除失败');
      if (msg === 'Verification cancelled' || msg === '已取消验证') {
        setDeletion(undefined);
        return true;
      }
      toast.error(msg);
      return false;
    } finally {
      window.removeEventListener('go-cinch-sensitive-prompt', onPrompt);
      setDeleting(false);
    }
  }

  const unlocking = React.useRef(new Set<number>());
  const [resetTarget, setResetTarget] = React.useState<{
    record: SystemRecord;
    kind: 'reset-password' | 'reset-totp';
  }>();
  const [resetValue, setResetValue] = React.useState('');
  const [resetConfirm, setResetConfirm] = React.useState('');
  const [resetBusy, setResetBusy] = React.useState(false);
  async function updateUserAction(record: SystemRecord) {
    if (
      resource !== 'user' ||
      !canNow('unlock') ||
      !canManageRecord(record, latestUser.current) ||
      unlocking.current.has(record.id)
    )
      return;
    unlocking.current.add(record.id);
    try {
      await unlockAccount(record.id);
      toast.success(text('system.messages.unlocked'));
      setSummaryRevision((v) => v + 1);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      unlocking.current.delete(record.id);
    }
  }
  function openReview(record: SystemRecord) {
    if (resource !== 'user' || !canNow('approve') || !canManageRecord(record, latestUser.current))
      return;
    setReviewUser(record);
    setReviewDecision('approve');
    setReviewReason('');
  }

  async function submitReview() {
    if (
      resource !== 'user' ||
      !reviewUser ||
      reviewSaving ||
      !canNow('approve') ||
      !canManageRecord(reviewUser, latestUser.current)
    )
      return;
    if (reviewDecision === 'reject' && !reviewReason.trim()) {
      toast.error(pick('Please enter a rejection reason', '请输入驳回原因'));
      return;
    }
    setReviewSaving(true);
    try {
      await updateRecord('user', reviewUser.id, {
        review_decision: reviewDecision,
        ...(reviewDecision === 'reject' ? { reject_reason: reviewReason.trim() } : {})
      });
      toast.success(
        reviewDecision === 'approve'
          ? pick('Registration approved', '注册审核已通过')
          : pick('Registration rejected', '注册申请已驳回')
      );
      setReviewUser(undefined);
      setSummaryRevision((value) => value + 1);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : pick('Review failed', '审核失败'));
    } finally {
      setReviewSaving(false);
    }
  }

  function openLock(record: SystemRecord, now: number) {
    if (resource !== 'user' || !canNow('lock') || !canManageRecord(record, latestUser.current))
      return;
    const next = new Date(now + 86_400_000);
    const local = formatDateTimeInput(next.getTime(), timezone);
    setLockUser(record);
    setLockMode('until');
    setLockUntil(local);
  }

  async function submitLock(now: number) {
    if (
      resource !== 'user' ||
      !lockUser ||
      lockSaving ||
      !canNow('lock') ||
      !canManageRecord(lockUser, latestUser.current)
    )
      return;
    const expiration = lockMode === 'permanent' ? 0 : parseAdminDateTime(lockUntil, timezone);
    if (lockMode === 'until' && (!Number.isFinite(expiration) || expiration <= now)) {
      toast.error(pick('Please select a future lock expiration time', '请选择未来的锁定截止时间'));
      return;
    }
    setLockSaving(true);
    try {
      await lockAccount(lockUser.id, expiration);
      toast.success(pick('User locked successfully', '用户锁定成功'));
      setLockUser(undefined);
      setSummaryRevision((value) => value + 1);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : pick('Lock failed', '锁定失败'));
    } finally {
      setLockSaving(false);
    }
  }

  async function toggleFullscreen() {
    try {
      if (fullscreen) {
        await document.exitFullscreen();
      } else {
        requestedFullscreen.current = true;
        await document.documentElement.requestFullscreen();
      }
    } catch {
      requestedFullscreen.current = false;
      toast.error(pick('Fullscreen is not available', '无法进入全屏'));
    }
  }

  React.useEffect(() => {
    const handler = () => {
      const active = requestedFullscreen.current && document.fullscreenElement === document.documentElement;
      if (!active) requestedFullscreen.current = false;
      setFullscreen(active);
    };
    document.addEventListener('fullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      if (requestedFullscreen.current && document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);

  return (
    <PageContainer
      access={canOpenPage}
      accessFallback={
        <div className='flex flex-col items-center gap-4 text-center'>
          <div className='text-7xl font-bold text-muted-foreground/30'>404</div>
          <h1 className='text-2xl font-semibold'>{pick('Oops! Page Not Found', '页面不存在')}</h1>
          <p className='text-muted-foreground'>
            {pick('You do not have access to this page.', '你没有访问此页面的权限。')}
          </p>
          <Button
            nativeButton={false}
            render={
              <Link href='/dashboard/overview' aria-label={pick('Back To Home', '返回首页')} />
            }
          >
            {pick('Back To Home', '返回首页')}
          </Button>
        </div>
      }
    >
      <div
        data-resource={resource}
        className={cn(
          'system-management-page min-w-0 max-w-full space-y-4 bg-background',
          fullscreen ? 'fixed inset-0 z-40 overflow-auto p-5' : ''
        )}
      >
        <h1 className='sr-only'>{localize(config.title, locale)}</h1>
        <ManagementOverview
          resource={resource}
          allowed={canOpenPage && can('read')}
          refreshKey={summaryRevision}
          filters={activeFilters}
          canRefresh={can('refresh')}
          onFilter={can('query') ? applyInsight : undefined}
          onGroup={can('view-detail') ? (id) => openDetail({ id }) : undefined}
        />
        <section className='rounded-lg border bg-card p-4'>
          <ActiveFilters
            filters={activeFilters}
            onChange={can('query') ? applyInsight : undefined}
          />
          <form
            data-testid='management-search'
            className='flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between'
            onSubmit={runSearch}
            onFocusCapture={cancelFilterSearch}
            onBlurCapture={scheduleFilterSearch}
          >
            <div className='flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-3'>
              {visibleFilterFields.map((field) => (
                <div
                  data-testid={'system-filter-' + field.key}
                  className='flex w-full min-w-0 items-center gap-2 sm:w-auto'
                  key={field.key}
                >
                  <Label htmlFor={`filter-${field.key}`} className='shrink-0'>
                    {localize(field.label, locale)}
                    {locale === 'zh-CN' ? '：' : ':'}
                  </Label>
                  <div
                    className={cn(
                      'min-w-0 flex-1',
                      field.type === 'multi-status'
                        ? 'sm:w-[280px]'
                        : field.type === 'status' ||
                            field.type === 'category' ||
                            field.type === 'boolean'
                          ? 'sm:w-40'
                          : 'sm:w-52'
                    )}
                  >
                    {field.type === 'multi-status' ? (
                      <MultiStatusFilter
                        id={`filter-${field.key}`}
                        value={filterDraft[field.key] ?? ''}
                        onChange={(value) => updateFilterDraft(field.key, value)}
                      />
                    ) : field.type === 'status' ||
                      field.type === 'category' ||
                      field.type === 'boolean' ? (
                      <StyledSelect
                        id={`filter-${field.key}`}
                        ariaLabel={localize(field.label, locale)}
                        value={filterDraft[field.key] ?? ''}
                        onChange={(value) => applyInsight({ [field.key]: value || undefined })}
                        options={[
                          { value: '', label: pick('All', '全部') },
                          ...(field.type === 'status'
                            ? [
                                { value: '0', label: pick('Pending', '待审核') },
                                { value: '1', label: pick('Active', '正常') },
                                { value: '2', label: pick('Locked', '已锁定') }
                              ]
                            : []),
                          ...(field.type === 'category'
                            ? [
                                { value: '0', label: pick('Permission', '权限') },
                                { value: '1', label: 'JWT' }
                              ]
                            : []),
                          ...(field.type === 'boolean'
                            ? [
                                { value: 'true', label: pick('Enabled', '已启用') },
                                {
                                  value: 'false',
                                  label: pick('Disabled', '已停用')
                                }
                              ]
                            : [])
                        ]}
                      />
                    ) : (
                      <FilterTextInput
                        resource={resource}
                        canQuery={can('query')}
                        field={{ ...field, label: localize(field.label, locale) }}
                        value={filterDraft[field.key] ?? ''}
                        onCommit={() => {
                          if (filtersDirtyRef.current) runSearch();
                        }}
                        history={filterHistory[`${resource}:${field.key}`] ?? []}
                        onChange={(value) => updateFilterDraft(field.key, value)}
                        onRemoveHistory={(item) => {
                          const historyKey = `${resource}:${field.key}`;
                          const next = {
                            ...filterHistory,
                            [historyKey]: (filterHistory[historyKey] ?? []).filter(
                              (value) => value !== item
                            )
                          };
                          setFilterHistory(next);
                          localStorage.setItem(historyStorageKey, JSON.stringify(next));
                        }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className='flex shrink-0 flex-wrap items-center justify-end gap-2'>
              {can('reset-query') && (
                <Button type='button' variant='outline' onClick={resetSearch}>
                  {pick('Reset', '重置')}
                </Button>
              )}
              {can('query') && (
                <Button type='submit' aria-busy={loading}>
                  {pick('Search', '查询')}
                </Button>
              )}
              {config.filters.length > 3 && (
                <Button
                  type='button'
                  variant='link'
                  aria-expanded={searchExpanded}
                  onClick={() => setSearchExpanded((value) => !value)}
                >
                  {searchExpanded ? pick('Less', '收起') : pick('More', '展开')}
                  {searchExpanded ? <Icons.chevronUp /> : <Icons.chevronDown />}
                </Button>
              )}
            </div>
          </form>
        </section>

        <div
          className={cn(
            'grid min-w-0 items-start gap-4',
            resource === 'action' &&
              'min-[701px]:grid-cols-[160px_minmax(0,1fr)] min-[1001px]:grid-cols-[190px_minmax(0,1fr)]'
          )}
        >
          {resource === 'action' && (
            <PermissionGroupNav
              selected={selectedGroupNames(activeFilters.groups_exact)}
              selectable={can('query')}
              onSelect={(groups) =>
                applyInsight({
                  group: undefined,
                  group_exact: undefined,
                  groups_exact: groups.length ? JSON.stringify(groups) : undefined
                })
              }
              revision={summaryRevision}
            />
          )}
          <div className='min-w-0 max-w-full space-y-4 rounded-lg border bg-card p-4'>
            {resource !== 'user' && (
              <div data-testid='management-result-caption' className='flex justify-end'>
                <div
                  role='group'
                  aria-label={pick('Result view', '结果视图')}
                  className='inline-flex gap-1 rounded-lg bg-muted p-1'
                >
                  {(resource === 'action'
                    ? (['matrix', 'table'] as const)
                    : (['cards', 'table'] as const)
                  ).map((mode) => (
                    <Button
                      key={mode}
                      data-testid={'management-view-' + mode}
                      size='sm'
                      variant={view === mode ? 'outline' : 'ghost'}
                      aria-pressed={view === mode}
                      onClick={() => setView(mode)}
                    >
                      {mode === 'matrix' ? (
                        <TableRowsIcon matrix />
                      ) : mode === 'cards' ? (
                        <Icons.grid />
                      ) : (
                        <Icons.list />
                      )}
                      {text(`system-insights.${mode}`)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <div
              data-testid='management-toolbar'
              className='flex flex-wrap items-center justify-between gap-3'
            >
              <div className='flex flex-wrap items-center gap-2'>
                {can('create') && (
                  <Button onClick={() => openEditor()}>
                    <Icons.add />
                    {pick('Create', '新建')}
                  </Button>
                )}
                {selected.length > 0 &&
                  can('delete-selected') &&
                  (view === 'cards' || showSelection) && (
                    <Button
                      variant='destructive'
                      disabled={loading}
                      onClick={() => void remove(selected, 'delete-selected')}
                    >
                      {pick('Delete selected', '批量删除')}
                    </Button>
                  )}
              </div>
              <div className='ml-auto flex flex-wrap items-center gap-2'>
                {view === 'cards' ? (
                  <>
                    {can('read') && <ResultRefresh loading={loading} refresh={refreshRecords} />}
                    <ResultFullscreen
                      fullscreen={fullscreen}
                      toggleFullscreen={() => void toggleFullscreen()}
                    />
                  </>
                ) : (
                  <ResultToolbar
                    loading={loading}
                    canRefresh={can('refresh')}
                    refresh={refreshRecords}
                    density={density}
                    setDensity={setDensity}
                    fullscreen={fullscreen}
                    toggleFullscreen={() => void toggleFullscreen()}
                    bordered={bordered}
                    setBordered={setBordered}
                    striped={striped}
                    setStriped={setStriped}
                    sticky={sticky}
                    setSticky={setSticky}
                  >
                    <div className='flex items-center gap-2 border-b pb-2'>
                      <Checkbox
                        aria-label={pick('Select all columns', '全选列')}
                        checked={showSelection && visibleColumns.size === config.columns.length}
                        indeterminate={
                          (showSelection || visibleColumns.size > 0) &&
                          !(showSelection && visibleColumns.size === config.columns.length)
                        }
                        onCheckedChange={(checked) => {
                          const enabled = checked === true;
                          setShowSelection(enabled);
                          setVisibleColumns(
                            enabled
                              ? new Set(config.columns.map((column) => column.key))
                              : new Set()
                          );
                          if (!enabled) setSelected([]);
                        }}
                      />
                      {pick('Select all', '全选')}
                    </div>
                    <div className='flex items-center gap-2'>
                      <Checkbox
                        aria-label={pick('Selection column', '选择列')}
                        checked={showSelection}
                        onCheckedChange={(checked) => {
                          setShowSelection(checked === true);
                          if (!checked) setSelected([]);
                        }}
                      />
                      {pick('Selection', '选择列')}
                    </div>
                    {config.columns.map((column) => (
                      <div className='flex items-center gap-2' key={column.key}>
                        <Checkbox
                          aria-label={localize(column.label, locale)}
                          checked={visibleColumns.has(column.key)}
                          onCheckedChange={() =>
                            setVisibleColumns((old) => {
                              const next = new Set(old);
                              if (next.has(column.key)) next.delete(column.key);
                              else next.add(column.key);
                              return next;
                            })
                          }
                        />
                        {localize(column.label, locale)}
                      </div>
                    ))}
                  </ResultToolbar>
                )}
              </div>
            </div>

            {loadError && (
              <div
                role='alert'
                className='mb-4 flex items-center gap-3 rounded-lg border border-amber-500/40 p-3'
              >
                <span>{text('system-insights.loadError')}</span>
                {can('refresh') && (
                  <Button variant='outline' onClick={refreshRecords}>
                    {text('system-insights.retry')}
                  </Button>
                )}
              </div>
            )}
            {loadError && view === 'cards' ? null : view === 'cards' ? (
              <ResourceCards
                resource={resource}
                records={records}
                loading={loading}
                selected={selected}
                onSelect={(id) => {
                  const record = records.find((record) => record.id === id);
                  if (record && canDeleteRecord(record, 'delete-selected', latestUser.current))
                    setSelected((old) =>
                      old.includes(id) ? old.filter((value) => value !== id) : [...old, id]
                    );
                }}
                canSelect={(record) => canDeleteRecord(record as SystemRecord, 'delete-selected')}
                onDetail={can('view-detail') ? openDetail : undefined}
                canEdit={(record) => canManageRecord(record as SystemRecord)}
                canDelete={(record) => canDeleteRecord(record as SystemRecord)}
                onEdit={can('update') ? (record) => openEditor(record as SystemRecord) : undefined}
                onDelete={can('delete') ? (id) => void remove([id]) : undefined}
                renderValue={(key, value, record) =>
                  displayValue(key, value, record as SystemRecord, locale, timezone)
                }
              />
            ) : (
              <div
                data-testid='management-table'
                role='region'
                aria-label={pick('Table results', '表格结果')}
                aria-busy={loading}
                // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The table scrolls horizontally; a keyboard user can focus the scroll container directly.
                tabIndex={0}
                className={cn(
                  'max-h-[calc(clamp(360px,52vh,620px)+2.5rem)] w-full max-w-full overflow-auto overscroll-x-contain rounded-lg bg-card focus-visible:outline-2 focus-visible:outline-ring',
                  bordered ? 'border' : ''
                )}
              >
                <table className='w-full min-w-max text-sm'>
                  <thead className={cn(sticky ? 'sticky top-0 z-10' : '', 'bg-muted')}>
                    <tr>
                      {showSelection && (
                        <th className={cn(cellPadding, 'text-left whitespace-nowrap')}>
                          <Checkbox
                            aria-label={pick('Select all', '全选')}
                            checked={
                              records.some((record) =>
                                canDeleteRecord(record, 'delete-selected')
                              ) &&
                              records
                                .filter((record) => canDeleteRecord(record, 'delete-selected'))
                                .every((record) => selected.includes(record.id))
                            }
                            disabled={
                              !records.some((record) => canDeleteRecord(record, 'delete-selected'))
                            }
                            onCheckedChange={(checked) =>
                              setSelected(
                                checked
                                  ? records
                                      .filter((record) =>
                                        canDeleteRecord(
                                          record,
                                          'delete-selected',
                                          latestUser.current
                                        )
                                      )
                                      .map((record) => record.id)
                                  : []
                              )
                            }
                          />
                        </th>
                      )}
                      {shownColumns.map((column) => (
                        <th
                          key={column.key}
                          className={cn(cellPadding, 'text-left font-medium whitespace-nowrap')}
                        >
                          {resource === 'action' &&
                          view === 'matrix' &&
                          ['menu', 'resource', 'button'].includes(column.key)
                            ? text(
                                (
                                  {
                                    menu: 'permission-display.relatedMenus',
                                    resource: 'action-editor.operation',
                                    button: 'action-editor.features'
                                  } as Record<string, string>
                                )[column.key]
                              )
                            : localize(column.label, locale)}
                        </th>
                      ))}
                      <th
                        className={cn(
                          'sticky right-0 z-20 bg-muted whitespace-nowrap',
                          cellPadding,
                          'text-right font-medium'
                        )}
                      >
                        {pick('Actions', '操作')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && !records.length ? (
                      Array.from({ length: 6 }, (_, rowIndex) => (
                        <tr
                          key={`skeleton-${rowIndex}`}
                          aria-hidden='true'
                          className={bordered ? 'border-t' : ''}
                        >
                          {showSelection && (
                            <td className={cellPadding}>
                              <Skeleton className='size-4 rounded-[4px]' />
                            </td>
                          )}
                          {shownColumns.map((column) => (
                            <td key={column.key} className={cellPadding}>
                              <Skeleton className='h-4 w-24 max-w-full' />
                            </td>
                          ))}
                          <td className={cn('sticky right-0 z-1 bg-card', cellPadding, 'text-right')}>
                            <div className='flex justify-end gap-2'>
                              <Skeleton className='h-4 w-10' />
                              <Skeleton className='h-4 w-10' />
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : records.length === 0 && !loadError ? (
                      <tr>
                        <td
                          className='p-8 text-center text-muted-foreground'
                          colSpan={shownColumns.length + 2}
                        >
                          {pick('No data', '暂无数据')}
                        </td>
                      </tr>
                    ) : (
                      records.map((record, rowIndex) => (
                        <tr
                          data-row-key={record.id}
                          key={record.id}
                          className={cn(
                            'group/row',
                            bordered ? 'border-t' : '',
                            striped && rowIndex % 2 === 1 ? 'bg-muted/35' : '',
                            'hover:bg-muted/30'
                          )}
                        >
                          {showSelection && (
                            <td className={cellPadding}>
                              <Checkbox
                                aria-label={`Select ${record.id}`}
                                checked={selected.includes(record.id)}
                                disabled={!canDeleteRecord(record, 'delete-selected')}
                                onCheckedChange={(checked) => {
                                  if (
                                    !canDeleteRecord(record, 'delete-selected', latestUser.current)
                                  )
                                    return;
                                  setSelected((old) =>
                                    checked
                                      ? [...new Set([...old, record.id])]
                                      : old.filter((id) => id !== record.id)
                                  );
                                }}
                              />
                            </td>
                          )}
                          {shownColumns.map((column) => (
                            <td
                              key={column.key}
                              className={cn(
                                'max-w-72 overflow-hidden',
                                cellPadding,
                                'align-top',
                                column.key.endsWith('_at') && 'whitespace-nowrap tabular-nums'
                              )}
                              title={
                                typeof record[column.key] === 'string'
                                  ? (record[column.key] as string)
                                  : undefined
                              }
                            >
                              {resource === 'action' &&
                              view === 'matrix' &&
                              ['resource', 'menu', 'button'].includes(column.key) ? (
                                <PermissionResultCell
                                  config={record.config as ActionConfig | undefined}
                                  field={column.key}
                                  matrix={view === 'matrix'}
                                  onDetail={
                                    can('view-detail')
                                      ? () =>
                                          openDetail(
                                            record,
                                            column.key === 'menu' || column.key === 'button'
                                              ? column.key
                                              : undefined
                                          )
                                      : undefined
                                  }
                                />
                              ) : view === 'matrix' && column.key === 'name' ? (
                                <>
                                  <strong>{String(record.name)}</strong>
                                  <div className='text-xs text-muted-foreground'>
                                    {String(record.word)}
                                  </div>
                                </>
                              ) : (
                                displayValue(
                                  column.key,
                                  record[column.key],
                                  record,
                                  locale,
                                  timezone
                                )
                              )}
                            </td>
                          ))}
                          <td
                            className={cn(
                              'sticky right-0 z-1 min-w-24 space-x-1 whitespace-nowrap',
                              striped && rowIndex % 2 === 1
                                ? 'bg-[color-mix(in_oklab,var(--card),var(--muted)_35%)]'
                                : 'bg-card',
                              'group-hover/row:bg-[color-mix(in_oklab,var(--card),var(--muted)_30%)]',
                              cellPadding,
                              'text-right shadow-[-8px_0_12px_-12px_rgba(0,0,0,0.45)]'
                            )}
                          >
                            {can('view-detail') && (
                              <Button size='sm' variant='link' onClick={() => openDetail(record)}>
                                {text('system-insights.details')}
                              </Button>
                            )}
                            {resource === 'user' &&
                              can('approve') &&
                              canManageRecord(record) &&
                              Number(record.status) === 0 && (
                                <Button
                                  title={pick('Review registration', '注册审核')}
                                  size='sm'
                                  variant='link'
                                  onClick={() => openReview(record)}
                                >
                                  {pick('Review', '审核')}
                                </Button>
                              )}
                            {can('update') && canManageRecord(record) && (
                              <Button
                                size='sm'
                                variant='link'
                                onClick={() => openEditor(record)}
                              >
                                {pick('Edit', '编辑')}
                              </Button>
                            )}
                            {resource === 'user' &&
                              can('lock') &&
                              canManageRecord(record) &&
                              Number(record.status) === 1 && (
                                <Button
                                  size='sm'
                                  variant='link'
                                  onClick={() => openLock(record, Date.now())}
                                >
                                  {pick('Lock', '锁定')}
                                </Button>
                              )}
                            {resource === 'user' &&
                              can('unlock') &&
                              canManageRecord(record) &&
                              Number(record.status) === 2 && (
                                <RecordOperationConfirmation
                                  label={text('system.user.unlock')}
                                  title={text('system.confirm.unlock', { name: recordName(record) })}
                                  onConfirm={() => void updateUserAction(record)}
                                />
                              )}
                            {resource === 'user' &&
                              canManageRecord(record) &&
                              (['reset-password', 'reset-totp'] as const).map(
                                (kind) =>
                                  can(kind) &&
                                  (kind !== 'reset-totp' || publicOptions?.totp_enabled) && (
                                    <Button
                                      key={kind}
                                      size='sm'
                                      variant='link'
                                      onClick={() => {
                                        setResetTarget({ record, kind });
                                        setResetValue('');
                                        setResetConfirm('');
                                      }}
                                    >
                                      {kind === 'reset-password'
                                        ? pick('Reset password', '重置密码')
                                        : pick('Reset authenticator', '重置验证器')}
                                    </Button>
                                  )
                              )}
                            {can('delete') && canDeleteRecord(record) && (
                              <RecordOperationConfirmation
                                danger
                                label={text('system.common.delete')}
                                title={text('system.confirm.delete', { name: recordName(record) })}
                                onConfirm={() => confirmDelete([record.id])}
                              />
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <ResultPagination
              page={page}
              size={size}
              total={total}
              onPage={setPage}
              onSize={(value) => {
                setSize(value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>

      <Dialog
        open={!!deletion}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletion(undefined);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogTitle>
            {deletion?.control === 'delete' && deletion.ids.length
              ? text('system.confirm.delete', {
                  name: recordName(records.find((record) => record.id === deletion.ids[0]) ?? { id: deletion.ids[0] })
                })
              : text('system.confirm.deleteSelected', { count: deletion?.ids.length ?? 0 })}
          </DialogTitle>
          <DialogFooter>
            <Button variant='outline' disabled={deleting} onClick={() => setDeletion(undefined)}>
              {pick('Cancel', '取消')}
            </Button>
            <Button
              variant='destructive'
              disabled={deleting}
              onClick={() => {
                if (deletion) void confirmDelete(deletion.ids, deletion.control);
              }}
            >
              {pick('OK', '确定')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!resetTarget}
        onOpenChange={(open) => {
          if (!open && !resetBusy) {
            setResetTarget(undefined);
            setResetValue('');
            setResetConfirm('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {resetTarget?.kind === 'reset-password'
                ? pick('Reset password', '重置密码')
                : pick('Reset authenticator', '重置验证器')}
            </DialogTitle>
          </DialogHeader>
          <p className='break-all'>{String(resetTarget?.record.username ?? '')}</p>
          <form
            className='grid gap-3'
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                !resetTarget ||
                resetBusy ||
                !canNow(resetTarget.kind) ||
                !canManageRecord(resetTarget.record, latestUser.current)
              )
                return;
              if (
                resetTarget.kind === 'reset-password' &&
                (!resetValue.trim() || resetValue.trim() !== resetConfirm.trim())
              ) {
                toast.error(pick('Enter and confirm the new password', '请输入并确认新密码'));
                return;
              }
              setResetBusy(true);
              try {
                if (resetTarget.kind === 'reset-password')
                  await resetAccountPassword(resetTarget.record.id, resetValue);
                else await resetAuthenticator(resetTarget.record.id);
                setResetTarget(undefined);
                setResetValue('');
                setResetConfirm('');
                await load();
              } catch (err) {
                toast.error((err as Error).message);
              } finally {
                setResetBusy(false);
              }
            }}
          >
            {resetTarget?.kind === 'reset-password' && (
              <>
                <Label htmlFor='admin-password'>{pick('New password', '新密码')}</Label>
                <Input
                  id='admin-password'
                  type='password'
                  required
                  autoComplete='new-password'
                  value={resetValue}
                  onChange={(e) => setResetValue(e.target.value)}
                />
                <Label htmlFor='admin-confirm'>{pick('Confirm new password', '确认新密码')}</Label>
                <Input
                  id='admin-confirm'
                  type='password'
                  required
                  autoComplete='new-password'
                  value={resetConfirm}
                  onChange={(e) => setResetConfirm(e.target.value)}
                />
              </>
            )}
            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                disabled={resetBusy}
                onClick={() => {
                  setResetTarget(undefined);
                  setResetValue('');
                  setResetConfirm('');
                }}
              >
                {pick('Cancel', '取消')}
              </Button>
              <Button type='submit' disabled={resetBusy}>
                {resetTarget?.kind === 'reset-password'
                  ? pick('Confirm reset', '确认重置')
                  : pick('OK', '确定')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <RecordDetail
        resource={resource}
        entity={entity}
        record={can('view-detail') ? detailRecord : undefined}
        focusField={detailFocus}
        resetAuthenticator={
          resource === 'user' && publicOptions?.totp_enabled && can('reset-totp')
            ? {
                label: pick('Reset authenticator', '重置验证器'),
                run: (record) =>
                  setResetTarget({ kind: 'reset-totp', record: record as SystemRecord })
              }
            : undefined
        }
        onClose={() => {
          setDetailFocus(undefined);
          setDetailRecord(undefined);
        }}
        onEdit={can('update') ? (record) => openEditor(record as SystemRecord) : undefined}
        canEdit={(record) => canManageRecord(record as SystemRecord)}
        renderValue={(key, value, record) =>
          displayValue(key, value, record as SystemRecord, locale, timezone)
        }
      />
      <AdminDrawer
        wide={['action', 'role', 'user', 'user-group'].includes(resource)}
        open={open}
        title={`${editing ? pick('Edit', '编辑') : pick('Create', '新增')} — ${localize(config.title, locale)}`}
        recordContext={{
          entity,
          id: editing?.id,
          mode: editing ? 'edit' : 'create',
          busy: saving,
          actionWord: resource === 'action' && editing ? String(editing.word ?? '') : undefined,
          width: ['action', 'role', 'user', 'user-group'].includes(resource)
            ? 1000
            : resource === 'dictionary'
              ? 720
              : 600
        }}
        onClose={() => closeEditor()}
        footer={
          <DialogFooter className='w-full sm:justify-between'>
            <Button
              type='button'
              variant='outline'
              disabled={saving}
              onClick={() => closeEditor(true)}
            >
              {editing ? text('system-editor.cancelEdit') : pick('Cancel', '取消')}
            </Button>
            {open && editorHasChanges() && (
              <span className='self-center text-xs text-muted-foreground sm:ms-auto'>
                {text('system-editor.unsaved')}
              </span>
            )}
            {can(editing ? 'update' : 'create') && (
              <Button
                data-testid='management-save'
                type='submit'
                form='management-editor-form'
                disabled={saving}
                aria-busy={saving}
              >
                {editing ? <Icons.check /> : <Icons.add />}
                {saving
                  ? pick('Saving…', '保存中…')
                  : editing
                    ? pick('Save', '保存')
                    : pick(`Create ${entity}`, `新增${entity}`)}
              </Button>
            )}
          </DialogFooter>
        }
      >
        <form
          data-testid='management-editor'
          id='management-editor-form'
          className='space-y-4'
          noValidate
          onSubmit={submit}
        >
          {resource === 'action' ? (
            <ActionEditor
              key={editing?.id ?? 'create'}
              editExisting={can('update') ? (id) => void openEditor({ id }) : undefined}
              values={values}
              issue={fieldErrors.word}
              recordId={editing?.id}
              onChange={(changes) => setValues((old) => ({ ...old, ...changes }))}
              onValidity={setPermissionProblem}
            />
          ) : (
            editorFields.map((field) =>
              field.type === 'action-select' &&
              !auth.user?.permission.menus.includes('/system/action') ? (
                <p className='text-sm text-muted-foreground' key={field.key}>
                  {pick(
                    'Assigning permissions requires read access to permission management.',
                    '分配权限需要权限管理的读取权限。'
                  )}
                </p>
              ) : field.type === 'action-select' ? (
                <PermissionAssignment
                  key={field.key}
                  codes={Array.isArray(values.action_codes) ? values.action_codes.map(String) : []}
                  onChange={setBindings}
                  onValidity={setPermissionProblem}
                />
              ) : field.key === 'user_ids' && editing && resource === 'user-group' ? (
                <GroupMemberEditor
                  key={field.key}
                  record={editing}
                  disabled={saving}
                  added={memberAdded}
                  removed={memberRemoved}
                  onChange={(added, removed) => {
                    const members = groupMemberAccess(latestUser.current);
                    if (members.add) setMemberAdded(added);
                    if (members.remove) setMemberRemoved(removed);
                  }}
                />
              ) : (
                <FieldEditor
                  key={field.key}
                  field={{ ...field, label: localize(field.label, locale) }}
                  value={values[field.key]}
                  seed={editing}
                  associationAllowed={
                    resource === 'user-group' && field.type === 'user-select'
                      ? !!canAssign && can(editing ? 'update' : 'create')
                      : undefined
                  }
                  required={Boolean(field.required || (!editing && field.key === 'password'))}
                  error={fieldErrors[field.key]}
                  onChange={(value) => {
                    setValues((old) => ({ ...old, [field.key]: value }));
                    setFieldErrors((old) => {
                      const next = { ...old };
                      delete next[field.key];
                      return next;
                    });
                  }}
                />
              )
            )
          )}
          {formError && (
            <p role='alert' className='text-sm text-destructive'>
              {formError}
            </p>
          )}
          {fieldErrors.action_codes && (
            <p role='alert' className='text-destructive'>
              {fieldErrors.action_codes}
            </p>
          )}
        </form>
      </AdminDrawer>
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{text('system-editor.discardTitle')}</DialogTitle>
            <DialogDescription>{text('system-editor.unsaved')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setDiscardOpen(false)}>{text('system-editor.continue')}</Button>
            <Button
              variant='destructive'
              onClick={() => {
                setDiscardOpen(false);
                finishClosingEditor();
              }}
            >
              {text('system-editor.discard')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(reviewUser)}
        onOpenChange={(next) => {
          if (!next) setReviewUser(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pick('Review Registration', '注册审核')} — {String(reviewUser?.username ?? '')}
            </DialogTitle>
            <DialogDescription>
              {pick(
                'Approve the account or retain pending status with a rejection reason.',
                '通过账号，或填写原因后驳回并保持待审核状态。'
              )}
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-4'>
            <div className='grid grid-cols-2 gap-2'>
              <Button
                type='button'
                variant={reviewDecision === 'approve' ? 'default' : 'outline'}
                onClick={() => setReviewDecision('approve')}
              >
                {pick('Approve', '通过')}
              </Button>
              <Button
                type='button'
                variant={reviewDecision === 'reject' ? 'destructive' : 'outline'}
                onClick={() => setReviewDecision('reject')}
              >
                {pick('Reject', '拒绝')}
              </Button>
            </div>
            {reviewDecision === 'reject' && (
              <div className='space-y-2'>
                <Label htmlFor='review-reason'>{pick('Reason', '原因')}</Label>
                <Textarea
                  id='review-reason'
                  value={reviewReason}
                  onChange={(event) => setReviewReason(event.target.value)}
                  placeholder={pick(
                    'Enter the registration rejection reason',
                    '请输入注册驳回原因'
                  )}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setReviewUser(undefined)}>
              {pick('Cancel', '取消')}
            </Button>
            <Button
              type='button'
              disabled={reviewSaving || !can('approve')}
              onClick={() => void submitReview()}
            >
              {reviewSaving ? pick('Saving…', '保存中…') : pick('Confirm', '确认')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(lockUser)}
        onOpenChange={(next) => {
          if (!next) setLockUser(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pick('Lock User', '锁定用户')} — {String(lockUser?.username ?? '')}
            </DialogTitle>
            <DialogDescription>
              {pick('Choose a timed or permanent lock.', '选择定时锁定或永久锁定。')}
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-4'>
            <div className='grid grid-cols-2 gap-2'>
              <Button
                type='button'
                variant={lockMode === 'until' ? 'default' : 'outline'}
                onClick={() => setLockMode('until')}
              >
                {pick('Until a specific time', '至指定时间')}
              </Button>
              <Button
                type='button'
                variant={lockMode === 'permanent' ? 'default' : 'outline'}
                onClick={() => setLockMode('permanent')}
              >
                {pick('Permanent', '永久')}
              </Button>
            </div>
            {lockMode === 'until' && (
              <div className='space-y-2'>
                <Label htmlFor='lock-until'>{pick('Locked Until', '锁定截止时间')}</Label>
                <Input
                  id='lock-until'
                  step={1}
                  type='datetime-local'
                  value={lockUntil}
                  min={minimumLockTime}
                  onChange={(event) => setLockUntil(event.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={() => setLockUser(undefined)}>
              {pick('Cancel', '取消')}
            </Button>
            <Button
              type='button'
              disabled={lockSaving || !can('lock')}
              onClick={() => void submitLock(Date.now())}
            >
              {lockSaving ? pick('Saving…', '保存中…') : pick('Lock', '锁定')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query) return text;
  const index = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className='bg-transparent font-semibold text-red-500'>
        {text.slice(index, index + query.length)}
      </mark>
      {text.slice(index + query.length)}
    </>
  );
}

function FilterTextInput({
  canQuery,
  resource,
  field,
  value,
  history,
  onCommit,
  onChange,
  onRemoveHistory
}: {
  canQuery: boolean;
  resource: ResourceKind;
  field: FieldConfig;
  value: string;
  history: string[];
  onCommit: () => void;
  onChange: (value: string) => void;
  onRemoveHistory: (value: string) => void;
}) {
  const [backend, setBackend] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the local view with its remote query or controlled preference.
    setBackend([]);
    if (!canQuery || !value.trim())
      return () => {
        active = false;
      };
    const timer = setTimeout(async () => {
      try {
        const suggestionResource: ResourceKind = field.key === 'action_code' ? 'action' : resource;
        const suggestionKey = field.key === 'action_code' ? 'code' : field.key;
        const result = await listRecords(suggestionResource, {
          p: 1,
          s: 10,
          f: suggestionKey,
          [suggestionKey]: value.trim()
        });
        if (!active) return;
        setBackend([
          ...new Set(
            result.items
              .map((item) => item[suggestionKey])
              .filter(
                (item): item is string | number =>
                  typeof item === 'string' || typeof item === 'number'
              )
              .map(String)
          )
        ]);
      } catch {
        if (active) setBackend([]);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [field.key, resource, value, canQuery]);
  const { pick } = useLocale();
  const backendOptions = [...new Set(backend)].slice(0, 6);
  const historyOptions = [...new Set(history)];
  const multiple = field.type === 'multi-text';
  const tokens = multiple ? value.split(',') : [value];
  const current = tokens.pop() ?? '';
  const chips = tokens.filter(Boolean);
  const query = current.trim();
  function changeInput(text: string) {
    if (!multiple) {
      onChange(text);
      return;
    }
    const parts = text.split(/[,，\n]/);
    const tail = parts.pop() ?? '';
    const normalize = (item: string) =>
      field.key === 'code' ? item.trim().toUpperCase() : item.trim();
    onChange([...new Set([...chips, ...parts.map(normalize)].filter(Boolean)), tail].join(','));
  }

  const hasSuggestions = backendOptions.length > 0 || historyOptions.length > 0;
  const listId = React.useId();
  const [active, setActive] = React.useState(-1);
  const shown = canQuery && open && hasSuggestions;
  const items = [...backendOptions, ...historyOptions];
  return (
    <div
      className='relative'
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <div className='flex min-w-0 flex-wrap items-center gap-1'>
        {multiple &&
          chips.map((chip, index) => (
            <span
              key={chip}
              className='inline-flex max-w-full items-center gap-1 rounded bg-muted px-2 py-1 text-xs'
            >
              <span data-filter-token='' className='max-w-48 truncate' title={chip}>
                {chip}
              </span>
              <button
                type='button'
                aria-label={pick('Remove ' + chip, '移除 ' + chip)}
                onClick={() =>
                  onChange([...chips.filter((_, i) => i !== index), current].join(','))
                }
              >
                ×
              </button>
            </span>
          ))}
        <Input
          id={`filter-${field.key}`}
          role='combobox'
          aria-autocomplete='list'
          aria-expanded={shown}
          aria-controls={shown ? listId : undefined}
          aria-activedescendant={
            shown && active >= 0 && active < items.length
              ? listId +
                (active < backendOptions.length
                  ? '-b' + active
                  : '-h' + (active - backendOptions.length))
              : undefined
          }
          value={current}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            changeInput(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (multiple && event.key === 'Backspace' && !current && chips.length) {
              onChange([...chips.slice(0, -1), ''].join(','));
              return;
            }
            if (
              multiple &&
              (event.key === 'Tab' || event.key === 'Enter') &&
              current &&
              !items[active]
            )
              changeInput(current + ',');
            if (event.key === 'Tab') {
              setOpen(false);
              onCommit();
              return;
            }
            if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length) {
              event.preventDefault();
              setOpen(true);
              setActive((i) =>
                event.key === 'ArrowDown'
                  ? (i + 1) % items.length
                  : i <= 0
                    ? items.length - 1
                    : i - 1
              );
            } else if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              setActive(-1);
            } else if (event.key === 'Enter') {
              if (shown && items[active]) onChange(items[active]);
              setOpen(false);
              setActive(-1);
            }
          }}
          autoComplete='off'
          placeholder={
            field.type === 'multi-text'
              ? pick(
                  'Enter one or more values, separated by commas',
                  '输入一个或多个值，使用逗号分隔'
                )
              : pick('Enter ' + field.label, '请输入' + field.label)
          }
        />
        {multiple && !!value && (
          <button
            type='button'
            className='text-xs text-muted-foreground'
            aria-label={pick('Clear filter', '清空筛选')}
            onClick={() => onChange('')}
          >
            {pick('Clear', '清空')}
          </button>
        )}
      </div>
      {shown && (
        <div
          role='listbox'
          id={listId}
          aria-label={field.label}
          className='absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md'
        >
          {backendOptions.length > 0 && (
            <div>
              <div className='px-2 py-1.5 text-xs font-medium text-muted-foreground'>
                {pick('Backend results', '查询结果')}
              </div>
              {backendOptions.map((item) => (
                <button
                  type='button'
                  key={`backend-${item}`}
                  id={listId + '-b' + backendOptions.indexOf(item)}
                  role='option'
                  aria-selected={active === backendOptions.indexOf(item)}
                  className='flex w-full items-center rounded-md px-2 py-2 text-left text-sm hover:bg-accent aria-selected:bg-accent'
                  onClick={() => {
                    onChange(item);
                    setOpen(false);
                  }}
                >
                  <span className='truncate'>
                    <HighlightMatch text={item} query={query} />
                  </span>
                </button>
              ))}
            </div>
          )}
          {backendOptions.length > 0 && historyOptions.length > 0 && (
            <div className='my-1 border-t' />
          )}
          {historyOptions.length > 0 && (
            <div>
              <div className='px-2 py-1.5 text-xs font-medium text-muted-foreground'>
                {pick('History', '历史记录')}
              </div>
              {historyOptions.map((item) => (
                <div
                  key={`history-${item}`}
                  className='flex items-center rounded-md hover:bg-accent'
                >
                  <button
                    type='button'
                    role='option'
                    id={listId + '-h' + historyOptions.indexOf(item)}
                    aria-selected={active === backendOptions.length + historyOptions.indexOf(item)}
                    className='min-w-0 flex-1 px-2 py-2 text-left text-sm aria-selected:bg-accent'
                    onClick={() => {
                      onChange(item);
                      setOpen(false);
                    }}
                  >
                    <span className='block truncate'>
                      <HighlightMatch text={item} query={query} />
                    </span>
                  </button>
                  <button
                    type='button'
                    aria-label={pick(`Remove ${item} from history`, `从历史记录中移除“${item}”`)}
                    className='mr-1 shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground'
                    onClick={() => onRemoveHistory(item)}
                  >
                    <Icons.close className='size-3.5' />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MultiStatusFilter({
  id,
  value,
  onChange
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { pick } = useLocale();
  const selected = value.split(',').filter(Boolean);
  const options = [
    { value: '0', label: pick('Pending', '待审核') },
    { value: '1', label: pick('Active', '正常') },
    { value: '2', label: pick('Locked', '已锁定') }
  ];
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type='button'
            variant='outline'
            className='w-full justify-between font-normal'
            aria-label={pick('Status', '状态')}
          />
        }
      >
        <span className='truncate'>
          {selected.length
            ? options
                .filter((item) => selected.includes(item.value))
                .map((item) => item.label)
                .join(', ')
            : pick('All', '全部')}
        </span>
        <Icons.chevronDown />
      </PopoverTrigger>
      <PopoverContent align='start'>
        {options.map((option) => (
          <div className='flex items-center gap-2' key={option.value}>
            <Checkbox
              aria-label={option.label}
              checked={selected.includes(option.value)}
              onCheckedChange={(checked) =>
                onChange(
                  (checked
                    ? [...selected, option.value]
                    : selected.filter((item) => item !== option.value)
                  ).join(',')
                )
              }
            />
            {option.label}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function FieldEditor({
  field,
  value,
  required,
  error,
  onChange,
  seed,
  associationAllowed
}: {
  seed?: SystemRecord;
  associationAllowed?: boolean;
  field: FieldConfig;
  value: unknown;
  required: boolean;
  error?: string;
  onChange: (value: unknown) => void;
}) {
  const { pick } = useLocale();
  const label = (
    <Label htmlFor={field.key}>
      {field.label}
      {required && (
        <span aria-hidden='true' className='ml-1 text-destructive'>
          *
        </span>
      )}
    </Label>
  );
  const errorMessage = error && (
    <p id={`${field.key}-error`} role='alert' className='text-xs text-destructive'>
      {error}
    </p>
  );
  if (field.type === 'boolean')
    return (
      <div className='space-y-1'>
        <div className='flex items-center justify-between gap-3 rounded-md border p-3'>
          {label}
          <Switch
            id={field.key}
            checked={value === true || value === 'true'}
            onCheckedChange={onChange}
          />
        </div>
        {errorMessage}
      </div>
    );
  if (field.type === 'status' || field.type === 'category')
    return (
      <div className='space-y-2'>
        {label}
        <StyledSelect
          id={field.key}
          value={String(value)}
          onChange={onChange}
          options={
            field.type === 'status'
              ? [
                  { value: '0', label: pick('Pending', '待审核') },
                  { value: '1', label: pick('Active', '正常') },
                  { value: '2', label: pick('Locked', '已锁定') }
                ]
              : [
                  { value: '0', label: pick('Permission', '权限') },
                  { value: '1', label: 'JWT' }
                ]
          }
        />
        {errorMessage}
      </div>
    );
  if (field.type === 'action-select' || field.type === 'user-select')
    return (
      <div className='space-y-2'>
        {label}
        <AssociationEditor
          resource={field.type === 'action-select' ? 'action' : 'user'}
          inline={field.type === 'user-select'}
          browseAllowed={associationAllowed}
          value={Array.isArray(value) ? (value as Array<string | number>) : []}
          seed={
            ((field.type === 'action-select' ? seed?.actions : seed?.users) as AdminRecord[]) ?? []
          }
          onChange={onChange}
        />
        {errorMessage}
      </div>
    );
  if (field.type === 'role-select')
    return (
      <div>
        <RelationPicker
          field={field}
          resource='role'
          initialOptions={
            seed?.role
              ? [
                  {
                    value: Number((seed.role as Record<string, unknown>).id),
                    label: `${String((seed.role as Record<string, unknown>).name)} · ${String((seed.role as Record<string, unknown>).word)}`
                  }
                ]
              : []
          }
          value={typeof value === 'number' ? value : Number(value || 0)}
          onChange={onChange}
        />
        {errorMessage}
      </div>
    );
  const multiline =
    field.type === 'textarea' ||
    field.type === 'json' ||
    field.type === 'csv' ||
    field.type === 'number-csv';
  return (
    <div className='space-y-2'>
      {label}
      {multiline ? (
        <Textarea
          id={field.key}
          rows={field.type === 'json' ? 8 : 3}
          className={
            field.type === 'json'
              ? 'h-56 min-h-40 max-h-72 resize-y overflow-auto whitespace-pre font-mono [field-sizing:fixed]'
              : undefined
          }
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${field.key}-error` : undefined}
          placeholder={field.placeholder}
        />
      ) : (
        <Input
          id={field.key}
          type={
            field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'
          }
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${field.key}-error` : undefined}
          placeholder={field.placeholder}
        />
      )}
      {errorMessage}
    </div>
  );
}
