"use client";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BoxIcon, FileIcon, GroupIcon, KeyIcon, ShieldIcon, UserIcon } from "@/icons";
import {
  ACheck,
  useAdminText,
  useAdminTimezone,
  panelClass,
  mutedClass,
} from "./admin-ui";
import {
  type AdminRecord,
  type AdminResource,
  recordName,
  adminJsonType,
  adminJsonStructure,
  countMembers,
  previewMembers,
  permissionSummaries,
  permissionCount,
  adminDate,
} from "@/utils/admin/model";

const resourceIcons = {
  action: KeyIcon,
  dictionary: FileIcon,
  role: ShieldIcon,
  user: UserIcon,
  "user-group": GroupIcon,
  whitelist: ShieldIcon,
};
const gridClass = "grid items-stretch gap-4 overflow-auto p-5 md:grid-cols-2 xl:grid-cols-5";

export default function ResourceCards({
  resource,
  records,
  loading,
  selected,
  onSelect,
  onDetail,
  onEdit,
  onDelete,
  renderValue,
  canSelectRecord = () => true,
  canEditRecord = () => true,
  canDeleteRecord = () => true,
}: {
  resource: AdminResource;
  records: AdminRecord[];
  loading: boolean;
  selected: number[];
  onSelect: (id: number) => void;
  onDetail?: (record: AdminRecord) => void;
  canSelectRecord?: (record: AdminRecord) => boolean;
  canEditRecord?: (record: AdminRecord) => boolean;
  canDeleteRecord?: (record: AdminRecord) => boolean;
  onEdit?: (record: AdminRecord) => void;
  onDelete?: (id: number) => void;
  renderValue: (key: string, value: unknown, record: AdminRecord) => ReactNode;
}) {
  const text = useAdminText();
  const timezone = useAdminTimezone();
  const { t } = useTranslation();
  const Icon = resourceIcons[resource];
  const cardHeight = resource === "dictionary" ? "h-108" : "h-85";
  if (loading)
    return (
      <div
        aria-busy="true"
        className={gridClass}
      >
        {[1, 2, 3, 4, 5, 6].map((id) => (
          <div key={id} className={`${panelClass} ${cardHeight}`}>
            <div className="h-5 w-1/2 animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
            <div className="mt-4 h-24 animate-pulse rounded bg-gray-100 dark:bg-gray-800" />
          </div>
        ))}
      </div>
    );
  if (!records.length) {
    return (
      <div className="grid min-h-48 place-content-center justify-items-center gap-2 text-gray-500 dark:text-gray-400">
        <BoxIcon aria-hidden="true" className="size-8" />
        <span>{text("system-insights.empty")}</span>
      </div>
    );
  }
  return (
    <div
      data-testid="resource-cards"
      className={`${gridClass} max-h-[clamp(22rem,52vh,39rem)]`}
    >
      {records.map((record) => (
        <article
          aria-label={recordName(record)}
          className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90 ${cardHeight} ${selected.includes(record.id) ? "ring-2 ring-brand-500" : ""}`}
          data-testid={`management-card-${record.id}`}
          key={record.id}
        >
          <div className="min-h-0 flex-1 overflow-auto p-5">
            <div className="flex items-start gap-2">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  className="text-start text-sm font-semibold wrap-anywhere hover:underline"
                  disabled={!onDetail} onClick={() => onDetail?.(record)}
                >
                  {recordName(record)}
                </button>
                <p className="text-xs wrap-anywhere text-gray-500 dark:text-gray-400">
                  {String(record.word ?? record.code ?? record.key ?? `#${record.id}`)}
                </p>
              </div>
              <ACheck
                label={text("system-cards.select", {
                  name: recordName(record),
                })}
                checked={selected.includes(record.id)}
                disabled={!canSelectRecord(record)}
                onChange={() => { if (canSelectRecord(record)) onSelect(record.id); }}
              />
            </div>
            <div className="my-4 min-h-20 space-y-2 text-sm break-words">
              {resource === "dictionary" && (
                <>
                  {renderValue("enabled", record.enabled, record)}
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {String(record.description || text("system-cards.noDescription"))}
                  </p>
                  <div className="flex gap-2 text-xs opacity-70">
                    <span className="rounded border px-2 py-1">
                      {text(`system-cards.types.${adminJsonType(record.value)}`)}
                    </span>
                    <span>
                      {text(
                        `system-cards.${adminJsonStructure(record.value).key}`,
                        { count: adminJsonStructure(record.value).count },
                      )}
                    </span>
                  </div>
                  <pre
                    tabIndex={0}
                    className="h-32 overflow-auto rounded border border-gray-200 p-3 text-xs break-words whitespace-pre-wrap dark:border-gray-700"
                  >
                    {JSON.stringify(record.value, null, 2)}
                  </pre>
                </>
              )}
              {resource === "whitelist" && (
                <>
                  {renderValue("category", record.category, record)}
                  {renderValue("resource", record.resource, record)}
                </>
              )}
              {resource === "action" &&
                ["resource", "menu", "button"].map((key) => (
                  <div key={key}>{renderValue(key, record[key], record)}</div>
                ))}
              {(resource === "role" ||
                resource === "user" ||
                resource === "user-group") && (
                <>
                  <p>
                    {text("system-cards.associatedPermissions")}:{" "}
                    {permissionCount(record)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1" data-testid="permission-summaries">
                    {permissionSummaries(record).slice(0, 3).map((action) => (
                      <span key={String(action.code)} className="rounded border border-brand-200 px-2 py-1 text-xs text-brand-600 dark:border-brand-500/30 dark:text-brand-300">
                        {String(action.name || t(`actions.${action.code}`, { defaultValue: String(action.code) }))}
                      </span>
                    ))}
                    {permissionCount(record) > 3 && <span className={mutedClass}>+{permissionCount(record) - 3}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      ...new Set(
                        permissionSummaries(record).map((action) =>
                          String(action.group),
                        ),
                      ),
                    ]
                      .slice(0, 4)
                      .map((group) => (
                        <span
                          className="rounded border px-2 py-1 text-xs"
                          key={group}
                        >
                          {group ? String(t(`groups.${group}`, { defaultValue: group })) : text("system-insights.ungrouped")}
                        </span>
                      ))}
                  </div>
                </>
              )}
              {resource === "user-group" && (
                <>
                  <p>
                    {text("system-members.count", {
                      count: countMembers(record),
                    })}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {previewMembers(record)
                      .slice(0, 5)
                      .map((member) => (
                        <span
                          key={member.id}
                          className="rounded border px-2 py-1 text-xs"
                        >
                          {recordName(member)}
                        </span>
                      ))}
                  </div>
                </>
              )}
              {resource === "user" && (
                <>
                  {renderValue("status", record.status, record)}
                  <p>
                    {text("system-cards.loginCount")}:{" "}
                    {Number(record.login_count ?? 0)}
                  </p>
                </>
              )}
            </div>
          </div>
          <footer className="shrink-0 border-t border-gray-200 px-4 py-3 dark:border-gray-700">
            <dl className="space-y-1 text-xs text-gray-500 dark:text-gray-400">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt>{text("system.fields.createdAt")}</dt>
                <dd className="ms-auto tabular-nums">{adminDate(record.created_at, timezone)}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt>{text("system.fields.updatedAt")}</dt>
                <dd className="ms-auto tabular-nums">{adminDate(record.updated_at, timezone)}</dd>
              </div>
            </dl>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs">
              {onDetail && (
                <button className="text-brand-500 hover:underline" onClick={() => onDetail(record)} type="button">
                  {text("system-cards.details")}
                </button>
              )}
              {onEdit && canEditRecord(record) && (
                <button className="hover:underline" onClick={() => onEdit(record)} type="button">
                  {text("system.common.edit")}
                </button>
              )}
              {onDelete && canDeleteRecord(record) && (
                <button className="text-error-500 hover:underline" onClick={() => onDelete(record.id)} type="button">
                  {text("system.common.delete")}
                </button>
              )}
            </div>
          </footer>
        </article>
      ))}
    </div>
  );
}
