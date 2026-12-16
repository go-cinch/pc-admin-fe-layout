"use client";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";
import { DownloadIcon } from "@/icons";
import {
  auditClientLabel,
  auditModuleLabel,
  auditOperationLabel,
  auditOutcome,
  completedSuccessRate,
} from "./audit-values";
import { auditListFields } from "@/utils/admin/list-fields";
import { useStatisticsWarning } from "@/utils/admin/statistics-warning";
import { useEffect, useRef, useState } from "react";
import { useAudit } from "./use-audit";
import AuditTrend from "./audit-trend";
import AuditLoginHeatmap from "./audit-login-heatmap";
import AuditTableTools, {
  type AuditDensity,
  type AuditStyle,
} from "./audit-table-tools";
import SimpleSelect from "@/pages/System/SimpleSelect";
import {
  AButton,
  AdminDrawer,
  AuditPageFrame,
  useAdminText,
  useAdminTimezone,
  useAuditAccess,
  panelClass,
  mutedClass,
} from "@/pages/System/admin-ui";
import { adminDate, type AuditEvent } from "@/utils/admin/model";
export default function AuditPage({ kind }: { kind: "login" | "operation" }) {
  return <AuditWorkspace key={kind} kind={kind} />;
}

function AuditWorkspace({ kind }: { kind: "login" | "operation" }) {
  const text = useAdminText(),
    timezone = useAdminTimezone(),
    access = useAuditAccess(kind);
  const auth = useAuth();
  const { t, i18n } = useTranslation();
  const can = (key: string) => auth.canButton(`admin:btn:audit:${kind}:${key}`);
  const canDetail = can("view-detail");
  const canQuery = can("query"),
    canReset = can("reset-query"),
    canRefresh = can("refresh");
  const outcomeLabel = (row: Record<string, unknown>) => {
    const outcome = auditOutcome(row);
    return outcome === "mfa_challenge"
      ? t("audit.mfa_challenge", {
          defaultValue: i18n.language.startsWith("zh")
            ? "需要二次验证"
            : "MFA required",
        })
      : text("audit." + outcome);
  };
  const allColumns = kind === "login"
    ? ["username", "status", "ip", "client"]
    : ["username", "status", "duration_ms", "ip"];
  const [visibleColumns, setVisibleColumns] = useState(
      kind === "login"
        ? allColumns
        : allColumns.filter((key) => key !== "ip"),
    ),
    [density, setDensity] = useState<AuditDensity>("default"),
    [tableStyle, setTableStyle] = useState<AuditStyle>({
      bordered: false,
      striped: false,
      sticky: false,
    });
  const enabledColumns = allColumns.filter((key) => visibleColumns.includes(key));
  const recordColumns = kind === "login"
    ? ["occurred_at", ...enabledColumns]
    : ["business", ...enabledColumns, "occurred_at"];
  const a = useAudit(
    kind,
    access.read && access.menu,
    timezone,
    access.identity,
    access.username,
    auditListFields(kind, enabledColumns),
  );
  const padding =
    density === "compact" ? "p-1.5" : density === "loose" ? "p-5" : "p-3";
  const [byModule, setByModule] = useState(false);
  const [view, setView] = useState<"heat" | "trend">("heat"),
    [expanded, setExpanded] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [suggestOpen, setSuggestOpen] = useState(false),
    [exportError, setExportError] = useState(false),
    [exporting, setExporting] = useState(false),
    [copyStatus, setCopyStatus] = useState("");
  const { setSelectedID } = a;
  useEffect(() => {
    if (!canDetail) {
      setSelectedID(undefined);
      setExpanded(false);
    }
  }, [canDetail, setSelectedID]);
  const root = useRef<HTMLDivElement>(null),
    heatRoot = useRef<HTMLDivElement>(null),
    wheelAt = useRef(0),
    wheelDelta = useRef(0),
    lastWheelAt = useRef(0);
  useEffect(() => {
    const node = heatRoot.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>("button[data-heat-index]")
          : null;
      const cell = button
        ? a.heatCells[Number(button.dataset.heatIndex)]
        : a.day;
      if (!cell) return;

      if (
        a.days !== 30 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)
      )
        return;
      const now = performance.now();
      if (now < wheelAt.current) {
        event.preventDefault();
        return;
      }
      const next = event.deltaY < 0 ? "hour" : "day";
      if (next === a.heatLevel) return;
      event.preventDefault();
      const delta =
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 312 : 1);
      if (
        now - lastWheelAt.current > 180 ||
        Math.sign(delta) !== Math.sign(wheelDelta.current)
      )
        wheelDelta.current = 0;
      lastWheelAt.current = now;
      wheelDelta.current += delta;
      if (Math.abs(wheelDelta.current) < 30) return;
      wheelDelta.current = 0;
      wheelAt.current = now + 600;
      if (next === "hour") {
        a.selectCell(cell, false);
        a.setHeatLevel("hour");
      } else {
        a.setHeatLevel("day");
        if (a.day) a.selectCell(a.day, false);
      }
    };
    // React wheel listeners are passive; this gesture must suppress page scrolling.
    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => node.removeEventListener("wheel", handleWheel);
  }, [a, view, kind]);
  const title = text(`audit.${kind}`),
    context = a.scope ? a.insight : a.overview;
  const showOverviewWarning = useStatisticsWarning(a.overviewError);
  const showScopeWarning = useStatisticsWarning(a.scopeError);
  const summary = a.overview;
  const ranks =
    kind === "login"
      ? [
          {
            key: "accounts",
            field: "username" as const,
            title: "failedAccounts",
            rows: context?.accounts,
          },
          {
            key: "sources",
            field: "ip" as const,
            title: "sourceFocus",
            rows: context?.sources,
          },
        ]
      : [
          {
            key: "modules",
            field: undefined,
            title: "moduleDistribution",
            rows: context?.modules,
          },
        ];
  async function download() {
    setExporting(true);
    setExportError(false);
    try {
      const data = await a.download();
      if (data === undefined) return;
      const blob = new Blob([data], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `audit-${kind}-${adminDate(Date.now(), timezone).slice(0, 13).replace(" ", "-")}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(text("audit.copied"));
    } catch {
      setCopyStatus(text("audit.copyError"));
    }
  }
  function detail(event?: AuditEvent, inDialog = false) {
    return (
      <section
        data-testid={inDialog ? "audit-detail-expanded" : "audit-detail-scroll"}
        aria-busy={a.detailLoading}
        aria-label={text("audit.eventDetail")}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{text("audit.eventDetail")}</h3>
          <div className="flex gap-1">
            {event && !expanded && (
              <AButton onClick={() => setExpanded(true)}>
                {text("audit.expandDetail")}
              </AButton>
            )}
            {(event || a.detailLoading || a.detailError) && (
              <AButton
                onClick={() => {
                  a.setSelectedID(undefined);
                  setExpanded(false);
                }}
              >
                {text("audit.closeDetail")}
              </AButton>
            )}
          </div>
        </div>
        {a.detailLoading ? (
          <div aria-busy="true" className="space-y-4">
            <div className="h-4 w-36 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-6 w-20 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="space-y-2.5">
              {[1, 2, 3, 4, 5, 6].map((item) => (
                <div key={item} className="grid grid-cols-[6rem_1fr] gap-3">
                  <div className="h-4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <div className="h-8 w-24 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-8 w-24 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
          </div>
        ) : a.detailError ? (
          <div role="alert">
            {text("audit.loadError")}
            <AButton onClick={a.retryDetail}>{text("audit.retry")}</AButton>
          </div>
        ) : event ? (
          <>
            <p className={`${mutedClass} whitespace-nowrap tabular-nums`}>
              {adminDate(event.occurred_at, timezone)}
            </p>
            <span
              className={
                event.outcome === "mfa_challenge"
                  ? "inline-flex items-center whitespace-nowrap rounded bg-warning-500/10 px-2 py-1 text-sm text-warning-700 dark:text-warning-400"
                  : event.status < 400
                    ? "inline-flex items-center whitespace-nowrap rounded bg-success-500/10 px-2 py-1 text-sm text-success-700 dark:text-success-400"
                    : "inline-flex items-center whitespace-nowrap rounded bg-red-500/10 px-2 py-1 text-sm text-red-600 dark:text-red-400"
              }
            >
              {outcomeLabel(event)}
            </span>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm break-words">
              {[
                "id",
                "user_id",
                "username",
                "module",
                "status",
                "duration_ms",
                "ip",
                "method",
                "path",
                "operation",
                "resource_type",
                "resource_id",
                "error_code",
                "trace_id",
                "user_agent",
              ]
                .filter(
                  (key) =>
                    kind === "operation" ||
                    !["resource_type", "resource_id"].includes(key),
                )
                .map((key) => (
                  <div className="contents" key={key}>
                    <dt className={mutedClass}>
                      {text(
                        `audit.${({ status: "httpStatus", operation: "operationType", resource_type: "resourceType", resource_id: "resourceId" } as Record<string, string>)[key] ?? key}`,
                      )}
                    </dt>
                    <dd
                      data-testid={
                        key === "trace_id" ? "audit-trace-id" : undefined
                      }
                      className="min-w-0 break-words whitespace-pre-wrap"
                    >
                      {key === "operation" && event.operation
                        ? auditOperationLabel(
                            String(event.operation),
                            text(`audit.operationTypes.${event.operation}`),
                            i18n.language.startsWith("zh"),
                          )
                        : key === "duration_ms" &&
                            typeof event[key] === "number"
                          ? `${event[key]} ms`
                          : event[key] == null || String(event[key]).trim() === ""
                            ? "—"
                            : String(event[key])}
                    </dd>
                  </div>
                ))}
            </dl>
            <p className="font-mono text-xs break-all">
              {event.method} {event.path}
            </p>
            <div className="flex flex-wrap gap-2">
              <AButton onClick={() => void copy(event.path)}>
                {text("audit.copyPath")}
              </AButton>
              <AButton
                disabled={!event.trace_id}
                onClick={() => void copy(event.trace_id)}
              >
                {text("audit.copyTrace")}
              </AButton>
            </div>
            {copyStatus && <p role="status">{copyStatus}</p>}
            {kind === "operation" && (
              <section className="space-y-3">
                {!!event.step_up_fingerprint && (
                  <div data-testid="audit-step-up-fingerprint">
                    <code>{String(event.step_up_fingerprint)}</code>
                    {typeof event.step_up_verified_at === "number" && (
                      <time>
                        {adminDate(event.step_up_verified_at, timezone)}
                      </time>
                    )}
                  </div>
                )}

                <p className={mutedClass}>{text("audit.paramsHint")}</p>
                {(["request_params", "response_params"] as const).map((key) => (
                  <section
                    key={key}
                    data-testid={
                      key === "request_params"
                        ? "audit-request-params"
                        : "audit-response-params"
                    }
                    aria-label={text(
                      key === "request_params"
                        ? "audit.requestParams"
                        : "audit.responseParams",
                    )}
                  >
                    <h4 className="mb-2 font-medium">
                      {text(
                        key === "request_params"
                          ? "audit.requestParams"
                          : "audit.responseParams",
                      )}
                    </h4>
                    <pre
                      tabIndex={0}
                      className="max-h-64 overflow-auto rounded border p-3 text-xs break-words whitespace-pre-wrap"
                    >
                      {event[key] == null
                        ? text("audit.noParams")
                        : typeof event[key] === "string"
                          ? event[key]
                          : JSON.stringify(event[key], null, 2)}
                    </pre>
                  </section>
                ))}
              </section>
            )}
            <h4 className="font-semibold">{text("audit.continue")}</h4>
            <div className="flex flex-wrap gap-2">
              {event.user_id > 0 && (
                <AButton
                  onClick={() =>
                    a.related("user_id", String(event.user_id), false)
                  }
                >
                  {text("audit.sameActor")}
                </AButton>
              )}
              <AButton onClick={() => a.related("path", event.path, false)}>
                {text("audit.samePath")}
              </AButton>
              <AButton onClick={() => a.related("ip", event.ip)}>
                {text("audit.ip")}
              </AButton>
            </div>
          </>
        ) : (
          <p className={mutedClass}>{text("audit.selectRecord")}</p>
        )}
      </section>
    );
  }
  return (
    <AuditPageFrame title={title} allowed={access.menu}>
      {!access.read ? (
        <div className={panelClass}>{text("audit.noAccess")}</div>
      ) : (
        <div
          ref={root}
          className={
            fullscreen
              ? "fixed inset-0 z-999999 space-y-4 overflow-auto bg-gray-50 p-5 dark:bg-gray-950"
              : "space-y-4"
          }
          data-testid="audit-page"
        >
          <header className="flex flex-wrap items-center justify-end gap-2">
            <SimpleSelect
              ariaLabel={text("audit.period")}
              className="w-36"
              compact
              value={a.days}
              options={[1, 7, 30].map((days) => ({ label: text(`audit.period${days}`), value: days }))}
              onChange={(days) => {
                a.setDays(Number(days));
                a.clearScope();
                a.refresh();
              }}
            />
            {access.export && (
              <button
                type="button"
                aria-busy={exporting}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-300 px-3 text-sm disabled:opacity-50 dark:border-gray-700"
                disabled={exporting || a.loading || a.error || a.total === 0}
                onClick={() => void download()}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                {text("audit.export")}
              </button>
            )}
          </header>
          {exportError && <p role="alert">{text("audit.exportError")}</p>}
          <section className={panelClass}>
            {showOverviewWarning && (
              <div role="alert" className="my-3">
                {text("audit.loadError")}
                <AButton onClick={a.refresh}>{text("audit.retry")}</AButton>
              </div>
            )}
            <div
              data-testid="audit-metrics"
              aria-busy={a.overviewLoading}
              className="grid grid-cols-2 gap-3 xl:grid-cols-5 xl:divide-x xl:divide-gray-200 dark:xl:divide-gray-800"
            >
              {[
                ["total", summary?.total ?? 0],
                [
                  "successRate",
                  completedSuccessRate(summary?.success, summary?.failed),
                ],
                ["failed", summary?.failed ?? 0],
                ["uniqueUsers", summary?.unique_users ?? 0],
                kind === "login"
                  ? ["uniqueIPs", summary?.unique_ips ?? 0]
                  : ["p95", `${Math.round(summary?.p95_ms ?? 0)} ms`],
              ].map(([label, value]) => (
                <div
                  key={label}
                  data-statistic={label}
                  className="min-w-0 px-3 py-1"
                >
                  <span className={mutedClass}>
                    {label === "total" && kind === "login"
                      ? String(
                          t("audit.loginEvents", {
                            defaultValue: i18n.language.startsWith("zh")
                              ? "登录事件数"
                              : "Login events",
                          }),
                        )
                      : label === "uniqueUsers" && kind === "operation"
                        ? String(
                            t("audit.operationAccounts", {
                              defaultValue: i18n.language.startsWith("zh")
                                ? "操作账号"
                                : "Active accounts",
                            }),
                          )
                        : text(`audit.${label}`)}
                  </span>
                  {label === "failed" && can("query") ? (
                    <button
                      type="button"
                      data-testid="audit-failure-filter"
                      aria-pressed={a.result === "failure"}
                      className="mt-2 block text-2xl font-semibold text-error-600 tabular-nums dark:text-error-400"
                      onClick={() => {
                        a.setResult(a.result === "failure" ? "" : "failure");
                        a.setPage(1);
                      }}
                    >
                      {a.overviewLoading ? (
                        <span className="inline-block h-7 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : a.overviewError ? (
                        "—"
                      ) : (
                        value
                      )}
                    </button>
                  ) : (
                    <strong className="mt-2 block text-2xl tabular-nums">
                      {a.overviewLoading ? (
                        <span className="inline-block h-7 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : a.overviewError ? (
                        "—"
                      ) : (
                        value
                      )}
                    </strong>
                  )}
                  {label === "successRate" && (
                    <div
                      aria-hidden="true"
                      className="mt-2 h-1 w-full max-w-38 overflow-hidden rounded bg-red-500/60"
                      style={{
                        visibility:
                          a.overviewLoading || a.overviewError
                            ? "hidden"
                            : undefined,
                      }}
                    >
                      <div
                        className="h-full bg-[var(--color-brand-chart-safe,var(--color-brand-chart,var(--color-brand-500)))]"
                        style={{ width: `${summary?.success_rate ?? 0}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <section className={`${panelClass} flex min-w-0 flex-col`}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {text(
                    kind === "login" && view === "heat"
                      ? "audit.heatmap"
                      : "audit.trend",
                  )}
                </h2>
                <div className="flex gap-2">
                  {kind === "operation" && (
                    <>
                      <AButton
                        compact
                        active={!byModule}
                        onClick={() => setByModule(false)}
                      >
                        {text("audit.timeDistribution")}
                      </AButton>
                      <AButton
                        compact
                        active={byModule}
                        onClick={() => setByModule(true)}
                      >
                        {text("audit.moduleDistribution")}
                      </AButton>
                    </>
                  )}
                  {kind === "login" && (
                    <>
                      <AButton
                        compact
                        active={view === "heat"}
                        onClick={() => setView("heat")}
                      >
                        {text("audit.heatView")}
                      </AButton>
                      <AButton
                        compact
                        active={view === "trend"}
                        onClick={() => setView("trend")}
                      >
                        {text("audit.trendView")}
                      </AButton>
                    </>
                  )}
                  {a.days === 30 &&
                    a.day &&
                    view === "heat" &&
                    (["day", "hour"] as const).map((level) => (
                      <AButton
                        compact
                        key={level}
                        active={a.heatLevel === level}
                        onClick={() => {
                          a.setHeatLevel(level);
                          if (level === "day" && a.day)
                            a.selectCell(a.day, false);
                        }}
                      >
                        {text(`audit.${level}View`)}
                      </AButton>
                    ))}
                </div>
              </div>
              {(a.overviewLoading || a.overviewError) &&
              !(kind === "login" && view === "heat" && !a.overviewError) ? (
                <div
                  aria-label={text("audit.activityLoading")}
                  aria-busy="true"
                  className="flex h-64 flex-col justify-between rounded-lg border border-gray-100 p-4 dark:border-gray-800"
                >
                  <div className="flex flex-1 items-end gap-2">
                    {Array.from({ length: 12 }, (_, idx) => (
                      <div
                        key={idx}
                        className="flex-1 rounded-t bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                        style={{ height: `${25 + ((idx * 23) % 65)}%` }}
                      />
                    ))}
                  </div>
                  <div className="mt-3 flex justify-between gap-2">
                    {[1, 2, 3, 4, 5].map((item) => (
                      <div
                        key={item}
                        className="h-3 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                      />
                    ))}
                  </div>
                </div>
              ) : kind === "login" && view === "heat" ? (
                <AuditLoginHeatmap
                  cells={a.heatCells}
                  days={a.days}
                  drilledDay={a.heatLevel === "hour" ? a.day : undefined}
                  loading={a.overviewLoading}
                  onSelect={a.selectCell}
                  result={a.result}
                  root={heatRoot}
                  selected={a.cell}
                  timezone={timezone}
                />
              ) : (
                <div
                  role={kind === "operation" ? "img" : undefined}
                  aria-label={
                    kind === "operation"
                      ? text("audit.operationActivity")
                      : undefined
                  }
                >
                  {kind === "operation" && byModule ? (
                    <div
                      className="grid gap-2"
                      data-testid="audit-module-chart"
                    >
                      {(summary?.modules ?? []).map((item) => {
                        const modLabel = auditModuleLabel(
                          item.name,
                          text("audit.modules." + item.name),
                          i18n.language.startsWith("zh"),
                        );
                        return (
                          <button
                            type="button"
                            className="flex min-w-0 items-center gap-3 text-sm"
                            key={item.name}
                            onClick={() => {
                              a.setModule(item.name);
                              a.setPage(1);
                            }}
                          >
                            <span
                              className="w-28 shrink-0 truncate text-start"
                              title={modLabel}
                            >
                              {modLabel}
                            </span>
                            <span className="flex min-w-0 flex-1 items-center gap-2">
                              <span
                                className="h-3 min-w-1.5 rounded bg-[var(--color-brand-chart,var(--color-brand-500))]"
                                style={{
                                  width:
                                    Math.min(
                                      92,
                                      (100 * item.total) /
                                        Math.max(1, summary?.total ?? 0),
                                    ) + "%",
                                }}
                              />
                              <strong className="shrink-0 tabular-nums">
                                {item.total}
                              </strong>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <AuditTrend
                      kind={kind}
                      summary={summary}
                      result={a.result}
                      onScope={a.selectInterval}
                      timezone={timezone}
                      text={text}
                    />
                  )}
                </div>
              )}
            </section>
            <section
              data-testid="period-insight"
              className={panelClass}
              aria-label={text("audit.insight")}
            >
              <div className="mb-2 flex items-center gap-2">
                <h2 className="font-semibold">{text("audit.insight")}</h2>
                {a.scope && (
                  <span className="rounded border border-brand-200 bg-brand-50 px-1.5 text-xs text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/15 dark:text-brand-300">
                    {text("audit.selectedPeriod")}
                  </span>
                )}
              </div>
              <h3
                data-testid="insight-period"
                className="mb-3.5 min-h-19 text-base font-semibold"
              >
                {a.scope ? (
                  <>
                    <span className="block">
                      {adminDate(a.scope.from, timezone)}
                    </span>
                    <span>—</span>
                    <span className="block">
                      {adminDate(a.scope.to, timezone)}
                    </span>
                  </>
                ) : (
                  text(`audit.period${a.days}`)
                )}
              </h3>
              {kind === "login" && (
                <dl className="mb-4 grid grid-cols-2 gap-3 border-b border-gray-200 pb-3 dark:border-gray-800" aria-busy={a.scopeLoading || a.overviewLoading}>
                  <div>
                    <dt className="text-xs text-gray-500 dark:text-gray-400">{text("audit.loginCount")}</dt>
                    <dd className="mt-1 text-2xl font-semibold tabular-nums">
                      {a.scopeLoading || a.overviewLoading ? (
                        <span className="inline-block h-7 w-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : (
                        context?.total?.toLocaleString() ?? "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500 dark:text-gray-400">{text("audit.failed")}</dt>
                    <dd className={`mt-1 text-2xl font-semibold tabular-nums ${context?.failed ? "text-error-600 dark:text-error-400" : ""}`}>
                      {a.scopeLoading || a.overviewLoading ? (
                        <span className="inline-block h-7 w-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      ) : (
                        context?.failed?.toLocaleString() ?? "—"
                      )}
                    </dd>
                  </div>
                </dl>
              )}
              {showScopeWarning && (
                <p role="alert">{text("audit.loadError")}</p>
              )}
              {ranks.map((rank) => {
                const rankLoading = a.scopeLoading || a.overviewLoading;
                return (
                <section key={rank.key} className="mt-4">
                  <h3 className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
                    {text(`audit.${rank.title}`)}
                    <small className="shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400">
                      {text("audit.topEntries", { count: 10 })}
                    </small>
                  </h3>
                  <div
                    aria-busy={rankLoading}
                    className="min-h-24 max-h-40 space-y-1 overflow-y-auto pb-1"
                  >
                    {rankLoading ? (
                      [1, 2, 3, 4].map((item) => (
                        <div key={item} className="flex min-h-6 items-center justify-between gap-2 p-1">
                          <div className="h-3.5 w-2/3 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                          <div className="h-3.5 w-8 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                        </div>
                      ))
                    ) : (
                      <>
                        {(rank.rows ?? []).slice(0, 10).map((row) => (
                          <button
                            type="button"
                            key={row.name}
                            aria-pressed={
                              rank.field
                                ? a.exact[rank.field] === row.name
                                : a.module === row.name
                            }
                            className="flex min-h-7 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-start text-sm hover:bg-gray-100 aria-pressed:bg-brand-50 dark:hover:bg-gray-800 dark:aria-pressed:bg-brand-500/15"
                            onClick={() => {
                              if (rank.field) a.related(rank.field, row.name);
                              else {
                                a.setModule(a.module === row.name ? "" : row.name);
                                a.setPage(1);
                              }
                            }}
                          >
                            <span
                              className="min-w-0 truncate"
                              title={row.name || text("audit.anonymous")}
                            >
                              {row.name || text("audit.anonymous")}
                            </span>
                            <strong className="shrink-0 tabular-nums">
                              {rank.key === "accounts" ? row.failed : row.total}
                            </strong>
                          </button>
                        ))}
                        {!rank.rows?.length && (
                          <p className={mutedClass}>
                            {text(
                              rank.key === "accounts"
                                ? "audit.noFailures"
                                : rank.key === "sources" ? "audit.noSources" : "audit.empty",
                            )}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </section>
                );
              })}
            </section>
          </div>
          <section className={panelClass} data-testid="audit-search-region">
            <div
              data-testid="audit-active-filters"
              className="mb-3 flex flex-wrap gap-2"
            >
              {a.scope && (
                <AButton testId="audit-scope-filter" onClick={a.clearScope}>
                  {adminDate(a.scope.from, timezone)} —{" "}
                  {adminDate(a.scope.to, timezone)} ×
                </AButton>
              )}
              {Object.entries(a.exact).map(([key, value]) => (
                <AButton
                  key={key}
                  testId={`audit-exact-${key}`}
                  onClick={() => {
                    a.setExact((old) => {
                      const next = { ...old };
                      delete next[key];
                      return next;
                    });
                    a.setPage(1);
                  }}
                >
                  {text(`audit.${key}`)}: {value} ×
                </AButton>
              ))}
            </div>
            <form
              data-testid="audit-search-form"
              className="flex flex-wrap items-center gap-x-4 gap-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                setSuggestOpen(false);
                if (canQuery) a.search();
              }}
            >
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <label htmlFor={`audit-${kind}-search`} className="shrink-0 text-sm">
                  {text("audit.search")}
                </label>
                <div className="relative min-w-0 flex-1 sm:w-90">
                <input
                  disabled={!canQuery}
                  id={`audit-${kind}-search`}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={suggestOpen}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSuggestOpen(false);
                  }}
                  className="h-8 w-full rounded-md border border-gray-300 bg-transparent px-2.5 text-sm text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  placeholder={text("audit.searchHint")}
                  value={a.draft}
                  onFocus={() => setSuggestOpen(true)}
                  onChange={(event) => a.setDraft(event.target.value)}
                  onBlur={() => {
                    a.searchSoon();
                    setSuggestOpen(false);
                  }}
                />
                {suggestOpen &&
                  (a.suggestions.some((event) =>
                    ["username", "ip", "path", "trace_id"].some((key) =>
                      String(event[key] ?? "")
                        .toLocaleLowerCase()
                        .includes(a.draft.trim().toLocaleLowerCase()),
                    ),
                  ) ||
                    a.history.some((value) => value.includes(a.draft))) && (
                  <div className="absolute z-20 mt-1 max-h-64 w-full min-w-80 overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
                    {a.suggestions.flatMap((event, index) =>
                      ["username", "ip", "path", "trace_id"]
                        .filter((key) =>
                          String(event[key] ?? "")
                            .toLocaleLowerCase()
                            .includes(a.draft.trim().toLocaleLowerCase()),
                        )
                        .map((key) => (
                          <button
                            type="button"
                            key={`${index}:${key}`}
                            className="block w-full rounded p-2 text-start text-sm break-words hover:bg-gray-100 dark:hover:bg-gray-800"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              const value = String(event[key]);
                              a.setDraft(value);
                              a.search(value);
                              setSuggestOpen(false);
                            }}
                          >
                            <span className={mutedClass}>
                              {text(`audit.${key}`)}:{" "}
                            </span>
                            <Highlight
                              value={String(event[key])}
                              query={a.draft}
                            />
                          </button>
                        )),
                    )}
                    {a.history
                      .filter((value) => value.includes(a.draft))
                      .map((value) => (
                        <button
                          type="button"
                          className="block w-full rounded p-2 text-start text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
                          key={value}
                          data-testid="search-history-option"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            a.setDraft(value);
                            a.search(value);
                            setSuggestOpen(false);
                          }}
                        >
                          {value}
                        </button>
                      ))}
                  </div>
                )}
                </div>
              </div>
              {kind === "operation" && (
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <span aria-hidden="true" className="shrink-0 text-sm after:content-[':']">{text("audit.module")}</span>
                  <SimpleSelect
                    ariaLabel={text("audit.module")}
                    className="min-w-0 flex-1 sm:w-30"
                    compact
                    value={a.module}
                    onChange={(value) => {
                      a.setModule(String(value));
                      a.setPage(1);
                    }}
                    options={[
                      "",
                      "auth",
                      "user",
                      "role",
                      "action",
                      "user-group",
                      "dictionary",
                      "whitelist",
                      "msg",
                      "session",
                    ].map((value) => ({
                      value,
                      label: value
                        ? text(`audit.modules.${value}`)
                        : text("audit.allModules"),
                    }))}
                  />
                </div>
              )}
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <span aria-hidden="true" className="shrink-0 text-sm after:content-[':']">{text("audit.status")}</span>
                <SimpleSelect
                  ariaLabel={text("audit.status")}
                  className="min-w-0 flex-1 sm:w-30"
                  compact
                  value={a.result}
                  onChange={(value) => {
                    a.setResult(String(value));
                    a.setPage(1);
                  }}
                  options={["", "success", "failure"].map((value) => ({
                    value,
                    label: text(`audit.${value || "all"}`),
                  }))}
                />
              </div>
              {(canReset || canQuery) && (
                <div className="ms-auto flex flex-wrap gap-2">
                  {canReset && (
                    <AButton compact onClick={a.reset}>{text("audit.reset")}</AButton>
                  )}
                  {canQuery && (
                    <AButton
                      compact
                      active
                      onClick={() => {
                        setSuggestOpen(false);
                        a.search();
                      }}
                    >
                      {text("audit.search")}
                    </AButton>
                  )}
                </div>
              )}
            </form>
          </section>
          <div className="grid items-stretch gap-3.5 xl:grid-cols-[minmax(0,1fr)_18.75rem]">
          <section data-testid="audit-records" className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4.5 text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90">
            <div className="mb-4">
              <h2 className="mb-3 font-semibold">
                {text(
                  kind === "login"
                    ? "audit.loginRecords"
                    : "audit.operationRecords",
                )}
              </h2>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="radiogroup"
                  aria-label={text("audit.recordOrder")}
                  className="inline-flex rounded-md bg-gray-100 p-0.5 dark:bg-white/5"
                >
                  {(kind === "login" ? ["newest", "failure"] : ["newest", "failure", "duration"]).map((value, index) => (
                    <label className="cursor-pointer" key={value}>
                      <input
                        checked={a.sort === value}
                        className="peer sr-only"
                        disabled={a.loading}
                        name={`audit-${kind}-order`}
                        onChange={() => {
                          a.setSort(value);
                          a.setPage(1);
                        }}
                        type="radio"
                        value={value}
                      />
                      <span className="flex h-7 items-center rounded px-3 text-sm peer-checked:bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-disabled:opacity-60 dark:peer-checked:bg-gray-800">
                        {text(`audit.${["timeFirst", "failureFirst", "byDuration"][index]}`)}
                      </span>
                    </label>
                  ))}
                </div>
                <AuditTableTools
                  columns={allColumns.map((key) => ({
                    key,
                    title: text(`audit.${key}`),
                  }))}
                  visible={visibleColumns}
                  onVisible={setVisibleColumns}
                  density={density}
                  onDensity={setDensity}
                  style={tableStyle}
                  onStyle={setTableStyle}
                  fullscreen={fullscreen}
                  onFullscreen={() => setFullscreen((value) => !value)}
                  canRefresh={canRefresh}
                  refresh={a.refresh}
                  loading={a.loading}
                />
              </div>
            </div>
            {a.error && (
              <div role="status">
                {text("audit.loadError")}
                <AButton onClick={a.refresh}>{text("audit.retry")}</AButton>
              </div>
            )}
              <div className="min-w-0">
                <div
                  className={`overflow-auto rounded border ${fullscreen ? "h-[max(20rem,calc(100dvh-19rem))]" : "h-176"}`}
                  aria-busy={a.loading}
                >
                  <table
                    data-testid="audit-record-table"
                    className="w-full text-sm"
                  >
                    <thead
                      className={
                        tableStyle.sticky
                          ? "sticky top-0 z-10 bg-white dark:bg-gray-900"
                          : "bg-white dark:bg-gray-900"
                      }
                    >
                      <tr>
                        {recordColumns.map((key) => (
                          <th
                            className={`${padding} text-start font-medium whitespace-nowrap ${tableStyle.bordered ? "border" : ""}`}
                            key={key}
                          >
                            {text(`audit.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {a.loading
                        ? Array.from({ length: Math.min(a.size, 8) }, (_, i) => (
                            <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
                              {recordColumns.map((col) => (
                                <td key={col} className={`${padding} ${tableStyle.bordered ? "border" : ""}`}>
                                  {col === "username" ? (
                                    <div className="flex items-center gap-2">
                                      <div className="size-6 shrink-0 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                      <div className="h-4 w-20 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                    </div>
                                  ) : col === "status" ? (
                                    <div className="h-5 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                  ) : col === "occurred_at" ? (
                                    <div className="h-4 w-32 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                  ) : (
                                    <div className="h-4 w-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))
                        : a.rows.map((row, rowIndex) => (
                            <tr
                              key={row.id}
                              tabIndex={canDetail ? 0 : -1}
                              aria-selected={a.selectedID === row.id}
                              className={`cursor-pointer border-t border-gray-100 hover:bg-gray-50 aria-selected:bg-brand-50 dark:border-gray-800 dark:bg-transparent dark:hover:bg-white/5 dark:aria-selected:bg-brand-500/15 ${tableStyle.striped && rowIndex % 2 ? "bg-gray-50/70 dark:bg-white/3" : ""}`}
                              aria-label={text("audit.openEvent", {
                                id: row.id,
                              })}
                              onClick={() => {
                                if (canDetail) a.setSelectedID(row.id);
                              }}
                              onKeyDown={(event) => {
                                if (canDetail && (event.key === "Enter" || event.key === " ")) {
                                  event.preventDefault();
                                  a.setSelectedID(row.id);
                                }
                              }}
                            >
                              {recordColumns.map((key) => (
                                <td
                                  key={key}
                                  className={`max-w-64 break-words ${padding} ${tableStyle.bordered ? "border" : ""}`}
                                >
                                  {key === "occurred_at" ? (
                                    <>
                                    <time
                                      className="whitespace-nowrap tabular-nums"
                                      dateTime={new Date(
                                        row.occurred_at,
                                      ).toISOString()}
                                    >
                                      {adminDate(row.occurred_at, timezone)}
                                    </time>
                                    {kind === "login" && row.operation === "logout" && (
                                      <span className="block text-xs text-gray-500 dark:text-gray-400">
                                        {text("audit.operationTypes.logout")}
                                      </span>
                                    )}
                                    </>
                                  ) : key === "business" ? (
                                    <>
                                      <span className="font-medium">
                                        {row.module === "auth"
                                          ? text(row.operation ? `audit.operationTypes.${row.operation}` : "audit.modules.auth")
                                          : text(`audit.actions.${row.method === "POST" ? "create" : row.method === "DELETE" ? "remove" : "update"}`, {
                                              module: text(`audit.modules.${row.module}`),
                                            })}
                                      </span>
                                      <span className="block text-xs text-gray-500 wrap-anywhere dark:text-gray-400">
                                        {row.method} {row.path}
                                      </span>
                                    </>
                                  ) : key === "client" ? (
                                    <span title={row.user_agent}>{auditClientLabel(row.user_agent) || text("audit.otherClient")}</span>
                                  ) : key === "username" ? (
                                    <div className="flex items-center gap-2">
                                      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                                        {(row.username || "?").slice(0, 1).toUpperCase()}
                                      </span>
                                      <span>{row.username || text("audit.anonymous")}</span>
                                    </div>
                                  ) : key === "status" ? (
                                    <span
                                      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 text-xs ${auditOutcome(row) === "mfa_challenge"
                                        ? "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/25 dark:bg-warning-500/15 dark:text-warning-300"
                                        : auditOutcome(row) === "success"
                                          ? "border-success-200 bg-success-50 text-success-700 dark:border-success-500/25 dark:bg-success-500/15 dark:text-success-300"
                                          : "border-error-200 bg-error-50 text-error-700 dark:border-error-500/25 dark:bg-error-500/15 dark:text-error-300"}`}
                                    >
                                      {outcomeLabel(row)}
                                    </span>
                                  ) : key === "duration_ms" ? (
                                    <span className="whitespace-nowrap tabular-nums">{`${row.duration_ms} ms`}</span>
                                  ) : (
                                    String(row[key] ?? "—")
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                    </tbody>
                  </table>
                  {!a.loading && !a.rows.length && (
                    <p className="p-8 text-center">{text("audit.empty")}</p>
                  )}
                </div>
                <div
                  data-testid="audit-pagination"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className={mutedClass}>
                    {text("audit.recordCount", { count: a.total })}
                  </span>
                  <SimpleSelect
                    ariaLabel={text("audit.pageSize")}
                    className="w-24"
                    compact
                    value={String(a.size)}
                    onChange={(value) => {
                      a.setSize(Number(value));
                      a.setPage(1);
                    }}
                    options={[10, 20, 50, 100, 200].map((size) => ({
                      value: String(size),
                      label: String(size),
                    }))}
                  />
                  <AButton
                    compact
                    disabled={a.page === 1 || a.loading}
                    onClick={() => a.setPage((value) => value - 1)}
                  >
                    {text("system.common.previous")}
                  </AButton>
                  <span className="text-sm tabular-nums">
                    {a.page} / {Math.max(1, Math.ceil(a.total / a.size))}
                  </span>
                  <AButton
                    compact
                    disabled={a.page * a.size >= a.total || a.loading}
                    onClick={() => a.setPage((value) => value + 1)}
                  >
                    {text("system.common.next")}
                  </AButton>
                </div>
              </div>
          </section>
          <aside className={`${panelClass} min-w-0 overflow-auto overscroll-contain xl:[contain:size]`}>
            {detail(a.selected)}
          </aside>
          </div>
          <AdminDrawer
            open={expanded}
            title={text("audit.eventDetail")}
            onClose={() => setExpanded(false)}
          >
            {detail(a.selected, true)}
          </AdminDrawer>
        </div>
      )}
    </AuditPageFrame>
  );
}
function Highlight({ value, query }: { value: string; query: string }) {
  const index = value
    .toLocaleLowerCase()
    .indexOf(query.trim().toLocaleLowerCase());
  return index < 0 || !query.trim() ? (
    value
  ) : (
    <>
      {value.slice(0, index)}
      <mark className="bg-transparent text-red-600">
        {value.slice(index, index + query.trim().length)}
      </mark>
      {value.slice(index + query.trim().length)}
    </>
  );
}
