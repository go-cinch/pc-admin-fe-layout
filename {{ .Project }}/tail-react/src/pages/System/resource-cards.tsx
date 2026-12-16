"use client";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BoxIcon, FileIcon, GroupIcon, KeyIcon, ShieldIcon, UserIcon } from "@/icons";
import {
  ACheck,
  useAdminText,
  useAdminTimezone,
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
const gridClass = "grid items-stretch gap-4 p-5 md:grid-cols-2 xl:grid-cols-5";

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
        {[1, 2, 3, 4, 5].map((id) => (
          <div
            key={id}
            className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 ${cardHeight}`}
          >
            <div className="flex-1 p-4">
              <div className="flex items-start gap-2">
                <div className="size-10 shrink-0 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                  <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-3 w-1/2 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
                <div className="size-5 shrink-0 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="mt-5 space-y-2.5">
                <div className="h-4 w-2/3 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="flex flex-wrap gap-1.5">
                  <div className="h-6 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-6 w-20 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-6 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
                {resource === "dictionary" && (
                  <div className="h-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                )}
              </div>
            </div>
            <div className="shrink-0 space-y-2 border-t border-gray-200 px-4 py-3 dark:border-gray-700">
              <div className="flex justify-between gap-2">
                <div className="h-3 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-3 w-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="flex justify-between gap-2">
                <div className="h-3 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-3 w-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <div className="h-3.5 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-3.5 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            </div>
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
      className={gridClass}
    >
      {records.map((record) => (
        <article
          aria-label={recordName(record)}
          className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90 ${cardHeight} ${selected.includes(record.id) ? "ring-2 ring-brand-500" : ""}`}
          data-testid={`management-card-${record.id}`}
          key={record.id}
        >
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-4">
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
            <div className="mt-3 min-h-20 space-y-2 text-sm break-words">
              {resource === "dictionary" && (
                <>
                  {renderValue("enabled", record.enabled, record)}
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {String(record.description || text("system-cards.noDescription"))}
                  </p>
                  <div className="flex items-center gap-2 text-xs opacity-70">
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
                  {(() => {
                    const formattedJson =
                      record.value === undefined
                        ? ""
                        : (JSON.stringify(record.value, null, 2) ?? "");
                    return (
                      <div className="relative">
                        <pre
                          tabIndex={0}
                          className="min-h-32 max-h-32 overflow-x-hidden overflow-y-auto rounded border border-gray-200 p-3 pb-4 text-xs break-all whitespace-pre-wrap dark:border-gray-700"
                        >
                          {formattedJson || "—"}
                        </pre>
                        {formattedJson.split("\n").length > 6 && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-px bottom-px h-6 rounded-b bg-gradient-to-t from-white via-white/80 to-transparent dark:from-gray-900 dark:via-gray-900/80"
                          />
                        )}
                      </div>
                    );
                  })()}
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
                    {permissionSummaries(record).slice(0, 3).map((action) => {
                      const label = String(action.name || t(`actions.${action.code}`, { defaultValue: String(action.code) }));
                      return (
                        <span
                          key={String(action.code)}
                          title={label}
                          className="max-w-full truncate rounded border border-brand-200 px-2 py-1 text-xs text-brand-600 dark:border-brand-500/30 dark:text-brand-300"
                        >
                          {label}
                        </span>
                      );
                    })}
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
                      .map((group) => {
                        const groupLabel = group
                          ? String(t(`groups.${group}`, { defaultValue: group }))
                          : text("system-insights.ungrouped");
                        return (
                          <span
                            title={groupLabel}
                            className="max-w-full truncate rounded border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                            key={group}
                          >
                            {groupLabel}
                          </span>
                        );
                      })}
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
                      .map((member) => {
                        const memberLabel = recordName(member);
                        return (
                          <span
                            key={member.id}
                            title={memberLabel}
                            className="max-w-full truncate rounded border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                          >
                            {memberLabel}
                          </span>
                        );
                      })}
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
                <button className="text-error-600 hover:underline dark:text-error-400" onClick={() => onDelete(record.id)} type="button">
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
