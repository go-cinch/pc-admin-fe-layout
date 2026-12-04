import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import PageMeta from "@/components/common/PageMeta";
import Button from "@/components/ui/button/Button";
import { PlusLineIcon } from "@/icons";
import { useAuth } from "@/context/AuthContext";
import { adminDate } from "@/utils/admin/model";
import {
  createTemplate,
  listTemplates,
  removeTemplate,
  type MailCategory,
  type MailTemplatePage,
} from "@/api/mailTemplates";
import { panelClass, useAdminTimezone } from "../admin-ui";
import ResultToolbar, {
  type Density,
  type TableSettings,
} from "../ResultToolbar";
import SearchFilterInput from "../SearchFilterInput";
import { emptyContent } from "./content";
import Editor from "./Editor";
import { ConfirmAction } from "./Dialog";

const categories: MailCategory[] = [
  "verification",
  "confirmation",
  "security",
  "notification",
];
const selectClass =
  "rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const columns = [
  { key: "name", width: "w-[18%]", placeholder: "w-3/4" },
  { key: "templateID", width: "w-[22%]", placeholder: "w-5/6" },
  { key: "category", width: "w-[14%]", placeholder: "w-16" },
  { key: "status", width: "w-[12%]", placeholder: "w-12" },
  { key: "version", width: "w-[8%]", placeholder: "w-5" },
  { key: "updatedAt", width: "w-[12%]", placeholder: "w-24" },
  { key: "operation", width: "w-[14%]", placeholder: "w-16" },
] as const;

const toolbarColumns = columns.map(({ key }) => ({
  key,
  label: "mail." + key,
}));

async function searchSuggestions(query: string, signal: AbortSignal) {
  const options = await listTemplates(
    new URLSearchParams({ p: "1", s: "8", q: query }),
    signal,
  );
  const needle = query.toLowerCase();
  return options.items
    .flatMap((template) => [template.name, template.template_id])
    .filter((candidate) => candidate.toLowerCase().includes(needle));
}

export default function MailTemplates() {
  const { t } = useTranslation();
  const { canButton } = useAuth();
  const timezone = useAdminTimezone();
  const can = (op: string) => canButton("admin:btn:system:mail-template:" + op);
  const [params, setParams] = useSearchParams();
  const id = Number(params.get("template")) || 0;
  const [search, setSearch] = useState("");
  const searchTimer = useRef<number | undefined>(undefined);
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [revision, setRevision] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [density, setDensity] = useState<Density>("default");
  const [visible, setVisible] = useState<string[]>(
    columns.map(({ key }) => key),
  );
  const [tableSettings, setTableSettings] = useState<TableSettings>({
    bordered: false,
    striped: false,
    sticky: true,
  });
  const [result, setResult] = useState<MailTemplatePage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<number>();
  const [pending, setPending] = useState(false);
  const attempt = useRef<{ id: string; key: string; name: string } | null>(
    null,
  );
  useEffect(() => () => window.clearTimeout(searchTimer.current), [id]);

  function commitSearch(value: string) {
    window.clearTimeout(searchTimer.current);
    setQ(value.trim());
    setPage(1);
    setRevision((current) => current + 1);
  }

  async function createDraft() {
    if (pending || !can("create")) return;
    attempt.current ??= {
      id: "draft." + crypto.randomUUID(),
      key: crypto.randomUUID(),
      name: t("mail.untitled"),
    };
    const { id, key, name } = attempt.current;
    setPending(true);
    setError("");
    try {
      const created = await createTemplate(
        {
          template_id: id,
          name,
          category: "notification",
          content: emptyContent(),
        },
        key,
      );
      attempt.current = null;
      setParams({ template: String(created.id) });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("mail.createFailed"));
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    if (!fullscreen) return;
    const exitOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", exitOnEscape);
    return () => window.removeEventListener("keydown", exitOnEscape);
  }, [fullscreen]);

  useEffect(() => {
    if (id) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ p: String(page), s: String(size) });
    if (q) query.set("q", q);
    if (category) query.set("category", category);
    setLoading(true);
    setError("");
    listTemplates(query, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, page, size, q, category, revision]);
  const title = t("mail.title");
  const [navigation, setNavigation] = useState<number[]>([]);
  const [navigationError, setNavigationError] = useState(false);
  const [navigationRetry, setNavigationRetry] = useState(0);
  useEffect(() => {
    if (!id) {
      setNavigation([]);
      return;
    }
    const controller = new AbortController();
    setNavigationError(false);
    async function list() {
      const ids: number[] = [];
      for (let p = 1; ; p++) {
        const query = new URLSearchParams({ p: String(p), s: "100" });
        if (q) query.set("q", q);
        if (category) query.set("category", category);
        const result = await listTemplates(query, controller.signal);
        if (controller.signal.aborted) return;
        ids.push(...result.items.map((row) => row.id));
        if (!result.items.length || result.p * result.s >= result.t) break;
      }
      if (!ids.includes(id)) ids.unshift(id);
      setNavigation([...new Set(ids)]);
    }
    void list().catch(() => {
      if (!controller.signal.aborted) setNavigationError(true);
    });
    return () => controller.abort();
  }, [id, q, category, navigationRetry]);
  const currentIndex = navigation.indexOf(id);
  const displayedColumns = columns.filter(({ key }) => visible.includes(key));
  const pageCount = Math.max(1, Math.ceil((result?.t ?? 0) / size));
  const padding =
    density === "compact"
      ? "px-3 py-1.5"
      : density === "loose"
        ? "px-3 py-4"
        : "p-3";
  const cellClass =
    padding +
    (tableSettings.bordered
      ? " border-e border-gray-200 dark:border-gray-800"
      : "");
  if (id > 0)
    return (
      <Editor
        key={id}
        id={id}
        editable={can("edit")}
        publishable={can("publish")}
        previous={currentIndex > 0 ? navigation[currentIndex - 1] : undefined}
        next={currentIndex >= 0 ? navigation[currentIndex + 1] : undefined}
        navigate={(target) => setParams({ template: String(target) })}
        navigationError={navigationError}
        retryNavigation={() => setNavigationRetry((n) => n + 1)}
        back={() => setParams({})}
      />
    );
  return (
    <>
      <PageMeta title={title} description={title} />
      <div
        className={
          fullscreen
            ? "fixed inset-0 z-[1000] overflow-auto bg-gray-50 p-4 dark:bg-gray-950"
            : ""
        }
      >
        <form
          className={panelClass + " mb-4 flex flex-wrap items-center gap-x-4 gap-y-3"}
          onSubmit={(e) => {
            e.preventDefault();
            commitSearch(search);
          }}
        >
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <span aria-hidden="true" className="shrink-0 text-sm after:content-[':']">{t("mail.name")}</span>
            <div className="min-w-0 flex-1 sm:w-70">
            <SearchFilterInput
              resource="mail-template"
              fieldKey="keyword"
              label={t("mail.searchPlaceholder")}
              value={search}
              onChange={(value) => {
                window.clearTimeout(searchTimer.current);
                setSearch(value);
              }}
              onCommit={(value) => {
                window.clearTimeout(searchTimer.current);
                if (value.trim() !== q) {
                  searchTimer.current = window.setTimeout(
                    () => commitSearch(value),
                    160,
                  );
                }
              }}
              loadSuggestions={searchSuggestions}
            />
            </div>
          </div>
          <label className="flex w-full items-center gap-2 text-sm sm:w-auto">
            <span className="shrink-0 after:content-[':']">{t("mail.category")}</span>
            <select
              aria-label={t("mail.category")}
              className="h-8 min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2.5 text-gray-800 sm:w-40 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t("mail.selectCategory")}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {t("mail." + c)}
                </option>
              ))}
            </select>
          </label>
          <div className="ms-auto flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={() => {
                setSearch("");
                setCategory("");
                commitSearch("");
              }}
            >
              {t("mail.reset")}
            </Button>
            <Button size="compact" type="submit">{t("mail.query")}</Button>
          </div>
        </form>
        <section className={panelClass}>
          <div className="mb-4 flex items-center justify-between">
            {can("create") && (
              <Button
                onClick={() => void createDraft()}
                disabled={pending}
                size="compact"
                startIcon={<PlusLineIcon className="size-4" aria-hidden="true" />}
              >
                {t("mail.create")}
              </Button>
            )}
            <ResultToolbar
              canRefresh={can("refresh")}
              loading={loading}
              refresh={() => setRevision((n) => n + 1)}
              density={density}
              setDensity={setDensity}
              fullscreen={fullscreen}
              toggleFullscreen={() => setFullscreen((value) => !value)}
              columns={toolbarColumns}
              visible={visible}
              setVisible={setVisible}
              settings={tableSettings}
              setSettings={setTableSettings}
            />
          </div>
          {error && (
            <p role="alert">
              {error}{" "}
              <button onClick={() => setRevision((n) => n + 1)}>
                {t("mail.retry")}
              </button>
            </p>
          )}
          <div
            className="h-[clamp(14rem,calc(100dvh-35rem),42rem)] overflow-auto"
            aria-busy={loading}
          >
            <table className="w-full min-w-[46rem] table-fixed text-start text-sm">
              <thead
                className={`${tableSettings.sticky ? "sticky top-0 z-1" : ""} bg-gray-50 dark:bg-gray-900`}
              >
                <tr>
                  {displayedColumns.map(({ key, width }) => (
                    <th
                      className={`${width} ${cellClass} border-b border-gray-200 text-start dark:border-gray-700`}
                      key={key}
                    >
                      {t("mail." + key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading &&
                  !result &&
                  Array.from({ length: size }, (_, row) => (
                    <tr
                      key={row}
                      aria-hidden="true"
                      className="h-[45px] border-b border-gray-100 dark:border-gray-800"
                    >
                      {displayedColumns.map(({ key, placeholder }) => (
                        <td key={key} className={cellClass}>
                          <span
                            className={
                              placeholder +
                              " block h-3 max-w-full rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                {result?.items.map((row, index) => (
                  <tr
                    key={row.id}
                    data-row-key={row.id}
                    className={`border-b border-gray-100 dark:border-gray-800 ${tableSettings.striped && index % 2 === 1 ? "bg-gray-50 dark:bg-white/3" : ""}`}
                  >
                    {visible.includes("name") && (
                      <td className={cellClass + " break-words"}>{row.name}</td>
                    )}
                    {visible.includes("templateID") && (
                      <td className={cellClass + " font-mono break-all"}>
                        {row.template_id}
                      </td>
                    )}
                    {visible.includes("category") && (
                      <td className={cellClass}>{t("mail." + row.category)}</td>
                    )}
                    {visible.includes("status") && (
                      <td className={cellClass}>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${row.has_draft ? "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400" : "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400"}`}
                        >
                          {t(
                            "mail." +
                              (row.published_version
                                ? row.has_draft
                                  ? "pending"
                                  : "published"
                                : "draft"),
                          )}
                        </span>
                      </td>
                    )}
                    {visible.includes("version") && (
                      <td className={cellClass}>
                        {row.published_version
                          ? `v${row.published_version}`
                          : "—"}
                      </td>
                    )}
                    {visible.includes("updatedAt") && (
                      <td className={cellClass}>
                        {adminDate(row.updated_at, timezone)}
                      </td>
                    )}
                    {visible.includes("operation") && (
                      <td className={cellClass + " space-x-4"}>
                        <button
                          className="text-brand-500"
                          onClick={() =>
                            setParams({ template: String(row.id) })
                          }
                        >
                          {t(can("edit") ? "mail.edit" : "mail.view")}
                        </button>
                        {can("delete") && (
                          <button
                            className="text-error-500"
                            disabled={pending}
                            onClick={() => setDeleting(row.id)}
                          >
                            {t("mail.delete")}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && !error && result?.t === 0 && (
              <p className="p-5 text-center">{t("common.none")}</p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
            <span
              role="status"
              className="text-sm text-gray-500 dark:text-gray-400"
            >
              {loading
                ? t("mail.loading")
                : t("mail.total", { count: result?.t ?? 0 })}
            </span>
            <Button
              variant="outline"
              disabled={loading || page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {t("mail.previous")}
            </Button>
            <Button
              variant="outline"
              disabled={loading || page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              {t("mail.next")}
            </Button>
            <select
              aria-label={t("table.pageSize")}
              className={selectClass}
              value={size}
              onChange={(event) => {
                setSize(Number(event.target.value));
                setPage(1);
              }}
            >
              {[10, 20, 50, 100].map((count) => (
                <option value={count} key={count}>
                  {count} / {t("table.page")}
                </option>
              ))}
            </select>
          </div>
        </section>
      </div>
      {deleting !== undefined && (
        <ConfirmAction
          title={t("mail.deleteConfirm")}
          action={t("mail.delete")}
          onCancel={() => setDeleting(undefined)}
          onConfirm={async () => {
            const target = deleting;
            setDeleting(undefined);
            setPending(true);
            try {
              await removeTemplate(target);
              setRevision((n) => n + 1);
            } catch (err) {
              setError(
                err instanceof Error ? err.message : t("mail.loadFailed"),
              );
            } finally {
              setPending(false);
            }
          }}
        />
      )}
    </>
  );
}
