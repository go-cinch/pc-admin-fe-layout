import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Switch from "@/components/form/switch/Switch";
import { Modal } from "@/components/ui/modal";
import {
  CircleAlertIcon,
  GripVerticalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashBinIcon,
} from "@/icons";
import { getAdminSummary } from "@/utils/admin/service";
import type { SummaryGroup } from "@/utils/admin/model";
import { AButton } from "../admin-ui";
import {
  ActionGroupCatalogError,
  applyGroupOrder,
  changePermissionGroup,
  groupNames,
  groupWords,
  isValidActionGroup,
  pendingGroupRenames,
  recordGroupRename,
  removePermissionGroup,
  type PermissionGroupType,
} from "../components/action-group-model";
import type { Catalog, Draft } from "./catalog-model";
import groupPreview from "./data/permission-groups.json";
import { fieldClass } from "./ResourceEditor";

interface Props {
  base: Catalog;
  catalog: Catalog;
  draft: Draft;
  active: boolean;
  disabled: boolean;
  onUpdate: (mutate: (draft: Draft) => void) => void;
  onRefreshCatalog: () => void;
}

const previewGroups = import.meta.env.DEV ? groupPreview.groups : [];
const previewGroup = (word: string) =>
  previewGroups.find((group) => group.key === word);

export default function CatalogGroups({
  base,
  catalog,
  draft,
  active,
  disabled,
  onUpdate,
  onRefreshCatalog,
}: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  const ui = draft.ui;

  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [counts, setCounts] = useState<SummaryGroup[]>([]);
  const [dragged, setDragged] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{
    key: string;
    edge: "before" | "after";
  }>();
  const [formFailed, setFormFailed] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState("");
  const ignoreClick = useRef(false);
  const loadedRef = useRef(false);

  const editing = ui.groupEditor !== null;
  const original = ui.groupEditor?.original || undefined;
  const editable = !disabled && !loading && !failed;

  const namesForGroup = useCallback(
    (word: string) => {
      const names = groupNames(catalog, word);
      const fallback = previewGroup(word)?.names as
        | Record<string, string>
        | undefined;
      return Object.fromEntries(
        catalog.locales.map((l) => [l.tag, names[l.tag] || fallback?.[l.tag] || ""]),
      );
    },
    [catalog],
  );

  const pendingRenames = useMemo(
    () => pendingGroupRenames(base, catalog, ui.groupRenames),
    [base, catalog, ui.groupRenames],
  );

  const groups = useMemo(() => {
    const usage = new Map<string, number>();
    for (const group of counts) {
      const key = pendingRenames[group.name] ?? group.name;
      usage.set(key, (usage.get(key) ?? 0) + group.count);
    }
    const words = [...new Set([...usage.keys(), ...groupWords(catalog)])];
    return applyGroupOrder(
      words.map((name) => ({ name, count: usage.get(name) ?? 0 })),
      catalog.group_order ?? [],
    );
  }, [counts, pendingRenames, catalog]);

  const totalCount = useMemo(
    () => counts.reduce((sum, g) => sum + g.count, 0),
    [counts],
  );

  const selected = ui.group || undefined;
  const current = groups.find((g) => g.name === selected);

  const displayName = useCallback(
    (word: string) => {
      const values = namesForGroup(word);
      return (
        values[locale] ||
        values[catalog.default_locale] ||
        Object.values(values).find(Boolean) ||
        word
      );
    },
    [namesForGroup, locale, catalog.default_locale],
  );

  useEffect(() => {
    if (!editing && groups.length && !groups.some((g) => g.name === selected)) {
      onUpdate((d) => {
        d.ui.group = groups[0]?.name ?? "";
      });
    }
  }, [editing, groups, selected, onUpdate]);

  const refreshCounts = useCallback(async () => {
    onRefreshCatalog();
    setLoading(true);
    setFailed(false);
    try {
      const summary = await getAdminSummary("action");
      setCounts(summary.groups);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      loadedRef.current = true;
    }
  }, [onRefreshCatalog]);

  useEffect(() => {
    if (active && !editing) {
      void refreshCounts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function groupType(word: string): PermissionGroupType {
    return (
      ui.groupTypes[word] ??
      (previewGroup(word)?.type as PermissionGroupType | undefined) ??
      0
    );
  }

  function groupTypeLabel(word: string) {
    const keys = [
      "action-editor.groupTypeNormal",
      "action-editor.groupTypeDefault",
      "action-editor.groupTypeRisk",
    ];
    return t(keys[groupType(word)] ?? keys[0]);
  }

  function startEdit(word?: string) {
    setFormFailed("");
    setDuplicate(false);
    onUpdate((d) => {
      d.ui.groupEditor = {
        original: word ?? "",
        word: word ?? "",
        names: word ? namesForGroup(word) : {},
        type: word ? groupType(word) : 0,
        isDefault: word ? catalog.group_defaults?.[word] === true : false,
        attempted: false,
      };
    });
  }

  const existingWords = useMemo(
    () => [
      ...new Set([
        ...groups.map((g) => g.name),
        ...Object.entries(ui.groupRenames)
          .filter(([, to]) => to !== original)
          .map(([from]) => from),
      ]),
    ],
    [groups, ui.groupRenames, original],
  );

  function saveOrder(order: string[]) {
    if (order.every((key, i) => key === groups[i]?.name)) return;
    onUpdate((d) => {
      d.document.group_order = order;
    });
  }

  function handleSaveGroup() {
    if (!editable || !ui.groupEditor) return;
    const editor = ui.groupEditor;
    const trimmedWord = editor.word.trim();
    const invalidWord = !isValidActionGroup(
      trimmedWord,
      original?.split(":")[0],
    );
    const isDup =
      duplicate ||
      (trimmedWord !== original && existingWords.includes(trimmedWord));
    const missingDefault = !editor.names[catalog.default_locale]?.trim();

    onUpdate((d) => {
      if (d.ui.groupEditor) d.ui.groupEditor.attempted = true;
    });
    setFormFailed("");
    if (invalidWord || isDup || missingDefault) return;

    try {
      const next = changePermissionGroup(
        catalog,
        original,
        trimmedWord,
        editor.names,
        editor.isDefault ?? false,
      );
      onUpdate((d) => {
        d.document = next;
        if (original && original !== trimmedWord) {
          delete d.ui.groupTypes[original];
          d.ui.groupRenames = recordGroupRename(
            d.ui.groupRenames,
            original,
            trimmedWord,
          );
        }
        d.ui.groupTypes[trimmedWord] = editor.type ?? 0;
        d.ui.group = trimmedWord;
        d.ui.groupEditor = null;
      });
    } catch (error) {
      if (error instanceof ActionGroupCatalogError) {
        if (error.reason === "groupExists") setDuplicate(true);
        else setFormFailed(error.reason);
      } else {
        setFormFailed("groupUpdateFailed");
      }
    }
  }

  const editorWordError = (() => {
    const editor = ui.groupEditor;
    if (!editor?.attempted) return "";
    const trimmed = editor.word.trim();
    if (!isValidActionGroup(trimmed, original?.split(":")[0])) {
      return "action-editor.invalidGroupWord";
    }
    if (duplicate || (trimmed !== original && existingWords.includes(trimmed))) {
      return "action-editor.groupExists";
    }
    return "";
  })();

  const renaming =
    !!original &&
    !!ui.groupEditor?.word.trim() &&
    ui.groupEditor.word.trim() !== original;

  const canDrag = editable && !editing && !loading;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      <nav
        aria-label={t("system-insights.businessGroups")}
        data-testid="management-permission-groups"
        className="min-w-0 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="mb-2 flex items-center gap-2 ps-2">
          <h2 className="flex-1 text-xs font-medium text-gray-500 dark:text-gray-400">
            {t("system-insights.businessGroups")}
          </h2>
          {editable && (
            <button
              type="button"
              disabled={editing}
              aria-label={t("action-editor.createGroup")}
              onClick={() => startEdit()}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {t("common.create")}
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={editing}
          aria-pressed={!selected}
          onClick={() => {
            if (!ignoreClick.current) {
              onUpdate((d) => {
                d.ui.group = "";
              });
            }
          }}
          className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition ${
            !selected
              ? "bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
              : "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
          }`}
        >
          <span className="min-w-0 flex-1 break-words">
            {t("system-insights.allGroups")}
          </span>
          <b className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums dark:bg-white/10">
            {loading || failed ? "—" : totalCount}
          </b>
        </button>

        <div className="mt-1 max-h-[clamp(360px,52vh,620px)] space-y-0.5 overflow-x-hidden overflow-y-auto py-0.5">
          {groups.map((group) => {
            const isSelected = selected === group.name;
            const edge =
              dropTarget?.key === group.name ? dropTarget.edge : undefined;
            return (
              <div
                key={group.name}
                data-testid="permission-group-row"
                draggable={canDrag}
                onDragStart={(event) => {
                  if (!canDrag) {
                    event.preventDefault();
                    return;
                  }
                  setDragged(group.name);
                  ignoreClick.current = true;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", group.name);
                }}
                onDragOver={(event) => {
                  if (!canDrag || !dragged || dragged === group.name) {
                    setDropTarget(undefined);
                    return;
                  }
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const bounds = event.currentTarget.getBoundingClientRect();
                  setDropTarget({
                    key: group.name,
                    edge:
                      event.clientY < bounds.top + bounds.height / 2
                        ? "before"
                        : "after",
                  });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!dragged || !dropTarget || !canDrag) return;
                  const order = groups
                    .map((g) => g.name)
                    .filter((k) => k !== dragged);
                  const idx = order.indexOf(dropTarget.key);
                  if (idx !== -1) {
                    order.splice(
                      idx + (dropTarget.edge === "after" ? 1 : 0),
                      0,
                      dragged,
                    );
                    saveOrder(order);
                  }
                  setDragged(undefined);
                  setDropTarget(undefined);
                  setTimeout(() => {
                    ignoreClick.current = false;
                  }, 0);
                }}
                onDragEnd={() => {
                  setDragged(undefined);
                  setDropTarget(undefined);
                  setTimeout(() => {
                    ignoreClick.current = false;
                  }, 0);
                }}
                className={`relative flex min-h-11 items-center rounded-lg transition ${
                  isSelected
                    ? "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                    : "text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/5"
                } ${dragged === group.name ? "opacity-40" : ""}`}
              >
                {edge && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-1 h-0.5 bg-brand-500 ${
                      edge === "before" ? "top-0" : "bottom-0"
                    }`}
                  />
                )}
                <button
                  type="button"
                  disabled={editing}
                  aria-pressed={isSelected}
                  aria-label={t("system-insights.selectGroup", {
                    name: displayName(group.name),
                  })}
                  title={
                    editable
                      ? t("action-editor.reorderGroup", {
                          name: displayName(group.name),
                        })
                      : undefined
                  }
                  aria-keyshortcuts={editable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
                  onClick={() => {
                    if (!ignoreClick.current) {
                      onUpdate((d) => {
                        d.ui.group = group.name;
                      });
                    }
                  }}
                  onKeyDown={(event) => {
                    if (
                      !canDrag ||
                      !event.altKey ||
                      !["ArrowUp", "ArrowDown"].includes(event.key)
                    )
                      return;
                    event.preventDefault();
                    const order = groups.map((g) => g.name);
                    const idx = order.indexOf(group.name);
                    const nextIdx = idx + (event.key === "ArrowUp" ? -1 : 1);
                    if (idx !== -1 && nextIdx >= 0 && nextIdx < order.length) {
                      [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
                      saveOrder(order);
                    }
                  }}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 px-2.5 py-2 text-start text-xs disabled:cursor-not-allowed"
                >
                  {editable && (
                    <GripVerticalIcon
                      aria-hidden="true"
                      className="h-4 w-3 shrink-0 cursor-grab text-gray-400 opacity-60"
                    />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    {displayName(group.name)}
                  </span>
                  <b className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums dark:bg-white/10">
                    {loading || failed ? "—" : group.count}
                  </b>
                </button>
              </div>
            );
          })}
        </div>
      </nav>

      <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-gray-900">
        {failed && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-300 bg-warning-50 px-3.5 py-2.5 text-sm text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200">
            <span className="inline-flex items-center gap-2">
              <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              {t("action-editor.groupCountsFailed")}
            </span>
            <AButton onClick={() => void refreshCounts()}>
              {t("developer.retry")}
            </AButton>
          </div>
        )}

        {editing && ui.groupEditor ? (
          <form
            data-testid="permission-group-form"
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              handleSaveGroup();
            }}
          >
            <header className="mb-2">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white/90">
                {t(
                  original
                    ? "action-editor.editGroup"
                    : "action-editor.createGroup",
                )}
              </h2>
            </header>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                <span className="me-1 text-error-500">*</span>
                {t("action-editor.groupWord")}
              </label>
              <input
                type="text"
                maxLength={128}
                disabled={!editable}
                value={ui.groupEditor.word}
                placeholder={t("action-editor.groupWordPlaceholder", {
                  scope: ui.scope || "admin",
                })}
                className={`${fieldClass} ${editorWordError ? "border-error-500" : ""}`}
                onChange={(event) => {
                  const val = event.target.value;
                  setDuplicate(false);
                  onUpdate((d) => {
                    if (d.ui.groupEditor) d.ui.groupEditor.word = val;
                  });
                }}
              />
              {editorWordError && (
                <p role="alert" className="text-xs text-error-600 dark:text-error-400">
                  {t(editorWordError)}
                </p>
              )}
              {original && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t("action-editor.groupWordHint")}
                  </p>
                  {renaming && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs dark:border-gray-700 dark:bg-white/5"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-gray-900 dark:text-white/90">
                        <code className="break-all">{original}</code>
                        <span>→</span>
                        <code className="break-all font-medium text-brand-600 dark:text-brand-300">
                          {ui.groupEditor.word.trim()}
                        </code>
                      </div>
                      <p className="mt-1.5 text-gray-500 dark:text-gray-400">
                        {t("action-editor.groupRenameDraftHint")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                {t("action-editor.groupType")}
              </label>
              <div
                role="group"
                data-testid="permission-group-type"
                aria-label={t("action-editor.groupType")}
                className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
              >
                {(
                  [
                    [0, "action-editor.groupTypeNormal"],
                    [1, "action-editor.groupTypeDefault"],
                    [2, "action-editor.groupTypeRisk"],
                  ] as const
                ).map(([typeValue, labelKey]) => (
                  <button
                    key={typeValue}
                    type="button"
                    disabled={!editable}
                    aria-pressed={(ui.groupEditor?.type ?? 0) === typeValue}
                    onClick={() =>
                      onUpdate((d) => {
                        if (d.ui.groupEditor) d.ui.groupEditor.type = typeValue;
                      })
                    }
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      (ui.groupEditor?.type ?? 0) === typeValue
                        ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                        : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                    }`}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("action-editor.groupTypePreviewHint")}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {t("action-editor.groupIsDefault")}
              </div>
              <div data-testid="permission-group-default">
                <Switch
                  disabled={!editable}
                  checked={ui.groupEditor.isDefault ?? false}
                  ariaLabel={t("action-editor.groupIsDefault")}
                  onChange={(checked) =>
                    onUpdate((d) => {
                      if (d.ui.groupEditor) d.ui.groupEditor.isDefault = checked;
                    })
                  }
                />
              </div>
              <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                {t("action-editor.groupDefaultHint")}
              </p>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {t("action-editor.groupNames")}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {catalog.locales.map((lang) => {
                  const isDefaultLang = lang.tag === catalog.default_locale;
                  const missing =
                    !!ui.groupEditor?.attempted &&
                    isDefaultLang &&
                    !ui.groupEditor.names[lang.tag]?.trim();
                  return (
                    <div key={lang.tag} className="min-w-0 space-y-1.5">
                      <label className="flex flex-wrap items-center gap-1.5 text-sm text-gray-800 dark:text-gray-200">
                        {isDefaultLang && <span className="text-error-500">*</span>}
                        <span>{lang.name}</span>
                        <span className="text-xs text-gray-400">{lang.tag}</span>
                        {isDefaultLang ? (
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300">
                            {t("action-editor.defaultLanguage")}
                          </span>
                        ) : !lang.enabled ? (
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500 dark:bg-white/10">
                            {t("action-editor.disabledLanguage")}
                          </span>
                        ) : null}
                      </label>
                      <input
                        type="text"
                        disabled={!editable}
                        placeholder={t("action-editor.groupNamePlaceholder")}
                        value={ui.groupEditor?.names[lang.tag] ?? ""}
                        className={`${fieldClass} ${missing ? "border-error-500" : ""}`}
                        onChange={(event) => {
                          const val = event.target.value;
                          onUpdate((d) => {
                            if (d.ui.groupEditor) {
                              d.ui.groupEditor.names[lang.tag] = val;
                            }
                          });
                        }}
                      />
                      {missing && (
                        <p role="alert" className="text-xs text-error-600 dark:text-error-400">
                          {t("action-editor.groupNameRequired")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {formFailed && (
              <p role="alert" className="text-sm text-error-600 dark:text-error-400">
                {t(`action-editor.${formFailed}`)}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <AButton
                onClick={() =>
                  onUpdate((d) => {
                    d.ui.groupEditor = null;
                  })
                }
              >
                {t("developer.cancel")}
              </AButton>
              <AButton active disabled={!editable} onClick={handleSaveGroup}>
                {original ? t("developer.save") : t("common.create")}
              </AButton>
            </div>
          </form>
        ) : current ? (
          <>
            <header className="mb-6 flex flex-wrap items-center gap-3">
              <h2 className="min-w-0 flex-1 text-lg font-semibold text-gray-900 dark:text-white/95">
                {displayName(current.name)}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <AButton
                  disabled={loading}
                  ariaLabel={t("common.refresh")}
                  onClick={() => void refreshCounts()}
                >
                  <RefreshCwIcon aria-hidden="true" className="size-4" />
                </AButton>
                <AButton disabled={!editable} onClick={() => startEdit(current.name)}>
                  <PencilIcon aria-hidden="true" className="size-4" />
                  {t("developer.edit")}
                </AButton>
                {!loading && !failed && current.count === 0 && (
                  <AButton
                    danger
                    disabled={!editable}
                    onClick={() => setDeleteTarget(current.name)}
                  >
                    <TrashBinIcon aria-hidden="true" className="size-4" />
                    {t("developer.delete")}
                  </AButton>
                )}
              </div>
            </header>

            <dl className="grid grid-cols-1 gap-x-4 gap-y-4 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
              <dt className="text-gray-500 dark:text-gray-400">
                {t("action-editor.groupWord")}
              </dt>
              <dd className="break-words text-gray-900 dark:text-white/90">
                {current.name}
              </dd>

              <dt className="text-gray-500 dark:text-gray-400">
                {t("action-editor.groupType")}
              </dt>
              <dd data-testid="permission-group-type-value">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                    groupType(current.name) === 2
                      ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300"
                      : groupType(current.name) === 1
                        ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300"
                  }`}
                >
                  {groupTypeLabel(current.name)}
                </span>
              </dd>

              <dt className="text-gray-500 dark:text-gray-400">
                {t("action-editor.groupIsDefault")}
              </dt>
              <dd data-testid="permission-group-default-value">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                    catalog.group_defaults?.[current.name]
                      ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"
                      : "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300"
                  }`}
                >
                  {t(
                    catalog.group_defaults?.[current.name]
                      ? "action-editor.groupDefaultYes"
                      : "action-editor.groupDefaultNo",
                  )}
                </span>
                <p className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  {t("action-editor.groupDefaultHint")}
                </p>
              </dd>

              <dt className="text-gray-500 dark:text-gray-400">
                {t("action-editor.groupPermissionCount")}
              </dt>
              <dd>
                <span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium tabular-nums text-gray-700 dark:bg-white/10 dark:text-gray-300">
                  {loading || failed ? "—" : current.count}
                </span>
              </dd>
            </dl>
          </>
        ) : (
          <p className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">
            {t("action-editor.selectGroup")}
          </p>
        )}
      </section>

      <Modal
        ariaLabel={t("action-editor.deleteGroup")}
        className="mx-4 max-w-md p-6"
        closeLabel={t("common.close")}
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget("")}
      >
        <h2 className="pe-10 text-lg font-semibold">
          {t("action-editor.deleteGroup")}
        </h2>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {t("action-editor.deleteGroupConfirm", {
            name: deleteTarget ? displayName(deleteTarget) : "",
          })}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton onClick={() => setDeleteTarget("")}>
            {t("developer.cancel")}
          </AButton>
          <AButton
            danger
            onClick={() => {
              const word = deleteTarget;
              setDeleteTarget("");
              if (!word || !editable) return;
              onUpdate((d) => {
                delete d.ui.groupTypes[word];
                d.document = removePermissionGroup(d.document, word);
              });
            }}
          >
            {t("developer.delete")}
          </AButton>
        </div>
      </Modal>
    </div>
  );
}
