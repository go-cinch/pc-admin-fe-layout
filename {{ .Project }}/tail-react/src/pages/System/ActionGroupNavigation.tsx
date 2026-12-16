import { useCallback, useEffect, useRef, useState } from "react";
import { GripVerticalIcon, PencilIcon, PlusLineIcon, TrashBinIcon } from "@/icons";
import { useTranslation } from "react-i18next";
import { jsonRequest, ApiError } from "@/api/client";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/context/AuthContext";
import { loadCatalogMessages, refreshCatalogMessages, usePublicCatalog } from "@/i18n/catalog";
import { getAdminSummary } from "@/utils/admin/service";
import { type AdminSummary } from "@/utils/admin/model";
import { AButton, useAdminText } from "./admin-ui";
import { fieldClass } from "./developer/ResourceEditor";
import {
  groupDropEdge,
  groupNames,
  groupWords,
  isValidActionGroup,
  reorderedGroupKeys,
} from "./components/action-group-model";

interface GroupEditor {
  original?: string;
  word: string;
  names: Record<string, string>;
  initialNames: Record<string, string>;
  attempted: boolean;
}
const validWord = (word: string, scope = "admin") =>
  isValidActionGroup(word, scope);

const groupRowClass = "relative flex min-h-11 w-full items-center rounded-lg text-xs";
const activeRowClass = "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300";
const groupActionClass = "inline-grid size-6 shrink-0 place-items-center rounded hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 dark:hover:bg-white/10";
const badgeClass = "shrink-0 rounded bg-gray-100 px-1.5 font-medium tabular-nums dark:bg-white/10";

export default function ActionGroupNavigation({
  selected,
  onChange,
  revision,
  onSaved,
  createRequest=0,
  onCreated,
  onOptions,
}: {
  selected: string[];
  onChange: (groups: string[]) => void;
  revision: number;
  onSaved: () => void;
  createRequest?: number;
  onCreated?: (word:string)=>void;
  onOptions?: (words:string[])=>void;
}) {
  const auth = useAuth();
  const { t, i18n } = useTranslation();
  const text = useAdminText();
  const d = useCallback((key: string) => String(t(`developer.${key}`)),[t]);
  const catalog = usePublicCatalog();
  const [summary, setSummary] = useState<AdminSummary>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<GroupEditor>();
  const [drag, setDrag] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{ key: string; edge: "before" | "after" }>();
  const [removing, setRemoving] = useState<string>();
  const mutationRun = useRef(0);
  useEffect(
    () => () => {
      mutationRun.current++;
    },
    [],
  );
  const canCreate = auth.canButton("system.action.create-group");
  const canEdit = auth.canButton("system.action.edit-group");
  const canDelete = auth.canButton("system.action.delete-group");
  const canReorder = auth.canButton("system.action.reorder-groups");
  const handledCreate=useRef(0);
  const createGroup = useCallback(() => setEditor({
    word:"admin:system:", names:Object.fromEntries((catalog?.locales??[]).map(locale=>[locale.tag,""])),
    initialNames:{}, attempted:false,
  }),[catalog]);
  useEffect(()=>{
    if(createRequest!==handledCreate.current && catalog && canCreate){
      handledCreate.current=createRequest;
      createGroup();
    }
  },[createRequest,catalog,canCreate,createGroup]);
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([loadCatalogMessages(), getAdminSummary("action")])
      .then(([, groups]) => {
        if (!active) return;
        setSummary(groups);
        setError("");
      })
      .catch(() => {
        if (active) setError(d("loadFailed"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, refresh, d]);
  const keys = [
    ...new Set([
      ...(catalog?.group_order ?? []),
      ...(catalog ? groupWords(catalog) : []),
      ...(summary?.groups.map((group) => group.name) ?? []),
    ]),
  ];
  useEffect(()=>{
    if(catalog && summary)onOptions?.([...new Set([...(catalog.group_order??[]),...groupWords(catalog),...summary.groups.map(group=>group.name)])].filter(Boolean));
  },[catalog,summary,onOptions]);
  const count = (key: string) =>
    summary?.groups.find((group) => group.name === key)?.count ?? 0;
  const name = (key: string) =>
    !key
      ? String(t("pc.system-insights.ungrouped"))
      : catalog
        ? groupNames(catalog, key)[locale] ||
          groupNames(catalog, key)[catalog.default_locale] ||
          key
        : key;
  async function mutate(
    path: "/action/group" | "/action/group/order",
    payload: Record<string, unknown>,
    afterSave?: () => void,
  ) {
    const permitted =
      path === "/action/group/order"
        ? canReorder
        : payload.operation === "create"
          ? canCreate
          : payload.operation === "update"
            ? canEdit
            : canDelete;
    if (!permitted || loading || saving) return;
    const run = ++mutationRun.current;
    setSaving(true);
    setError("");
    try {
      await jsonRequest(path, "PATCH", payload);
      await refreshCatalogMessages().catch(() => {});
      if (run !== mutationRun.current) return;
      setEditor(undefined);
      setRemoving(undefined);
      afterSave?.();
      onSaved();
    } catch (cause) {
      if (run !== mutationRun.current) return;
      if (cause instanceof ApiError && cause.status === 409) {
        if (cause.data.error_code === "ACTION_GROUP_CONFLICT")
          await refreshCatalogMessages().catch(() => {});
        if (run !== mutationRun.current) return;
        setRefresh((n) => n + 1);
      }
      setError(cause instanceof Error ? cause.message : d("submitFailed"));
    } finally {
      if (run === mutationRun.current) setSaving(false);
    }
  }
  function reorder(from: string, to: string, after = false) {
    if (!canReorder) return;
    const order = reorderedGroupKeys(keys, from, to, after);
    if (!order) return;
    void mutate("/action/group/order", {
      order,
      expected_order: catalog?.group_order ?? [],
    });
  }
  function clearDrag() {
    setDrag(undefined);
    setDropTarget(undefined);
  }
  function pointerEdge(event: React.DragEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return groupDropEdge(event.clientY, bounds.top, bounds.height);
  }
  const word = editor?.word.trim() ?? "";
  const wordError =
    !!editor?.attempted &&
    (!validWord(word, editor.original?.split(":")[0]) ||
      (word !== editor.original && keys.includes(word)));
  const nameError =
    !!editor?.attempted &&
    !!catalog &&
    !editor.names[catalog.default_locale]?.trim();
  function saveGroup() {
    if (!editor || !catalog || saving) return;
    setEditor({ ...editor, attempted: true });
    if (
      !validWord(word, editor.original?.split(":")[0]) ||
      (word !== editor.original && keys.includes(word)) ||
      !editor.names[catalog.default_locale]?.trim()
    )
      return;
    const names = Object.fromEntries(
      Object.entries(editor.names).map(([tag, value]) => [tag, value.trim()]),
    );
    const payload = editor.original
      ? {
          operation: "update",
          word,
          names,
          original_word: editor.original,
          expected_names: editor.initialNames,
        }
      : { operation: "create", word, names };
    void mutate("/action/group", payload, () => {
      if(!editor.original)onCreated?.(word);
      if(editor.original && selected.includes(editor.original))onChange(selected.map(value=>value===editor.original?word:value));
    });
  }
  const editorTitle = editor?.original ? t("security.editGroupTitle") : d("addGroup");
  return (
    <section
      className="min-w-0 rounded-2xl border border-gray-200 bg-white p-3 text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90"
      aria-label={text("system-insights.businessGroups")}
      data-testid="action-group-navigation"
    >
      <div className="mb-2 flex items-center justify-between gap-2 ps-2">
        <h2 className="text-xs font-medium text-gray-500 dark:text-gray-400">{text("system-insights.businessGroups")}</h2>
        {canCreate && (
          <button
            aria-label={d("addGroup")}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/10"
            disabled={loading || saving || !catalog}
            onClick={createGroup}
            type="button"
          >
            <PlusLineIcon aria-hidden="true" className="size-4" />
            {t("common.create")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mb-3 text-error-600">
          {error}
          <AButton onClick={() => setRefresh((value) => value + 1)}>
            {d("retry")}
          </AButton>
        </p>
      )}
      <button
        aria-pressed={!selected.length}
        className={`${groupRowClass} gap-2 px-2 py-1.5 text-start focus-visible:ring-2 focus-visible:ring-brand-500 ${selected.length ? "hover:bg-gray-50 dark:hover:bg-white/5" : activeRowClass}`}
        onClick={() => onChange([])}
        type="button"
      >
        <span className="min-w-0 flex-1 wrap-anywhere">{text("system-insights.allGroups")}</span>
        {summary && <span className={badgeClass}>{summary.total}</span>}
      </button>
      <div
        className="max-h-60 overflow-auto py-1 md:max-h-[clamp(22rem,52vh,39rem)]"
        aria-busy={loading || saving}
      >
        {loading && !keys.length
          ? [1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="flex min-h-11 items-center justify-between gap-2 px-2 py-1.5"
              >
                <div className="h-3.5 w-2/3 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-4 w-6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            ))
          : keys.map((key, index) => (
          <div
            key={key}
            data-testid="permission-group-row"
            data-group={key}
            className={`${groupRowClass} pe-1 ${selected.includes(key) ? activeRowClass : "hover:bg-gray-50 dark:hover:bg-white/5"} ${drag === key ? "opacity-40" : ""} ${loading ? "motion-safe:animate-pulse" : ""}`}
            draggable={canReorder && !loading && !saving}
            onDragStart={(event) => {
              setDrag(key);
              setDropTarget(undefined);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", key);
            }}
            onDragEnd={clearDrag}
            onDragOver={(event) => {
              if (!canReorder || drag === undefined || loading || saving) return;
              if (drag === key) {
                event.dataTransfer.dropEffect = "none";
                setDropTarget(undefined);
                return;
              }
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const edge = pointerEdge(event);
              setDropTarget(current => current?.key === key && current.edge === edge ? current : { key, edge });
            }}
            onDragLeave={(event) => {
              if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
              setDropTarget(current => current?.key === key ? undefined : current);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (drag !== undefined) reorder(drag, key, pointerEdge(event) === "after");
              clearDrag();
            }}
          >
            {dropTarget?.key === key && (
              <span
                aria-hidden="true"
                data-drop-edge={dropTarget.edge}
                className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400 ${dropTarget.edge === "before" ? "top-0" : "bottom-0"}`}
              />
            )}
            <button
              aria-pressed={selected.includes(key)}
              className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-lg px-2 py-1.5 text-start focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              aria-label={t("security.filterGroup", { name: name(key) })}
              aria-keyshortcuts={
                canReorder ? "Alt+ArrowUp Alt+ArrowDown" : undefined
              }
              type="button"
              onKeyDown={(event) => {
                if (!event.altKey || !canReorder) return;
                const direction =
                  event.key === "ArrowUp"
                    ? -1
                    : event.key === "ArrowDown"
                      ? 1
                      : 0;
                const target = keys[index + direction];
                if (direction && target !== undefined) {
                  event.preventDefault();
                  reorder(key, target, direction > 0);
                }
              }}
              onClick={() => onChange(selected.includes(key)?selected.filter(value=>value!==key):[...selected,key])}
            >
              {canReorder && <GripVerticalIcon aria-hidden="true" className="size-3.5 shrink-0 cursor-grab text-gray-400" />}
              <span className="min-w-0 flex-1 wrap-anywhere">{name(key)}</span>
              <span className={badgeClass}>{count(key)}</span>
            </button>
            {canEdit && (
              <button
                aria-label={t("security.editGroup", { name: name(key) })}
                className={groupActionClass}
                disabled={loading || saving}
                title={t("security.editGroup", { name: name(key) })}
                type="button"
                onClick={() => {
                  if (!catalog) return;
                  const names = groupNames(catalog, key);
                  setEditor({
                    original: key,
                    word: key,
                    names: { ...names },
                    initialNames: names,
                    attempted: false,
                  });
                }}
              >
                <PencilIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
            {canDelete && count(key) === 0 && (
              <button
                aria-label={t("managementValidation.deleteGroup", { name: name(key) })}
                className={`${groupActionClass} text-error-600 dark:text-error-400`}
                disabled={loading || saving}
                onClick={() => setRemoving(key)}
                title={t("managementValidation.deleteGroup", { name: name(key) })}
                type="button"
              >
                <TrashBinIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
      <Modal
        ariaLabel={editorTitle}
        className="mx-4 max-w-xl p-6"
        closeLabel={text("system-cards.close")}
        isOpen={!!editor}
        onClose={() => {
          if (!saving) setEditor(undefined);
        }}
        showCloseButton={!saving}
      >
        <h2 className="mb-4 pe-12 text-lg font-semibold">{editorTitle}</h2>
        {editor && (
          <fieldset disabled={saving} className="space-y-4">
            <label className="block space-y-1 text-sm">
              <span>{d("identifier")}</span>
              <input
                aria-label={d("identifier")}
                aria-invalid={wordError}
                className={`${fieldClass} ${wordError ? "border-error-500" : ""}`}
                value={editor.word}
                onChange={(event) =>
                  setEditor({ ...editor, word: event.target.value })
                }
              />
              {wordError && (
                <span role="alert" className="text-error-600">
                  {d("invalidGroupWord")}
                </span>
              )}
            </label>
            {catalog?.locales.map((value) => (
              <label key={value.tag} className="block space-y-1 text-sm">
                <span>
                  {value.name} · {value.tag}
                </span>
                <input
                  aria-label={value.name}
                  aria-invalid={
                    nameError && value.tag === catalog.default_locale
                  }
                  className={`${fieldClass} ${nameError && value.tag === catalog.default_locale ? "border-error-500" : ""}`}
                  value={editor.names[value.tag] ?? ""}
                  onChange={(event) =>
                    setEditor({
                      ...editor,
                      names: {
                        ...editor.names,
                        [value.tag]: event.target.value,
                      },
                    })
                  }
                />
                {nameError && value.tag === catalog.default_locale && (
                  <span role="alert" className="text-error-600">
                    {d("groupNameRequired")}
                  </span>
                )}
              </label>
            ))}
            {error && (
              <p role="alert" className="text-error-600">
                {d(error)}
              </p>
            )}
          </fieldset>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <AButton disabled={saving} onClick={() => setEditor(undefined)}>
            {t("common.cancel")}
          </AButton>
          <AButton active disabled={saving || loading || !catalog} onClick={saveGroup}>
            {t("common.save")}
          </AButton>
        </div>
      </Modal>
      <Modal
        ariaLabel={d("deleteConfirm")}
        className="mx-4 max-w-sm p-6"
        closeLabel={text("system-cards.close")}
        isOpen={removing !== undefined}
        onClose={() => {
          if (!saving) setRemoving(undefined);
        }}
        showCloseButton={!saving}
      >
        <h2 className="mb-4 pe-12 text-lg font-semibold">{d("deleteConfirm")}</h2>
        <p className="wrap-anywhere">{removing === undefined ? "" : name(removing)}</p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton disabled={saving} onClick={() => setRemoving(undefined)}>
            {t("common.cancel")}
          </AButton>
          <AButton
            danger
            disabled={saving}
            onClick={() => {
              if (removing === undefined) return;
              const key = removing;
              if (!catalog) return;
              void mutate(
                "/action/group",
                {
                  operation: "delete",
                  word: key,
                  expected_names: groupNames(catalog, key),
                },
                () => {
                  if (selected.includes(key)) onChange(selected.filter(value=>value!==key));
                },
              );
            }}
          >
            {d("delete")}
          </AButton>
        </div>
      </Modal>
    </section>
  );
}
