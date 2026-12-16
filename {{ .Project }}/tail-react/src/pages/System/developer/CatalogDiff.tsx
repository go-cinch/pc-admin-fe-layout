import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { scrollPaginationToTop } from "@/utils/scrollToTop";
import {
  ChevronLeftIcon,
  CloseLineIcon,
  InfoIcon,
  CircleAlertIcon,
} from "@/icons";
import { adminDate } from "@/utils/admin/model";
import { AButton, useAdminTimezone } from "../admin-ui";
import SimpleSelect from "../SimpleSelect";
import { pendingGroupRenames } from "../components/action-group-model";
import CatalogJsonCompare from "./CatalogJsonCompare";
import {
  assign,
  merge,
  messageCategories,
  stable,
  validate,
  type Catalog,
  type Change,
  type Conflict,
  type EditorUI,
  type Problem,
} from "./catalog-model";
import { catalogPathLabel } from "./catalog-path-label";
import { pendingResourceRenames } from "./resource-renames";

interface Props {
  base: Catalog;
  document: Catalog;
  online: Catalog;
  ui: EditorUI;
  changes: Change[];
  conflicts: Conflict[];
  problems: Problem[];
  fetchedAt: number;
  disabled: boolean;
  loading: boolean;
  onRefresh: () => void;
  onRebase: (next: Catalog) => void;
  onUpdateUI: (mutate: (ui: EditorUI) => void) => void;
  onRevertChange: (path: string[], before: unknown) => void;
}

const cardClass =
  "rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900";
const pageButtonClass =
  "grid size-8 shrink-0 place-items-center rounded-md border border-gray-200 text-sm hover:bg-gray-100 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-white/5";

function displayValue(value: unknown) {
  if (value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export default function CatalogDiff({
  base,
  document,
  online,
  ui,
  changes,
  conflicts,
  problems,
  fetchedAt,
  disabled,
  loading,
  onRefresh,
  onRebase,
  onUpdateUI,
  onRevertChange,
}: Props) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const timezone = useAdminTimezone();
  const diffSectionRef = useRef<HTMLElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [mergeError, setMergeError] = useState("");
  const [mergeErrorPath, setMergeErrorPath] = useState("");

  const groupRenames = useMemo(
    () =>
      Object.entries(pendingGroupRenames(online, document, ui.groupRenames)),
    [online, document, ui.groupRenames],
  );

  const resourceRenames = useMemo(() => {
    const renames = pendingResourceRenames(
      online,
      document,
      ui.resourceRenames,
      ui.featureRenames,
    );
    return [
      ...Object.entries(renames.resources).map(([from, to]) => ({
        kind: "resources",
        from,
        to,
      })),
      ...Object.entries(renames.features).map(([from, to]) => ({
        kind: "features",
        from,
        to,
      })),
    ];
  }, [online, document, ui.resourceRenames, ui.featureRenames]);

  const filtered = useMemo(
    () =>
      changes.filter(
        (c) =>
          (!ui.diffKind || c.kind === ui.diffKind) &&
          (!ui.diffQuery ||
            (
              catalogPathLabel(c.path) +
              c.path.join(" / ") +
              stable(c.before) +
              stable(c.after)
            )
              .toLocaleLowerCase()
              .includes(ui.diffQuery.toLocaleLowerCase())),
      ),
    [changes, ui.diffKind, ui.diffQuery],
  );

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    setPage((prev) => Math.min(prev, pages));
  }, [pages]);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const changeDiffPage = (nextPage: number, nextSize = pageSize) => {
    setPage(nextPage);
    setPageSize(nextSize);
    scrollPaginationToTop(diffSectionRef.current);
  };

  const snapshot = useMemo(() => stable(online), [online]);
  const choiceOf = (c: Conflict) =>
    ui.resolutionSnapshot === snapshot
      ? ui.resolutions[JSON.stringify(c.path)]
      : undefined;
  const unresolved = conflicts.filter((c) => !choiceOf(c)?.choice).length;

  function choose(c: Conflict, mode: "local" | "online" | "custom") {
    onUpdateUI((next) => {
      if (next.resolutionSnapshot !== snapshot) next.resolutions = {};
      next.resolutionSnapshot = snapshot;
      next.resolutions[JSON.stringify(c.path)] = {
        choice: mode,
        custom:
          typeof c.after === "string"
            ? c.after
            : JSON.stringify(c.after ?? null, null, 2),
      };
    });
    setMergeError("");
    setMergeErrorPath("");
  }

  function applyMerge() {
    const next = merge(base, document, online).document;
    for (const c of conflicts) {
      const resolved = choiceOf(c);
      if (!resolved) return;
      let value = resolved.choice === "online" ? c.before : c.after;
      if (resolved.choice === "custom") {
        try {
          value =
            typeof c.after === "string" || typeof c.before === "string"
              ? resolved.custom
              : JSON.parse(resolved.custom);
        } catch {
          setMergeError("invalidJson");
          setMergeErrorPath("");
          return;
        }
      }
      assign(next, c.path, value);
    }
    const blocking = validate(next).filter((p) => !p.warning);
    if (blocking.length > 0) {
      setMergeError("validationFailed");
      setMergeErrorPath(blocking[0]?.path.join(" / ") ?? "");
      return;
    }
    onRebase(next);
    onUpdateUI((nextUI) => {
      nextUI.resolutions = {};
    });
    setMergeError("");
    setMergeErrorPath("");
  }

  function locate(problem: Problem) {
    const path = problem.path;
    onUpdateUI((next) => {
      if (path[0] === "locales" || path[0] === "default_locale") {
        next.tab = "languages";
      } else if (path[0] === "scopes") {
        next.tab = "scopes";
      } else if (
        path[0] === "group_order" ||
        (path[0] === "messages" && path[2] === "frontend" && path[3] === "groups")
      ) {
        next.tab = "groups";
      } else if (path[0] === "messages") {
        next.tab = "messages";
        const categoryIndex = messageCategories.includes(path[1] ?? "") ? 1 : 2;
        next.category =
          path[categoryIndex] === "backend" ? "backend" : "frontend";
        next.messageQuery = path.slice(categoryIndex + 1).join(".");
        next.messagePage = 1;
      } else if (path[1] === "resources") {
        next.tab = "resources";
        next.resource = path[2] ?? "";
        next.scope = next.resource.split(":")[0] || "admin";
      } else {
        next.tab = "resources";
      }
    });
  }

  function actionLabel(change: Change) {
    if (change.kind === "added") return d("undoAdd");
    if (change.kind === "deleted") return d("restore");
    return d("useOnline");
  }

  const errorCount = problems.filter((p) => !p.warning).length;
  const warningCount = problems.filter((p) => p.warning).length;
  const kindOptions = ["", "added", "changed", "deleted"].map((value) => ({
    value,
    label: `${d(value || "all")} ${
      value ? changes.filter((c) => c.kind === value).length : changes.length
    }`,
  }));

  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-white/90">
              {d("versionCompare")}
            </h3>
            <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
              {d("compareHint")}
            </p>
          </div>
          <AButton disabled={loading} onClick={onRefresh}>
            {d("fetchOnline")}
          </AButton>
        </div>
        <div className="my-4 flex flex-wrap items-center justify-between gap-4 text-sm text-gray-700 dark:text-gray-300">
          <span>{d("localDraft")}</span>
          <span>
            {d("onlineLatest")} · {fetchedAt ? adminDate(fetchedAt, timezone) : "—"}
          </span>
        </div>
        <div className="flex items-start gap-2.5 rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-[13px] text-gray-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-gray-200">
          <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-600 dark:text-brand-300" />
          <span>{d("refreshKeepsDraft")}</span>
        </div>
      </section>

      {!!conflicts.length && (
        <section className={`${cardClass} space-y-4`} data-testid="catalog-conflicts">
          <div className="flex items-start gap-2.5 rounded-lg border border-warning-300 bg-warning-50 px-3.5 py-2.5 text-[13px] text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200">
            <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {d("conflictHint")} · {conflicts.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white/90">
              {d("resolveConflicts")}
            </h3>
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                unresolved
                  ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300"
                  : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"
              }`}
            >
              {d("unresolved")} {unresolved}
            </span>
          </div>
          {conflicts.map((c) => {
            const pathKey = JSON.stringify(c.path);
            const resolved = choiceOf(c);
            return (
              <article
                key={pathKey}
                data-field-path={pathKey}
                className="space-y-3 border-b border-gray-200 py-4 last:border-b-0 dark:border-gray-800"
              >
                <strong
                  className="block font-mono text-xs break-words text-gray-800 dark:text-gray-200"
                  title={c.path.join(" / ")}
                >
                  {catalogPathLabel(c.path)}
                </strong>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="min-w-0 rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.03]">
                    <div className="mb-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                      {d("localDraft")}
                    </div>
                    <pre
                      data-testid="conflict-local"
                      className="max-h-60 overflow-auto rounded-md bg-emerald-50 p-2.5 text-xs break-words whitespace-pre-wrap text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      {displayValue(c.after)}
                    </pre>
                  </div>
                  <div className="min-w-0 rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.03]">
                    <div className="mb-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                      {d("editBase")}
                    </div>
                    <pre className="max-h-60 overflow-auto rounded-md bg-white p-2.5 text-xs break-words whitespace-pre-wrap text-gray-700 dark:bg-gray-900 dark:text-gray-300">
                      {displayValue(c.base)}
                    </pre>
                  </div>
                  <div className="min-w-0 rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-white/[0.03]">
                    <div className="mb-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                      {d("onlineLatest")}
                    </div>
                    <pre
                      data-testid="conflict-online"
                      className="max-h-60 overflow-auto rounded-md bg-error-50 p-2.5 text-xs break-words whitespace-pre-wrap text-error-950 dark:bg-error-950/40 dark:text-error-200"
                    >
                      {displayValue(c.before)}
                    </pre>
                  </div>
                </div>
                <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-gray-700 dark:bg-white/5">
                  {(
                    [
                      ["local", "keepLocal"],
                      ["online", "useOnline"],
                      ["custom", "manualEdit"],
                    ] as const
                  ).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={disabled}
                      aria-pressed={resolved?.choice === mode}
                      onClick={() => choose(c, mode)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        resolved?.choice === mode
                          ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                          : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                      }`}
                    >
                      {d(labelKey)}
                    </button>
                  ))}
                </div>
                {resolved?.choice === "custom" && (
                  <textarea
                    aria-label={d("mergeResult")}
                    disabled={disabled}
                    rows={3}
                    value={resolved.custom}
                    onChange={(event) => {
                      const val = event.target.value;
                      onUpdateUI((next) => {
                        if (next.resolutions[pathKey]) {
                          next.resolutions[pathKey].custom = val;
                        }
                      });
                    }}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-xs text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  />
                )}
              </article>
            );
          })}
          {mergeError && (
            <p role="alert" className="text-sm text-error-600 dark:text-error-400">
              {[d(mergeError), mergeErrorPath].filter(Boolean).join(" · ")}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {d("mergeHint")}
            </span>
            <AButton
              active
              disabled={disabled || unresolved > 0}
              onClick={applyMerge}
            >
              {d("applyMerge")}
            </AButton>
          </div>
        </section>
      )}

      <section ref={diffSectionRef} className={`${cardClass} min-w-0 space-y-4`}>
        {!!resourceRenames.length && (
          <div className="rounded-lg border border-brand-200 bg-brand-50 p-3.5 text-sm dark:border-brand-500/30 dark:bg-brand-500/10">
            <div className="flex items-center gap-2 font-medium text-gray-900 dark:text-white/90">
              <InfoIcon aria-hidden="true" className="size-4 shrink-0 text-brand-600 dark:text-brand-300" />
              <span>{d("resourceIdentifierChanges")}</span>
            </div>
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
              {d("resourceIdentifierChangesHint")}
            </p>
            <ul className="mt-2 max-h-44 space-y-1 overflow-auto text-xs">
              {resourceRenames.map((change) => (
                <li
                  key={change.kind + change.from}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="text-gray-500 dark:text-gray-400">
                    {d(change.kind)}
                  </span>
                  <code className="break-all">{change.from}</code>
                  <span>→</span>
                  <code className="break-all font-medium text-brand-600 dark:text-brand-300">
                    {change.to}
                  </code>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!!groupRenames.length && (
          <div className="rounded-lg border border-brand-200 bg-brand-50 p-3.5 text-sm dark:border-brand-500/30 dark:bg-brand-500/10">
            <div className="flex items-center gap-2 font-medium text-gray-900 dark:text-white/90">
              <InfoIcon aria-hidden="true" className="size-4 shrink-0 text-brand-600 dark:text-brand-300" />
              <span>{d("groupIdentifierChanges")}</span>
            </div>
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
              {d("groupIdentifierChangesHint")}
            </p>
            <ul className="mt-2 max-h-44 space-y-1 overflow-auto text-xs">
              {groupRenames.map(([from, to]) => (
                <li key={from} className="flex flex-wrap items-center gap-2">
                  <code className="break-all">{from}</code>
                  <span>→</span>
                  <code className="break-all font-medium text-brand-600 dark:text-brand-300">
                    {to}
                  </code>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-52 flex-1">
            <input
              type="text"
              aria-label={d("searchDiff")}
              placeholder={d("searchDiff")}
              value={ui.diffQuery}
              onChange={(event) => {
                const value = event.target.value;
                onUpdateUI((next) => {
                  next.diffQuery = value;
                });
                setPage(1);
              }}
              className="h-9 w-full rounded-lg border border-gray-300 bg-white ps-3 pe-8 text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
            {ui.diffQuery && (
              <button
                type="button"
                aria-label={t("common.reset")}
                onClick={() => {
                  onUpdateUI((next) => {
                    next.diffQuery = "";
                  });
                  setPage(1);
                }}
                className="absolute inset-y-0 end-0 grid w-8 place-items-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <CloseLineIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
          <div className="w-36 shrink-0">
            <SimpleSelect
              ariaLabel={d("field")}
              value={ui.diffKind}
              options={kindOptions}
              onChange={(value) => {
                onUpdateUI((next) => {
                  next.diffKind = String(value);
                });
                setPage(1);
              }}
            />
          </div>
          <div
            role="group"
            className="inline-flex shrink-0 rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
          >
            <button
              type="button"
              aria-pressed={!ui.jsonDiff}
              onClick={() =>
                onUpdateUI((next) => {
                  next.jsonDiff = false;
                })
              }
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                !ui.jsonDiff
                  ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {d("structuredDiff")}
            </button>
            <button
              type="button"
              aria-pressed={ui.jsonDiff}
              onClick={() =>
                onUpdateUI((next) => {
                  next.jsonDiff = true;
                })
              }
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                ui.jsonDiff
                  ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {d("jsonDiff")}
            </button>
          </div>
        </div>

        {loading ? (
          <div
            aria-busy="true"
            className="space-y-3 py-2"
            data-testid="catalog-diff-skeleton"
          >
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="grid grid-cols-1 gap-3 border-b border-gray-200 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px] dark:border-gray-800"
              >
                <div className="h-5 w-40 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-12 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-5 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            ))}
          </div>
        ) : ui.jsonDiff ? (
          <div className="space-y-3">
            <p className="text-[13px] text-gray-500 dark:text-gray-400">
              {d("jsonCompareHint")}
            </p>
            <CatalogJsonCompare
              local={document}
              online={online}
              changes={filtered}
              filterActive={!!ui.diffQuery || !!ui.diffKind}
            />
          </div>
        ) : (
          <div>
            <div className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px] gap-4 border-b border-gray-200 py-3 text-sm font-medium text-gray-500 md:grid dark:border-gray-800 dark:text-gray-400">
              <span>{d("field")}</span>
              <span>{d("localDraft")}</span>
              <span>{d("onlineLatest")}</span>
              <span>{d("actions")}</span>
            </div>
            {rows.map((c) => (
              <div
                key={JSON.stringify(c.path)}
                data-testid="catalog-diff-row"
                data-change-kind={c.kind}
                className="grid grid-cols-1 gap-4 border-b border-gray-200 py-3.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_110px] dark:border-gray-800"
              >
                <div className="min-w-0 space-y-1">
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${
                      c.kind === "added"
                        ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"
                        : c.kind === "deleted"
                          ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300"
                          : "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                    }`}
                  >
                    {d(c.kind)}
                  </span>
                  <code
                    className="block text-xs break-words text-gray-700 dark:text-gray-300"
                    title={c.path.join(" / ")}
                  >
                    {catalogPathLabel(c.path)}
                  </code>
                </div>
                <pre className="m-0 max-h-60 min-w-0 overflow-auto rounded-md bg-emerald-50 p-3 text-[13px] break-words whitespace-pre-wrap text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {displayValue(c.after)}
                </pre>
                <pre className="m-0 max-h-60 min-w-0 overflow-auto rounded-md bg-error-50 p-3 text-[13px] break-words whitespace-pre-wrap text-error-950 dark:bg-error-950/40 dark:text-error-200">
                  {displayValue(c.before)}
                </pre>
                <div className="min-w-0">
                  <button
                    type="button"
                    disabled={disabled || !!ui.buffer}
                    onClick={() => onRevertChange(c.path, c.before)}
                    className="text-sm text-brand-600 hover:underline disabled:cursor-not-allowed disabled:opacity-40 dark:text-brand-300"
                  >
                    {actionLabel(c)}
                  </button>
                </div>
              </div>
            ))}
            {!filtered.length && (
              <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                {d(changes.length ? "noMatchingDifferences" : "noDifferences")}
              </p>
            )}
            {filtered.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
                  {t("table.total", { count: filtered.length })}
                </span>
                <div className="flex items-center gap-2">
                  <SimpleSelect
                    ariaLabel={t("table.pageSize")}
                    className="w-28"
                    compact
                    value={pageSize}
                    onChange={(v) => changeDiffPage(1, Number(v))}
                    options={[10, 20, 50, 100].map((size) => ({
                      value: size,
                      label: `${size} / ${t("table.page")}`,
                    }))}
                  />
                  <button
                    type="button"
                    aria-label={t("table.previousPage")}
                    className={pageButtonClass}
                    disabled={page <= 1}
                    onClick={() => changeDiffPage(page - 1)}
                  >
                    <ChevronLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
                  </button>
                  <span className="px-2 text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {page} / {pages}
                  </span>
                  <button
                    type="button"
                    aria-label={t("table.nextPage")}
                    className={pageButtonClass}
                    disabled={page >= pages}
                    onClick={() => changeDiffPage(page + 1)}
                  >
                    <ChevronLeftIcon aria-hidden="true" className="size-4 rotate-180 rtl:rotate-0" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className={`${cardClass} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white/90">
            {d("validation")}
          </h3>
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
              errorCount > 0
                ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300"
                : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"
            }`}
          >
            {d("errors")} {errorCount} · {d("warnings")} {warningCount}
          </span>
        </div>
        <p className="text-[13px] text-gray-500 dark:text-gray-400">
          {d("validationHint")}
        </p>
        <div
          data-testid="catalog-validation-errors"
          role={errorCount > 0 ? "alert" : undefined}
          className="divide-y divide-gray-200 dark:divide-gray-800"
        >
          {problems.slice(0, 30).map((problem, index) => (
            <div
              key={index}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
            >
              <span
                className={
                  problem.warning
                    ? "text-warning-700 dark:text-warning-300"
                    : "text-error-600 dark:text-error-400"
                }
              >
                {d(problem.code)} ·{" "}
                <code className="text-xs break-all">{problem.path.join(" / ")}</code>
              </span>
              <button
                type="button"
                onClick={() => locate(problem)}
                className="shrink-0 text-sm text-brand-600 hover:underline dark:text-brand-300"
              >
                {d("locate")}
              </button>
            </div>
          ))}
        </div>
        {!problems.length && (
          <p className="text-sm text-success-700 dark:text-success-400">
            {d("valid")}
          </p>
        )}
        {problems.length > 30 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {d("moreProblems")} {problems.length - 30}
          </p>
        )}
      </section>
    </div>
  );
}
