import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Checkbox from "@/components/form/input/Checkbox";
import {
  BoxIcon,
  CloseLineIcon,
  FolderIcon,
  InfoIcon,
  Link2Icon,
  PlusIcon,
} from "@/icons";
import {
  resourceBreadcrumb,
  resourceTree,
} from "../components/resource-catalog";
type ResourceTreeItem = ReturnType<typeof resourceTree>[number];
import {
  availableReferenceOperations,
  canReferenceResource,
  referencedOperations,
} from "../components/resource-references";
import { text, type Catalog, type ResourceEditor } from "./catalog-model";
import { fieldClass } from "./ResourceEditor";

interface Props {
  catalog: Catalog;
  scope: string;
  draft: ResourceEditor;
  disabled: boolean;
  onChange: (patch: Partial<ResourceEditor>) => void;
}

export default function ResourceReferencePicker({
  catalog,
  scope,
  draft,
  disabled,
  onChange,
}: Props) {
  const { t, i18n } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  const [query, setQuery] = useState("");
  const [pendingReference, setPendingReference] = useState("");
  const [pendingOperations, setPendingOperations] = useState<string[]>([]);

  const label = (key: string) =>
    text(catalog, locale, "resources", key) ||
    text(catalog, "en-US", "resources", key) ||
    key;
  const breadcrumb = (key: string) =>
    resourceBreadcrumb(catalog.resource_catalog, key, label);

  const candidateCatalog = useMemo(
    () => ({
      ...catalog.resource_catalog,
      resources: {
        ...catalog.resource_catalog.resources,
        [draft.key]: {
          kind: "directory" as const,
          sort: draft.sort,
          parent: draft.parent || undefined,
          references: draft.references,
          reference_operations: draft.referenceOperations,
        },
      },
    }),
    [catalog.resource_catalog, draft],
  );

  const tree = useMemo(
    () => resourceTree(catalog.resource_catalog, scope, query, label),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, scope, query, locale],
  );

  const availableOps = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(catalog.resource_catalog.resources).map((key) => [
          key,
          availableReferenceOperations(candidateCatalog, key),
        ]),
      ),
    [catalog.resource_catalog.resources, candidateCatalog],
  );

  const isReferenced = (key: string) => draft.references.includes(key);
  const canAdd = (key: string) =>
    canReferenceResource(candidateCatalog, draft.key, key);
  const isDirectory = (key: string) =>
    catalog.resource_catalog.resources[key]?.kind === "directory";
  const selectedOperations = (key: string) =>
    isReferenced(key)
      ? (draft.referenceOperations?.[key] ??
        referencedOperations(candidateCatalog, draft.key, key))
      : [];

  function remove(key: string) {
    if (disabled) return;
    const nextOps = { ...(draft.referenceOperations ?? {}) };
    delete nextOps[key];
    onChange({
      references: draft.references.filter((target) => target !== key),
      referenceOperations: nextOps,
    });
  }

  function toggleOperation(key: string, operation: string, checked: boolean) {
    if (disabled || !isReferenced(key)) return;
    if (checked && !availableOps[key]?.includes(operation)) return;
    const previous = selectedOperations(key);
    const nextSelected = catalog.operations.filter((op) =>
      op === operation ? checked : previous.includes(op),
    );
    if (nextSelected.length === 0) {
      remove(key);
      return;
    }
    onChange({
      referenceOperations: {
        ...(draft.referenceOperations ?? {}),
        [key]: nextSelected,
      },
    });
  }

  function cancelAdd() {
    setPendingReference("");
    setPendingOperations([]);
  }

  function beginAdd(key: string) {
    if (disabled || isReferenced(key) || !canAdd(key) || !availableOps[key]?.length)
      return;
    setPendingReference(key);
    setPendingOperations([]);
  }

  function togglePending(operation: string, checked: boolean) {
    if (disabled) return;
    setPendingOperations((prev) =>
      catalog.operations.filter((op) =>
        op === operation ? checked : prev.includes(op),
      ),
    );
  }

  function confirmAdd() {
    const key = pendingReference;
    if (
      disabled ||
      !key ||
      isReferenced(key) ||
      !canAdd(key) ||
      pendingOperations.length === 0 ||
      pendingOperations.some((op) => !availableOps[key]?.includes(op))
    )
      return;
    onChange({
      references: [...draft.references, key],
      referenceOperations: {
        ...(draft.referenceOperations ?? {}),
        [key]: [...pendingOperations],
      },
    });
    cancelAdd();
  }

  function renderNodes(items: ResourceTreeItem[], depth = 0): ReactNode {
    return (
      <ul className={depth > 0 ? "ms-4 mt-1 space-y-1 border-s border-gray-200 ps-3 dark:border-gray-700" : "space-y-1"}>
        {items.map((item) => {
          const key = String(item.key);
          const referenced = isReferenced(key);
          const addable = canAdd(key);
          const ops = availableOps[key] ?? [];
          return (
            <li key={key}>
              <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-white/[0.03]">
                <span
                  className="flex min-w-[100px] flex-1 items-center gap-2 break-words"
                  title={breadcrumb(key)}
                >
                  {isDirectory(key) ? (
                    <FolderIcon aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                  ) : (
                    <BoxIcon aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                  )}
                  <span>{item.title}</span>
                </span>
                {referenced ? (
                  <span className="inline-flex items-center rounded border border-dashed border-gray-300 px-1.5 py-0.5 text-xs text-gray-600 dark:border-gray-600 dark:text-gray-300">
                    {d("referenceAdded")}
                  </span>
                ) : addable ? (
                  <button
                    type="button"
                    disabled={disabled || !ops.length}
                    title={ops.length ? undefined : d("referenceNoOperations")}
                    aria-label={`${d("addReference")} ${breadcrumb(key)}`}
                    aria-expanded={pendingReference === key}
                    onClick={() => beginAdd(key)}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-600 hover:underline disabled:cursor-not-allowed disabled:opacity-40 dark:text-brand-300"
                  >
                    <PlusIcon aria-hidden="true" className="size-3.5" />
                    {d("addReference")}
                  </button>
                ) : (
                  <span
                    className="text-xs text-gray-400 dark:text-gray-500"
                    title={d("referenceUnavailableHint")}
                  >
                    {d("referenceUnavailable")}
                  </span>
                )}

                {referenced && (
                  <div
                    className="mt-1 flex w-full flex-wrap items-center gap-3 ps-5"
                    aria-label={`${label(key)} / ${d("operation")}`}
                  >
                    {catalog.operations.map((operation) => {
                      const checked = selectedOperations(key).includes(operation);
                      const opDisabled =
                        disabled || ((!addable || !ops.includes(operation)) && !checked);
                      return (
                        <Checkbox
                          key={operation}
                          checked={checked}
                          disabled={opDisabled}
                          ariaLabel={`${breadcrumb(key)} / ${t(`operations.${operation}`, { defaultValue: operation })}`}
                          label={t(`operations.${operation}`, { defaultValue: operation })}
                          onChange={(next) => toggleOperation(key, operation, next)}
                        />
                      );
                    })}
                  </div>
                )}

                {!referenced && pendingReference === key && (
                  <div className="mt-1.5 w-full space-y-2 rounded-lg border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
                    <strong className="block text-xs font-medium text-gray-800 dark:text-gray-100">
                      {d("referenceOperationsTitle")}
                    </strong>
                    <div className="flex flex-wrap items-center gap-3">
                      {catalog.operations.map((operation) => (
                        <Checkbox
                          key={operation}
                          checked={pendingOperations.includes(operation)}
                          disabled={disabled || !ops.includes(operation)}
                          ariaLabel={`${breadcrumb(key)} / ${t(`operations.${operation}`, { defaultValue: operation })}`}
                          label={t(`operations.${operation}`, { defaultValue: operation })}
                          onChange={(next) => togglePending(operation, next)}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="me-auto text-xs text-gray-500 dark:text-gray-400">
                        {d("referenceChooseOperations")}
                      </span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={cancelAdd}
                        className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                      >
                        {d("cancel")}
                      </button>
                      <button
                        type="button"
                        disabled={disabled || !pendingOperations.length}
                        onClick={confirmAdd}
                        className="rounded-md bg-brand-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-600 disabled:opacity-40"
                      >
                        {d("confirmAddReference")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {!!item.children?.length && renderNodes(item.children, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section
      className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700"
      data-testid="resource-reference-picker"
    >
      <div className="flex items-start gap-2.5 rounded-lg border border-brand-200 bg-brand-50 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
        <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-600 dark:text-brand-300" />
        <div className="min-w-0 text-xs leading-relaxed">
          <div className="font-medium text-gray-900 dark:text-white/90">
            {d("referenceOperationsTitle")}
          </div>
          <p className="mt-0.5 text-gray-600 dark:text-gray-300">
            {d("referencePermissionHint")}
          </p>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        {d("referencePickerHint")}
      </p>

      <div className="relative">
        <input
          type="text"
          value={query}
          disabled={disabled}
          placeholder={d("searchReferences")}
          aria-label={d("searchReferences")}
          className={`${fieldClass} pe-8`}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            type="button"
            aria-label={t("common.reset")}
            onClick={() => setQuery("")}
            className="absolute inset-y-0 end-0 grid w-8 place-items-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <CloseLineIcon aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      <div className="max-h-80 overflow-auto">
        {tree.length ? (
          renderNodes(tree)
        ) : (
          <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
            {d("noReferenceMatches")}
          </p>
        )}
      </div>

      <div className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-700">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <strong className="font-semibold text-gray-800 dark:text-gray-200">
            {d("selectedReferences")} {draft.references.length}
          </strong>
          <span className="text-gray-500 dark:text-gray-400">
            {d("referenceSelectedOperationsHint")}
          </span>
        </div>
        {draft.references.map((key) => (
          <div
            key={key}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-gray-300 px-2.5 py-2 text-sm dark:border-gray-700"
          >
            <Link2Icon aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
            <span className="min-w-0 flex-1 break-words text-gray-800 dark:text-gray-200">
              {breadcrumb(key)}
            </span>
            <div className="flex flex-wrap gap-1">
              {selectedOperations(key).map((op) => (
                <span
                  key={op}
                  className="inline-flex items-center rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                >
                  {t(`operations.${op}`, { defaultValue: op })}
                </span>
              ))}
            </div>
            <button
              type="button"
              disabled={disabled}
              aria-label={`${d("removeReference")} ${breadcrumb(key)}`}
              onClick={() => remove(key)}
              className="shrink-0 text-xs text-gray-500 hover:text-error-600 disabled:opacity-40 dark:text-gray-400 dark:hover:text-error-400"
            >
              {d("removeReference")}
            </button>
          </div>
        ))}
        {!draft.references.length && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {d("noReferences")}
          </p>
        )}
      </div>
    </section>
  );
}
