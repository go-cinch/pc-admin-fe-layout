"use client";
import PermissionEditor from "./PermissionEditor";
import { type ActionConfig, type UserPermissionSource } from "@/api/system";
import { PencilIcon } from "@/icons";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { scrollPaginationToTop } from "@/utils/scrollToTop";
import SimpleSelect from "./SimpleSelect";
import {
  AButton,
  AdminDrawer,
  useAdminText,
  useAdminTimezone,
  mutedClass,
} from "./admin-ui";
import { getAdminRecord, getGroupMembers } from "@/utils/admin/service";
import {
  type AdminRecord,
  type AdminResource,
  recordName,
  countMembers,
  permissionRecords,
  adminDate,
} from "@/utils/admin/model";
export default function RecordDetail({
  resource,
  entity,
  record,
  onClose,
  onEdit,
  canEditRecord,
  actions,
  renderValue,
  canViewMembers = true,
}: {
  resource: AdminResource;
  entity: string;
  canViewMembers?: boolean;
  record?: AdminRecord;
  onClose: () => void;
  onEdit?: (record: AdminRecord) => void;
  canEditRecord?: (record: AdminRecord) => boolean;
  actions?: (record: AdminRecord) => ReactNode;
  renderValue: (key: string, value: unknown, record: AdminRecord) => ReactNode;
}) {
  const text = useAdminText();
  const timezone = useAdminTimezone();
  const [data, setData] = useState<AdminRecord>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(record);
    if (!record) return;
    setLoading(true);
    setError(false);
    getAdminRecord(resource, record.id)
      .then((value) => {
        if (active) setData(value);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [record, resource, retry]);
  return (
    <AdminDrawer
      open={!!record}
      title={text("system-editor.detailTitle", { entity })}
      recordHeading={{ entity, id: record?.id, compact: resource === "dictionary" }}
      onClose={onClose}
      footer={
        <>
          <AButton onClick={onClose}>{text("system-cards.backToList")}</AButton>
          {data && !loading && !error && actions?.(data)}
          {data && onEdit && (canEditRecord?.(data) ?? true) && (
            <AButton active disabled={loading || error} onClick={() => onEdit(data)}>
              <PencilIcon aria-hidden="true" className="size-4" />
              {text("system.common.edit")}
            </AButton>
          )}
        </>
      }
    >
      {loading ? (
        <div aria-busy="true" className="space-y-5">
          <div className="h-5 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div
                key={item}
                className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
              >
                <div className="h-3.5 w-20 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-5 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <div className="h-4 w-32 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          </div>
        </div>
      ) : error ? (
        <div role="alert">
          {text("system-cards.loadError")}
          <AButton onClick={() => setRetry((value) => value + 1)}>
            {text("system-cards.retry")}
          </AButton>
        </div>
      ) : (
        data && (
          <div className="space-y-5" data-testid="record-detail">
            <div>
              <h3 className="font-semibold">{text("system-editor.basic")}</h3>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              {Object.entries(data)
                .filter(
                  ([key]) =>
                    ![
                      "id",
                      "actions",
                      "action_codes",
                      "users",
                      "member_count",
                      "member_preview",
                      "permission_sources",
                      "role_summary",
                      "config",
                      "names",
                      "manageable",
                    ].includes(key),
                )
                .map(([key, value]) => (
                  <div
                    key={key}
                    className="min-w-0 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                  >
                    <dt className={mutedClass}>{text(fieldKey(key))}</dt>
                    <dd className="mt-2 break-words">
                      {key.endsWith("_at") ? (
                        <span className="whitespace-nowrap tabular-nums">{adminDate(value, timezone)}</span>
                      ) : ["value", "metadata"].includes(key) ? (
                        <pre
                          aria-label={text(fieldKey(key))}
                          tabIndex={0}
                          className="max-h-64 overflow-auto rounded border p-3 text-xs break-words whitespace-pre-wrap"
                        >
                          {JSON.stringify(value, null, 2)}
                        </pre>
                      ) : (
                        renderValue(key, value, data)
                      )}
                    </dd>
                  </div>
                ))}
            </dl>
            {resource === "action" && <PermissionEditor key={`action-${data.id}`} readOnly definition config={data.config as ActionConfig} onChange={() => {}} />}
            {["role", "user", "user-group"].includes(resource) && (
              <PermissionPreview record={data} />
            )}
            {resource === "user-group" && canViewMembers && (
              <MemberList id={data.id} count={countMembers(data)} />
            )}
            <details>
              <summary className="cursor-pointer">
                {text("system-cards.rawRecord")}
              </summary>
              <pre aria-label={text("system-cards.rawRecord")} className="mt-3 max-h-64 overflow-auto rounded border border-gray-200 p-3 text-xs break-words whitespace-pre-wrap dark:border-gray-700">
                {JSON.stringify(data, null, 2)}
              </pre>
            </details>
          </div>
        )
      )}
    </AdminDrawer>
  );
}
const fields: Record<string, string> = {
  username: "username",
  code: "code",
  name: "name",
  word: "word",
  group: "group",
  key: "dictionaryKey",
  value: "dictionaryValue",
  enabled: "enabled",
  description: "description",
  resource: "resourceRules",
  menu: "menuPaths",
  button: "buttonPermission",
  status: "status",
  metadata: "metadata",
  created_at: "createdAt",
  updated_at: "updatedAt",
  role: "role",
  role_id: "role",
};
function fieldKey(key: string) {
  return key === "login_count"
    ? "system-cards.loginCount"
    : key === "last_logged_in_at"
      ? "system-cards.lastLogin"
      : key === "wrong"
        ? "system-cards.failedLoginCount"
        : `system.fields.${fields[key] ?? key}`;
}
export function PermissionPreview({ record }: { record: AdminRecord }) {
  const { t } = useTranslation();
  const [source, setSource] = useState('merged');
  const sources = Array.isArray(record.permission_sources) ? record.permission_sources as UserPermissionSource[] : [];
  const actions = permissionRecords(record);
  const visibleSources = sources.filter(item => source === 'merged' || item.kind === source);
  const codes = sources.length ? visibleSources.flatMap(item => item.action_codes ?? []) : (Array.isArray(record.action_codes) ? record.action_codes as string[] : []);
  const chosen = source === 'merged' ? (sources.length ? sources.flatMap(source => source.actions ?? []) : actions) : (source === 'direct' && !sources.length ? actions : sources.filter(item => item.kind === source).flatMap(source => source.actions ?? []));
  return <section className="space-y-4" aria-label={t('catalogUI.details')}>
    <h3 className="font-semibold">{t('catalogUI.details')}</h3>
    {(sources.length > 0 || 'username' in record) && <div data-testid="permission-source-filter" className="flex flex-wrap gap-2">{['direct','role','group','merged'].map(key => <AButton testId={`permission-source-${key}`} key={key} active={source === key} onClick={() => setSource(key)}>{t(`catalogUI.${key}`)}</AButton>)}</div>}
    {['role','group'].includes(source) && visibleSources.length > 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{visibleSources.map(item => item.name).join(' · ')}</p>}
    <PermissionEditor key={`${record.id}-${source}`} codes={codes} readOnly actions={chosen.map(action => ({code: String(action.code),word:String(action.word),config:action.config as ActionConfig | undefined}))} onChange={() => {}} />
  </section>;
}
export function MemberList({
  id,
  count,
  removed = [],
  onRemove,
}: {
  id: number;
  count: number;
  removed?: number[];
  onRemove?: (member: AdminRecord) => void;
}) {
  const { t } = useTranslation();
  const text = useAdminText();
  const sectionRef = useRef<HTMLElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<AdminRecord[]>([]);
  const [total, setTotal] = useState(count);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      getGroupMembers(id, { p: page, s: pageSize, q: query.trim() })
        .then((value) => {
          if (active) {
            setRows(value.items);
            setTotal(value.t);
          }
        })
        .catch(() => {
          if (active) setError(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, page, pageSize, query, retry]);
  const changePage = (nextPage: number, nextSize = pageSize) => {
    setPage(nextPage);
    setPageSize(nextSize);
    scrollPaginationToTop(sectionRef.current);
  };
  return (
    <section
      ref={sectionRef}
      aria-label={text("system-editor.members")}
      className="space-y-3"
      data-testid="group-members"
    >
      <h3 className="font-semibold">
        {text("system-members.count", { count: total })}
      </h3>
      <input
        className="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3.5 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
        aria-label={text("system-editor.searchMember")}
        placeholder={text("system-editor.searchMember")}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(1);
        }}
      />
      {error ? (
        <div role="alert">
          {text("system-cards.loadError")}
          <AButton onClick={() => setRetry((value) => value + 1)}>
            {text("system-cards.retry")}
          </AButton>
        </div>
      ) : (
        <div aria-busy={loading} className="min-h-24 space-y-2">
          {loading && !rows.length
            ? [1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                >
                  <div className="h-4 w-44 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-7 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
              ))
            : rows.map((member) => (
            <article
              key={member.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
            >
              <span
                className={
                  removed.includes(member.id) ? "line-through opacity-50" : ""
                }
              >
                <strong>{recordName(member)}</strong> · {String(member.code ?? "")}
              </span>
              {onRemove && (
                <AButton
                  ariaLabel={text(
                    removed.includes(member.id)
                      ? "system-editor.undo"
                      : "system-editor.removeItem",
                    { name: recordName(member) },
                  )}
                  onClick={() => onRemove(member)}
                >
                  {text(
                    removed.includes(member.id)
                      ? "system-editor.undo"
                      : "system-members.remove",
                  )}
                </AButton>
              )}
            </article>
          ))}
          {!loading && !rows.length && <p>{text("system-cards.noMembers")}</p>}
        </div>
      )}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
            {t("table.total", { count: total })}
          </span>
          <div className="flex items-center gap-2">
            <SimpleSelect
              ariaLabel={t("table.pageSize")}
              className="w-24"
              compact
              value={pageSize}
              onChange={(v) => changePage(1, Number(v))}
              options={[10, 20, 50, 100].map((size) => ({
                value: size,
                label: `${size} / ${t("table.page")}`,
              }))}
            />
            <AButton
              disabled={loading || page === 1}
              onClick={() => changePage(page - 1)}
            >
              {text("system.common.previous")}
            </AButton>
            <span className="text-xs tabular-nums">
              {page} / {Math.max(1, Math.ceil(total / pageSize))}
            </span>
            <AButton
              disabled={loading || page * pageSize >= total}
              onClick={() => changePage(page + 1)}
            >
              {text("system.common.next")}
            </AButton>
          </div>
        </div>
      )}
    </section>
  );
}
