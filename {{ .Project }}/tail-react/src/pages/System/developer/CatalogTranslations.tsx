import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Switch from "@/components/form/switch/Switch";
import { Modal } from "@/components/ui/modal";
import { ChevronLeftIcon, CloseLineIcon, InfoIcon } from "@/icons";
import { scrollPaginationToTop } from "@/utils/scrollToTop";
import { AButton } from "../admin-ui";
import SimpleSelect from "../SimpleSelect";
import { at, messageCategories, messagePaths, type Catalog, type EditorUI } from "./catalog-model";

type Filters = Pick<EditorUI, "category" | "messageQuery" | "messagePage" | "missingOnly">;

interface Props {
  catalog: Catalog;
  filters: Filters;
  canEdit: boolean;
  onChangeFilters: (patch: Partial<Filters>) => void;
  onChangeMessage: (locale: string, path: string[], translation: string) => void;
  onCreate: () => void;
  onDelete: (path: string[]) => void;
  onOpenResources: () => void;
}

const sectionClass = "rounded-lg border border-gray-200 p-4 dark:border-gray-700";
const pageButtonClass = "grid size-8 shrink-0 place-items-center rounded-md border border-gray-200 text-sm hover:bg-gray-100 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-white/5";

export default function CatalogTranslations({
  catalog,
  filters,
  canEdit,
  onChangeFilters,
  onChangeMessage,
  onCreate,
  onDelete,
  onOpenResources,
}: Props) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const rootRef = useRef<HTMLDivElement>(null);
  const [deleting, setDeleting] = useState<string[]>();
  const [pageSize, setPageSize] = useState(20);
  const category = messageCategories.includes(filters.category) ? filters.category : "frontend";
  const query = filters.messageQuery.trim().toLocaleLowerCase();
  const rows = Array.from(
    new Map(
      catalog.locales
        .flatMap(({ tag }) => messagePaths(catalog.messages[tag]?.[category]))
        .map(path => [JSON.stringify(path), path]),
    ).values(),
    path => {
      const key = path.join(".");
      const translations = catalog.locales.map(locale => ({
        locale: locale.tag,
        text: String(at(catalog.messages, [locale.tag, category, ...path]) ?? ""),
      }));
      return { key, path, translations, missing: translations.some(({ text }) => !text) };
    },
  ).filter(({ key, translations, missing }) =>
    (!filters.missingOnly || missing) &&
    (!query || [key, ...translations.map(({ text }) => text)]
      .some(value => value.toLocaleLowerCase().includes(query))),
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, filters.messagePage), pages);
  const shown = rows.slice((page - 1) * pageSize, page * pageSize);
  const filter = (patch: Partial<Filters>) => onChangeFilters({ ...patch, messagePage: 1 });

  const changePage = (nextPage: number, nextSize = pageSize) => {
    setPageSize(nextSize);
    onChangeFilters({ messagePage: nextPage });
    scrollPaginationToTop(rootRef.current);
  };

  return (
    <div ref={rootRef} className="space-y-4">
      <section aria-labelledby="developer-translations-heading">
        <h2 id="developer-translations-heading" className="text-lg font-semibold">{d("messages")}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{d("messagesDescription")}</p>
      </section>
      <div className="flex flex-wrap items-start gap-3 rounded-lg border border-brand-200 bg-brand-50 p-4 dark:border-brand-500/30 dark:bg-brand-500/10">
        <InfoIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-600 dark:text-brand-300" />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{d("resourceNamesShared")}</h3>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{d("resourceNamesSharedHint")}</p>
        </div>
        <button className="shrink-0 text-sm font-medium text-brand-600 hover:underline dark:text-brand-300" onClick={onOpenResources} type="button">
          {d("openResourceCatalog")}
        </button>
      </div>
      <div className={sectionClass}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-sm" id="developer-message-category">{d("category")}</span>
            <div aria-describedby="developer-message-category-hint" aria-labelledby="developer-message-category" className="inline-flex rounded-md bg-gray-100 p-0.5 dark:bg-white/5" role="group">
              {messageCategories.map(value => (
                <button
                  aria-pressed={category === value}
                  className="rounded px-3 py-1.5 text-sm aria-pressed:bg-white aria-pressed:text-brand-600 aria-pressed:shadow-theme-xs dark:aria-pressed:bg-gray-800 dark:aria-pressed:text-brand-300"
                  data-testid={`catalog-category-${value}`}
                  key={value}
                  onClick={() => filter({ category: value })}
                  type="button"
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-w-56 flex-1 items-center gap-2 text-sm">
            <label className="shrink-0" htmlFor="developer-message-query">{d("keyword")}</label>
            <span className="relative min-w-0 flex-1">
              <input
                aria-label={d("searchMessages")}
                className="h-8 w-full rounded-md border border-gray-300 bg-white ps-3 pe-8 text-sm text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                id="developer-message-query"
                onChange={event => filter({ messageQuery: event.target.value })}
                placeholder={d("searchMessages")}
                value={filters.messageQuery}
              />
              {filters.messageQuery && (
                <button
                  aria-label={t("common.reset")}
                  className="absolute inset-y-0 end-0 grid w-7 place-items-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                  onClick={() => filter({ messageQuery: "" })}
                  type="button"
                >
                  <CloseLineIcon aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </span>
          </div>
          <div className="shrink-0">
            <Switch
              ariaLabel={d("missingOnly")}
              checked={filters.missingOnly}
              label={d("missingOnly")}
              onChange={missingOnly => filter({ missingOnly })}
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400" id="developer-message-category-hint">
          {d(`messageCategoryHint.${category}`)}
        </p>
      </div>
      <section className={sectionClass}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <button
            className="rounded-md bg-brand-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            data-testid="add-message"
            disabled={!canEdit}
            onClick={onCreate}
            type="button"
          >
            {d("addMessage")}
          </button>
          {canEdit && <span className="text-xs text-gray-500 dark:text-gray-400">{d("inlineHint")}</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-160 text-start text-sm" data-testid="messages-table">
            <thead className="sticky top-0 z-10 bg-gray-50 dark:bg-gray-900">
              <tr>
                <th className="w-1/4 px-3 py-2 text-start whitespace-nowrap" scope="col">{d("messageKey")}</th>
                {catalog.locales.map(({ tag }) => (
                  <th className="min-w-40 px-3 py-2 text-start whitespace-nowrap" key={tag} scope="col">
                    {tag === "zh-CN" ? d("zh") : "English"}{" "}
                    <code className="text-xs font-normal text-gray-600 dark:text-gray-400">{tag}</code>
                  </th>
                ))}
                <th className="w-24 px-3 py-2 text-start whitespace-nowrap" scope="col">{d("status")}</th>
                <th className="w-20 px-3 py-2 text-start whitespace-nowrap" scope="col">{d("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ key, path, translations, missing }) => (
                <tr className="border-b border-gray-200 align-top dark:border-gray-700" data-message-key={key} key={key}>
                  <td className="px-3 py-2">
                    <code className="block wrap-anywhere">{key}</code>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{category}</span>
                  </td>
                  {translations.map(({ locale, text }) => (
                    <td className="px-3 py-2" key={locale}>
                      <textarea
                        aria-label={`${key} ${locale}`}
                        className={`max-h-24 min-h-8 w-full resize-none rounded-md border bg-white px-2 py-1.5 text-sm field-sizing-content disabled:opacity-60 dark:bg-gray-900 ${text ? "border-gray-300 dark:border-gray-700" : "border-warning-400 dark:border-warning-500/80"}`}
                        disabled={!canEdit}
                        onChange={event => onChangeMessage(locale, path, event.target.value)}
                        rows={1}
                        value={text}
                      />
                      {!text && <p className="text-xs text-warning-700 dark:text-warning-300">{d("translation")}</p>}
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-1 text-xs ${missing ? "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-300" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"}`}>
                      {d(missing ? "missing" : "complete")}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <button className="whitespace-nowrap text-error-600 hover:underline disabled:opacity-50 dark:text-error-400" disabled={!canEdit} onClick={() => setDeleting(path)} type="button">
                      {d("delete")}
                    </button>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr><td className="px-3 py-8 text-center text-gray-500 dark:text-gray-400" colSpan={catalog.locales.length + 3}>{d("empty")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
            {t("table.total", { count: rows.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <SimpleSelect
              ariaLabel={t("table.pageSize")}
              className="w-28"
              compact
              value={pageSize}
              onChange={(v) => changePage(1, Number(v))}
              options={[10, 20, 50, 100].map((size) => ({
                value: size,
                label: `${size} / ${t("table.page")}`,
              }))}
            />
            <button aria-label={t("table.previousPage")} className={pageButtonClass} disabled={page <= 1} onClick={() => changePage(page - 1)} type="button">
              <ChevronLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
            </button>
            {Array.from({ length: pages }, (_, index) => index + 1)
              .filter(number => pages <= 7 || number === 1 || number === pages || Math.abs(number - page) <= 1)
              .map((number, index, items) => (
                <span className="contents" key={number}>
                  {index > 0 && number - items[index - 1] > 1 && (
                    <span className="px-1 text-gray-400">…</span>
                  )}
                  <button
                    aria-current={number === page ? "page" : undefined}
                    className={`${pageButtonClass} ${number === page ? "border-brand-500 text-brand-600 dark:border-brand-500 dark:text-brand-300" : ""}`}
                    onClick={() => changePage(number)}
                    type="button"
                  >
                    {number}
                  </button>
                </span>
              ))}
            <button aria-label={t("table.nextPage")} className={pageButtonClass} disabled={page >= pages} onClick={() => changePage(page + 1)} type="button">
              <ChevronLeftIcon aria-hidden="true" className="size-4 rotate-180 rtl:rotate-0" />
            </button>
          </div>
        </div>
      </section>
      <Modal
        ariaLabel={d("deleteConfirm")}
        className="mx-4 max-w-lg p-6"
        closeLabel={t("common.close")}
        isOpen={!!deleting}
        onClose={() => setDeleting(undefined)}
      >
        <h2 className="pe-12 text-lg font-semibold">{d("deleteConfirm")}</h2>
        <p className="mt-3 wrap-anywhere">{deleting?.join(".")}</p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton onClick={() => setDeleting(undefined)}>{d("cancel")}</AButton>
          <AButton danger onClick={() => {
            if (canEdit && deleting) onDelete(deleting);
            setDeleting(undefined);
          }}>
            {d("delete")}
          </AButton>
        </div>
      </Modal>
    </div>
  );
}
