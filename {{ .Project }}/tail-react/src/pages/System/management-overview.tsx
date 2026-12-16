"use client";
import { useStatisticsWarning } from "@/utils/admin/statistics-warning";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BoxIcon } from "@/icons";
import {
  AButton,
  useAdminText,
  useAdminTimezone,
  panelClass,
  mutedClass,
} from "./admin-ui";
import { getAdminSummary } from "@/utils/admin/service";
import SimpleSelect from "./SimpleSelect";
import { selectedGroupFilter } from "./components/action-group-model";
import {
  type AdminResource,
  type AdminSummary,
  type AdminQuery,
  type SummaryDay,
} from "@/utils/admin/model";
interface Props {
  resource: AdminResource;
  allowed: boolean;
  refreshKey: number;
  filters: AdminQuery;
  onFilter: (updates: AdminQuery) => void;
  onGroup: (id: number) => void;
}
export default function ManagementOverview({
  resource,
  allowed,
  refreshKey,
  filters,
  onFilter,
  onGroup,
}: Props) {
  const text = useAdminText();
  const { t } = useTranslation();
  const timezone = useAdminTimezone();
  const [days, setDays] = useState(14);
  const [summary, setSummary] = useState<AdminSummary>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const showWarning = useStatisticsWarning(error);
  useEffect(() => {
    let active = true;
    if (!allowed) return;
    setLoading(true);
    setError(false);
    getAdminSummary(
      resource,
      resource === "user" ? { days, time_zone: timezone } : {},
    )
      .then((value) => {
        if (active) setSummary(value);
      })
      .catch(() => {
        if (active) {
          setSummary(undefined);
          setError(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resource, allowed, refreshKey, days, timezone, retry]);
  if (!allowed) return null;
  const count = (key: string) => summary?.counts[key] ?? 0;
  function metric(
    label: string,
    value: number,
    key?: string,
    filter?: string | number | boolean,
  ) {
    if (resource === "action") {
      return (
        <div className="min-w-0 px-4 first:ps-0" key={label}>
          <span className={mutedClass}>{label}</span>
          <strong className="mt-2 block text-2xl tabular-nums">
            {loading ? (
              <span className="inline-block h-7 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            ) : error ? (
              "—"
            ) : (
              value.toLocaleString()
            )}
          </strong>
        </div>
      );
    }
    const pressed = key
      ? String(filters[key] ?? "") === String(filter ?? "")
      : false;
    return (
      <button
        type="button"
        key={label}
        disabled={loading || error || !key}
        aria-pressed={key ? pressed : undefined}
        className="min-w-0 rounded-lg border border-gray-200 p-4 text-start transition hover:bg-gray-50 disabled:cursor-default dark:border-gray-700 dark:hover:bg-gray-800"
        onClick={() => key && onFilter({ [key]: pressed ? undefined : filter })}
      >
        <span className={mutedClass}>{label}</span>
        <strong className="mt-2 block text-2xl tabular-nums">
          {loading ? (
            <span className="inline-block h-7 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          ) : error ? (
            "—"
          ) : (
            value.toLocaleString()
          )}
        </strong>
      </button>
    );
  }
  function selectDay(day: SummaryDay, login: boolean) {
    const key = login ? "last_logged_in" : "created";
    const otherKey = login ? "created" : "last_logged_in";
    const same = Number(filters[`${key}_from`]) === day.from;
    onFilter({
      [`${key}_from`]: same ? undefined : day.from,
      [`${key}_to`]: same ? undefined : day.to,
      [`${otherKey}_from`]: undefined,
      [`${otherKey}_to`]: undefined,
    });
  }
  const maxDay = Math.max(
    1,
    ...(summary?.trend.flatMap((day) => [
      day.count,
      day.recent_logged_in_users,
    ]) ?? []),
  );
  const statisticsWarning = showWarning && (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-lg border border-amber-500/40 p-3"
    >
      <span>{text("system-insights.overviewError")}</span>
      <AButton onClick={() => setRetry((value) => value + 1)}>
        {text("system-insights.retry")}
      </AButton>
    </div>
  );
  if (resource === "user") {
    const total = summary?.total ?? 0;
    const statusItems = [
      { key: "active", value: 1, color: "var(--color-success-500)" },
      { key: "pending", value: 0, color: "var(--color-warning-500)" },
      { key: "locked", value: 2, color: "var(--color-error-500)" },
    ];
    let statusStart = 0;
    const segments = statusItems.flatMap(({ key, color }) => {
      const percentage = total ? (count(key) / total) * 100 : 0;
      if (!percentage) return [];
      const start = statusStart;
      statusStart += percentage;
      return [`${color} ${start}% ${statusStart}%`];
    });
    const trend = summary?.trend ?? [];
    const series = [
      { key: "new", name: "newUsers", aria: "newUserDay", className: "bg-[var(--color-brand-chart,var(--color-brand-500))]" },
      { key: "login", name: "recentLoginUsers", aria: "recentLoginDay", className: "bg-[var(--color-brand-chart-secondary,#10b981)]" },
    ] as const;

    return (
      <section
        data-testid="management-overview"
        aria-label={text("system-insights.overview")}
        aria-busy={loading}
        className="grid gap-4 xl:grid-cols-[2fr_3fr]"
      >
        {statisticsWarning && <div className="col-span-full">{statisticsWarning}</div>}
        <section className={`${panelClass} flex min-h-80 min-w-0 flex-col`}>
          <h2 className="font-semibold">{text("system-insights.accountStatus")}</h2>
          <div className="flex flex-1 flex-wrap items-center gap-6 sm:flex-nowrap">
            <div
              className={`grid size-28 shrink-0 place-items-center rounded-full bg-gray-100 dark:bg-white/10 ${loading ? "motion-safe:animate-pulse" : ""}`}
              style={!loading && segments.length ? { backgroundImage: `conic-gradient(${segments.join(", ")})` } : undefined}
            >
              <div className="grid size-22 place-content-center rounded-full bg-white text-center dark:bg-gray-900">
                <strong className="text-2xl tabular-nums" data-testid="management-stat-total">
                  {loading ? (
                    <span className="inline-block h-6 w-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  ) : error ? (
                    "—"
                  ) : (
                    total.toLocaleString()
                  )}
                </strong>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {text("system-insights.userTotal")}
                </span>
              </div>
            </div>
            <div className="min-w-36 flex-1 space-y-1">
              {statusItems.map(({ key, value, color }) => {
                const label = text(`system.status.${key}`);
                const pressed = String(filters.status) === String(value);
                return (
                  <button
                    aria-label={text("system-insights.filterStatus", { status: label })}
                    aria-pressed={pressed}
                    className="grid w-full grid-cols-[auto_1fr_auto_3rem] items-center gap-2 rounded-md px-2 py-2 text-start text-sm hover:bg-gray-50 aria-pressed:bg-brand-50 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15"
                    data-testid={`management-status-${key}`}
                    disabled={loading || error}
                    key={key}
                    onClick={() => onFilter({ status: pressed ? undefined : value })}
                    type="button"
                  >
                    <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: color }} />
                    <span>{label}</span>
                    <strong className="tabular-nums" data-testid={`management-stat-${key}`}>
                      {loading ? (
                        <span className="inline-block h-4 w-8 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : error ? (
                        "—"
                      ) : (
                        count(key).toLocaleString()
                      )}
                    </strong>
                    <span className="text-end text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      {loading ? (
                        <span className="inline-block h-3.5 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : error ? (
                        "—"
                      ) : (
                        `${(total ? (count(key) / total) * 100 : 0).toFixed(1)}%`
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
        <section className={`${panelClass} min-h-80 min-w-0`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{text("system-insights.userTrend")}</h2>
            <SimpleSelect
              ariaLabel={text("system-insights.period")}
              className="w-28"
              compact
              disabled={loading}
              onChange={(value) => setDays(Number(value))}
              options={[14, 30].map((value) => ({
                value,
                label: text("system-insights.lastDays", { count: value }),
              }))}
              value={days}
            />
          </div>
          <div className="mb-3 grid grid-cols-2 divide-x divide-gray-200 dark:divide-gray-800">
            {series.map(({ key, name }, index) => (
              <div className={index > 0 ? "ps-4" : ""} key={key}>
                <strong
                  className="block text-2xl tabular-nums"
                  data-testid={key === "login" ? "management-stat-recent-logged-in-users" : "management-stat-new-users"}
                >
                  {loading ? (
                    <span className="inline-block h-7 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  ) : error ? (
                    "—"
                  ) : (key === "login"
                    ? count("recent_logged_in_users")
                    : trend.reduce((sum, day) => sum + day.count, 0)).toLocaleString()}
                </strong>
                <span className={mutedClass}>{text(`system-insights.${name}`)}</span>
              </div>
            ))}
          </div>
          <div className="mb-2 flex flex-wrap gap-3 text-xs text-gray-500 dark:text-gray-400">
            {series.map(({ key, name, className }) => (
              <span className="inline-flex items-center gap-1.5" key={key}>
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-sm ${className}`}
                  data-testid={key === "login" ? "management-legend-recent-logins" : "management-legend-new-users"}
                />
                {text(`system-insights.${name}`)}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <div aria-hidden="true" className="flex h-28 flex-col justify-between text-xs tabular-nums text-gray-500 dark:text-gray-400">
              <span>{loading ? "" : maxDay}</span>
              <span>0</span>
            </div>
            <div className="min-w-0 flex-1" data-testid="management-user-trend">
              {loading ? (
                <div className="min-h-36">
                  <div className="flex h-28 items-end gap-1.5 border-y border-gray-200 px-1 py-2 dark:border-gray-800">
                    {Array.from({ length: 14 }, (_, idx) => (
                      <div className="flex h-full flex-1 items-end gap-0.5" key={idx}>
                        <span
                          className="flex-1 rounded-t-sm bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                          style={{ height: `${25 + ((idx * 19) % 60)}%` }}
                        />
                        <span
                          className="flex-1 rounded-t-sm bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                          style={{ height: `${18 + ((idx * 29) % 55)}%` }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    {[1, 2, 3, 4, 5].map((item) => (
                      <span
                        key={item}
                        className="h-3 w-8 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="min-h-36">
                  <div className="flex h-28 border-y border-gray-200 dark:border-gray-800">
                    {trend.map((day) => (
                      <div
                        className={`flex min-w-0 flex-1 justify-center ${days === 30 ? "gap-px px-px" : "gap-1 px-0.5"}`}
                        key={day.date}
                      >
                        {series.map(({ key, aria, className }) => {
                          const login = key === "login";
                          const value = login ? day.recent_logged_in_users : day.count;
                          const label = text(`system-insights.${aria}`, { date: day.date, count: value });
                          const rangeKey = login ? "last_logged_in_from" : "created_from";
                          return (
                            <button
                              aria-label={label}
                              aria-pressed={Number(filters[rangeKey]) === day.from}
                              className="flex max-w-4 flex-1 items-end rounded-t-sm hover:bg-gray-50 aria-pressed:bg-brand-50 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15"
                              data-testid={`management-${login ? "login-" : ""}day-${day.date}`}
                              disabled={loading || error}
                              key={key}
                              onClick={() => selectDay(day, login)}
                              title={label}
                              type="button"
                            >
                              <span
                                aria-hidden="true"
                                className={`w-full rounded-t-sm ${className}`}
                                data-testid={`management-${key}-bar-${day.date}`}
                                style={{ height: value > 0 ? `${(value * 100) / maxDay}%` : 1 }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  {trend.length > 0 && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      {trend
                        .filter((_, index) => {
                          const step = days === 30 ? 6 : 3;
                          return (
                            index === 0 ||
                            index === trend.length - 1 ||
                            (index % step === 0 && trend.length - 1 - index >= Math.ceil(step / 2))
                          );
                        })
                        .map((day) => (
                          <span className="whitespace-nowrap" key={day.date}>
                            {day.date.slice(5)}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </section>
    );
  }
  if (resource === "role" || resource === "user-group") {
    const groupView = resource === "user-group";
    const rawGroups = summary?.groups ?? [];
    const groups = groupView
      ? rawGroups
      : (() => {
          const merged = new Map<string, typeof rawGroups[number]>();
          for (const g of rawGroups) {
            const label = g.name
              ? String(t(`groups.${g.name}`, { defaultValue: g.name }))
              : text("system-insights.ungrouped");
            const existing = merged.get(g.name || label);
            if (existing) {
              existing.count += g.count;
            } else {
              merged.set(g.name || label, { ...g });
            }
          }
          const list = [...merged.values()];
          const labelCounts = new Map<string, number>();
          for (const g of list) {
            const label = g.name
              ? String(t(`groups.${g.name}`, { defaultValue: g.name }))
              : text("system-insights.ungrouped");
            labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
          }
          return list.map((g) => {
            const baseLabel = g.name
              ? String(t(`groups.${g.name}`, { defaultValue: g.name }))
              : text("system-insights.ungrouped");
            const displayLabel =
              (labelCounts.get(baseLabel) ?? 0) > 1 && g.name
                ? `${baseLabel} (${g.name})`
                : baseLabel;
            return { ...g, displayLabel };
          });
        })();
    const maxMergedGroup = Math.max(1, ...groups.map((g) => g.count));
    const selectedGroups = selectedGroupFilter(filters.groups_all);
    const metrics = [
      { key: "total", label: groupView ? "groups" : "roles", value: summary?.total ?? 0, field: "has_permissions", filter: undefined },
      { key: "with-permissions", label: "withPermissions", value: count("with_permissions"), field: "has_permissions", filter: true },
      { key: "without-permissions", label: "withoutPermissions", value: count("without_permissions"), field: "has_permissions", filter: false },
    ];
    if (groupView) metrics.push({ key: "empty", label: "withoutMembers", value: count("empty_groups"), field: "has_members", filter: false });
    return (
      <section
        aria-busy={loading}
        aria-label={text("system-insights.overview")}
        className="grid gap-4 xl:grid-cols-[3fr_2fr]"
        data-testid="management-overview"
      >
        {statisticsWarning && <div className="col-span-full">{statisticsWarning}</div>}
        <section className={`${panelClass} flex min-h-64 min-w-0 flex-col`}>
          <h2 className="mb-4 font-semibold">
            {text(groupView ? "system-insights.membersByGroup" : "system-insights.roleDistribution")}
          </h2>
          {loading ? (
            <div className="grid max-h-48 auto-rows-max content-start gap-x-4 gap-y-2 lg:grid-cols-2" data-testid="management-group-distribution">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <div
                  key={item}
                  className="grid min-h-10 min-w-0 grid-cols-[minmax(6rem,1fr)_2fr_minmax(2rem,auto)] items-center gap-2 px-2"
                >
                  <span className="h-3.5 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <span className="h-2 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <span className="ms-auto h-3.5 w-6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
              ))}
            </div>
          ) : groups.length > 0 ? (
            <div className="grid max-h-48 auto-rows-max content-start gap-x-4 gap-y-1.5 overflow-x-hidden overflow-y-auto lg:grid-cols-2" data-testid="management-group-distribution">
              {groups.map(group => {
                const name = groupView
                  ? group.name
                  : "displayLabel" in group
                    ? String(group.displayLabel)
                    : group.name
                      ? t(`groups.${group.name}`, { defaultValue: group.name })
                      : text("system-insights.ungrouped");
                const selected = selectedGroups.includes(group.name);
                return (
                  <button
                    aria-label={groupView
                      ? text("system-insights.groupMembers", { name, count: group.count })
                      : text("system-insights.selectGroup", { name })}
                    aria-pressed={groupView ? undefined : selected}
                    className="grid min-h-10 min-w-0 grid-cols-[minmax(6rem,1fr)_2fr_minmax(2rem,auto)] items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-gray-50 aria-pressed:bg-brand-50 dark:hover:bg-white/5 dark:aria-pressed:bg-brand-500/15"
                    data-testid={groupView ? undefined : "management-role-group"}
                    disabled={loading || error}
                    key={group.id ?? group.name}
                    onClick={() => {
                      if (groupView) {
                        if (group.id) onGroup(group.id);
                        return;
                      }
                      const next = selected
                        ? selectedGroups.filter(value => value !== group.name)
                        : [...selectedGroups, group.name];
                      onFilter({ groups_all: next.length ? JSON.stringify(next) : undefined });
                    }}
                    type="button"
                  >
                    <span className="truncate" title={name}>{name}</span>
                    <span aria-hidden="true" className="h-1.5 overflow-hidden rounded bg-gray-100 dark:bg-white/10">
                      <span className="block h-full rounded bg-[var(--color-brand-chart,var(--color-brand-500))]" style={{ width: `${(group.count * 100) / maxMergedGroup}%` }} />
                    </span>
                    <strong className="text-end tabular-nums">{group.count.toLocaleString()}</strong>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid flex-1 place-content-center justify-items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <BoxIcon aria-hidden="true" className="size-8" />
              {text("system-insights.noSummary")}
            </div>
          )}
        </section>
        <section className={`${panelClass} min-h-64 min-w-0`}>
          <h2 className="mb-4 font-semibold">
            {text(groupView ? "system-insights.groupOverview" : "system-insights.roleOverview")}
          </h2>
          <div className={`grid divide-x divide-gray-200 dark:divide-gray-700 ${groupView ? "grid-cols-4" : "grid-cols-3"}`}>
            {metrics.map(metric => {
              const pressed = String(filters[metric.field]) === String(metric.filter);
              return (
                <div className="min-w-0 px-3 first:ps-0" key={metric.key}>
                  <strong className="mb-1 block text-2xl tabular-nums" data-testid={`management-stat-${metric.key === "empty" ? "empty-groups" : metric.key}`}>
                    {loading ? (
                      <span className="inline-block h-7 w-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    ) : error ? (
                      "—"
                    ) : (
                      metric.value.toLocaleString()
                    )}
                  </strong>
                  <button
                    aria-pressed={pressed}
                    className="text-start text-xs text-brand-600 hover:underline aria-pressed:underline dark:text-brand-300"
                    data-testid={`management-${resource}-filter-${metric.key}`}
                    disabled={loading || error}
                    onClick={() => onFilter({ [metric.field]: pressed ? undefined : metric.filter })}
                    type="button"
                  >
                    {text(`system-insights.${metric.label}`)}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </section>
    );
  }
  return (
    <section
      data-testid="management-overview"
      aria-label={text("system-insights.overview")}
      aria-busy={loading}
      className={panelClass}
    >
      {resource !== "action" && <h2 className="mb-4 font-semibold">{text("system-insights.overview")}</h2>}
      {statisticsWarning && <div className="mb-3">{statisticsWarning}</div>}
      <div className={`grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-5 ${resource === "action" ? "xl:divide-x divide-gray-200 dark:divide-gray-800" : ""}`}>
        {metric(
          text(
            resource === "action"
              ? "system-insights.actionTotal"
              : "system-insights.all",
          ),
          summary?.total ?? 0,
        )}
        {resource === "action" && (
          <>
            {metric(
              text("system-insights.businessGroups"),
              summary?.groups.length ?? 0,
            )}
            {["resource", "menu", "button"].map((key) =>
              metric(text(`system-insights.${key}Configured`), count(key)),
            )}
          </>
        )}
        {resource === "dictionary" && (
          <>
            {metric(
              text("system.enabled.yes"),
              count("enabled"),
              "enabled",
              true,
            )}
            {metric(
              text("system.enabled.no"),
              count("disabled"),
              "enabled",
              false,
            )}
          </>
        )}
        {resource === "whitelist" && (
          <>
            {metric(
              text("system.category.permission"),
              count("permission"),
              "category",
              0,
            )}
            {metric("JWT", count("jwt"), "category", 1)}
          </>
        )}
      </div>
    </section>
  );
}
