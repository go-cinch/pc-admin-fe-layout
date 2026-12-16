import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Checkbox from "@/components/form/input/Checkbox";
import Switch from "@/components/form/switch/Switch";
import {
  BlocksIcon,
  BoltIcon,
  BoxIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  EyeIcon,
  InfoIcon,
  LayoutIcon,
  MonitorIcon,
  MousePointer2Icon,
  NetworkIcon,
  PanelTopDashedIcon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  SliderHorizontalIcon,
  ToggleLeftIcon,
  TrashBinIcon,
  WorkflowIcon,
} from "@/icons";
import { resourceBreadcrumb } from "../components/resource-catalog";
import { resourceChildren } from "../components/resource-order";
import { supportsResourceReferences } from "../components/resource-references";
import { AButton } from "../admin-ui";
import SimpleSelect from "../SimpleSelect";
import {
  text,
  type Catalog,
  type ResourceEditor as Editor,
  type ResourceFeatureDraft,
} from "./catalog-model";
import { resourceTypeChangeIssue } from "./resource-editor-model";
import ResourceReferencePicker from "./ResourceReferencePicker";

export const fieldClass =
  "h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3.5 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

const textareaFieldClass =
  "w-full rounded-lg border border-gray-300 bg-transparent px-3.5 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export function Field({
  testId,
  title,
  value,
  onChange,
  multiline = false,
  disabled = false,
  error = false,
}: {
  testId?: string;
  title: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  disabled?: boolean;
  error?: boolean;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{title}</span>
      {multiline ? (
        <textarea
          data-testid={testId}
          disabled={disabled}
          aria-label={title}
          aria-invalid={error}
          className={`${textareaFieldClass} ${error ? "border-error-500" : ""} max-h-64 min-h-24 overflow-auto`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          data-testid={testId}
          disabled={disabled}
          aria-label={title}
          aria-invalid={error}
          className={`${fieldClass} ${error ? "border-error-500" : ""}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

const methods = [
  "GET",
  "POST",
  "PATCH",
  "PUT",
  "DELETE",
  "HEAD",
  "OPTIONS",
].map((value) => ({ value, label: value }));

function OperationIcon({ op, className = "size-4" }: { op: string; className?: string }) {
  if (op === "read") return <EyeIcon aria-hidden="true" className={className} />;
  if (op === "create") return <PlusIcon aria-hidden="true" className={className} />;
  if (op === "update") return <PencilIcon aria-hidden="true" className={className} />;
  if (op === "delete") return <TrashBinIcon aria-hidden="true" className={className} />;
  return <BoltIcon aria-hidden="true" className={className} />;
}

interface Props {
  catalog: Catalog;
  scope: string;
  editor: Editor;
  disabled: boolean;
  error: string;
  errorPath: string;
  onChange: (editor: Editor) => void;
  onSave: () => void;
  onCancel: () => void;
}

export default function ResourceEditor({
  catalog,
  scope,
  editor,
  disabled,
  error,
  errorPath,
  onChange,
  onSave,
  onCancel,
}: Props) {
  const { t, i18n } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  const rootRef = useRef<HTMLElement>(null);
  const [expandedEntries, setExpandedEntries] = useState<number[]>(() =>
    editor.entries.length > 0 ? [0] : [],
  );
  const [expandedFeatures, setExpandedFeatures] = useState<Record<string, number[]>>({});

  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const update = (patch: Partial<Editor>) => onChange({ ...editor, ...patch });

  const conflictingPaths = useMemo(() => {
    const conflicts = new Map<string, string>();
    const seen = new Map<string, string>();
    const visit = (entryScope: string, key: string, rawPath: string) => {
      const normalized = rawPath.trim();
      if (!entryScope || !normalized) return;
      const id = `${entryScope}:${normalized}`;
      const owner = seen.get(id);
      if (owner) {
        conflicts.set(key, owner);
        if (!conflicts.has(owner)) conflicts.set(owner, key);
      } else {
        seen.set(id, key);
      }
    };
    for (const [resource, node] of Object.entries(
      catalog.resource_catalog.resources,
    )) {
      if (resource === editor.original) continue;
      const entryScope = resource.split(":")[0] ?? "";
      for (const [key, entry] of Object.entries(node.entries ?? {})) {
        visit(entryScope, key, entry.path);
      }
    }
    for (const entry of editor.entries) {
      visit(scope, entry.key, entry.path);
    }
    return conflicts;
  }, [catalog, scope, editor]);
  const hasPathConflict = editor.entries.some((entry) =>
    conflictingPaths.has(entry.key),
  );

  const siblings = useMemo(
    () => resourceChildren(catalog.resource_catalog, editor.parent, scope),
    [catalog.resource_catalog, editor.parent, scope],
  );
  const positionCount =
    siblings.filter(
      (item) => !(item.kind === "node" && item.key === editor.original),
    ).length + 1;
  const initialPosition = editor.original
    ? siblings.findIndex(
        (item) => item.kind === "node" && item.key === editor.original,
      ) + 1
    : positionCount;

  const referenceCollection = supportsResourceReferences({
    kind: editor.nodeKind,
    parent: editor.parent,
    references: editor.references,
  });

  const typeChangeIssue = resourceTypeChangeIssue(
    catalog,
    editor,
    editor.nodeKind === "resource" ? "directory" : "resource",
  );
  const typeChangeError = [
    "directoryTypeHasChildren",
    "directoryTypeHasReferences",
    "resourceTypeHasConfiguration",
    "rootTypeFixed",
  ].includes(error);
  const identifierError =
    /^(nodeIdentifier|directoryIdentifier|resourceIdentifier)/.test(error) ||
    (error === "duplicate" && errorPath === editor.key);

  const section = editor.editorTab || "basic";
  const activeOperation =
    editor.editorOperation ||
    editor.operations[0] ||
    catalog.operations[0] ||
    "read";

  const activeFeatures = editor.features
    .map((feature, index) => ({ feature, index }))
    .filter(({ feature }) => feature.operation === activeOperation);

  useEffect(() => {
    setExpandedFeatures((prev) => {
      if (prev[activeOperation] !== undefined) return prev;
      const first = activeFeatures[0]?.index;
      return { ...prev, [activeOperation]: first !== undefined ? [first] : [] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOperation]);

  const label = (key: string) =>
    text(catalog, locale, "resources", key) ||
    text(catalog, "en-US", "resources", key) ||
    key;

  const parentOptions = useMemo(() => {
    const items = Object.entries(catalog.resource_catalog.resources)
      .filter(([key, node]) => {
        if (node.kind !== "directory" || !key.startsWith(`${scope}:`))
          return false;
        const seen = new Set<string>();
        for (
          let current: string | undefined = key;
          current;
          current = catalog.resource_catalog.resources[current]?.parent
        ) {
          if (current === editor.original || seen.has(current)) return false;
          seen.add(current);
        }
        return true;
      })
      .map(([value]) => ({
        value,
        label: resourceBreadcrumb(catalog.resource_catalog, value, label),
      }));
    return [{ value: "", label: d("rootDirectory") }, ...items];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, scope, editor.original, locale]);

  const operationOptions = editor.operations.map((value) => ({
    value,
    label: t(`operations.${value}`, { defaultValue: value }),
  }));

  const scopeEntryOptions = useMemo(
    () =>
      Object.entries(catalog.resource_catalog.resources)
        .filter(([key]) => key.startsWith(`${scope}:`))
        .flatMap(([, node]) =>
          Object.entries(node.entries ?? {}).map(([value, entry]) => ({
            value,
            label: `${entry.path} · ${value}`,
          })),
        ),
    [catalog.resource_catalog.resources, scope],
  );

  function changeParent(nextParent: string) {
    const previous = editor.parent || scope;
    const nextSiblings = resourceChildren(
      catalog.resource_catalog,
      nextParent,
      scope,
    );
    const nextCount =
      nextSiblings.filter(
        (item) => !(item.kind === "node" && item.key === editor.original),
      ).length + 1;
    let nextKey = editor.key;
    if (!editor.original && editor.key.startsWith(`${previous}:`)) {
      nextKey = `${nextParent || scope}:${editor.key.slice(previous.length + 1)}`;
    }
    update({
      parent: nextParent,
      position: nextCount,
      key: nextKey,
      nodeKind: !nextParent && !editor.original ? "directory" : editor.nodeKind,
    });
  }

  function changeKind(kind: "directory" | "resource") {
    if (
      disabled ||
      kind === editor.nodeKind ||
      resourceTypeChangeIssue(catalog, editor, kind)
    )
      return;
    let nextKey = editor.key;
    if (
      !editor.original &&
      kind === "resource" &&
      nextKey.split(":").length === 2 &&
      !nextKey.endsWith(":")
    ) {
      nextKey += ":";
    }
    update({ nodeKind: kind, editorTab: "basic", key: nextKey });
  }

  function toggleOperation(operation: string, checked: boolean) {
    const nextOps = catalog.operations.filter((op) =>
      op === operation ? checked : editor.operations.includes(op),
    );
    update({ operations: nextOps });
  }

  function addEntry() {
    if (editor.entries.length > 0) return;
    setExpandedEntries([0]);
    update({
      entries: [
        ...editor.entries,
        {
          key: editor.key.replace(":", ":menu:"),
          path: "",
          parentMenu: "",
          operations: editor.operations.includes("read") ? ["read"] : [],
        },
      ],
    });
  }

  function addFeature(operation: string) {
    const nextIndex = editor.features.length;
    const feature: ResourceFeatureDraft = {
      key: `${editor.key}:`,
      zh: "",
      en: "",
      operation,
      buttons: [],
      http: [],
      grpc: [],
    };
    update({ features: [...editor.features, feature] });
    setExpandedFeatures((prev) => ({ ...prev, [operation]: [nextIndex] }));
  }

  function patchFeature(index: number, patch: Partial<ResourceFeatureDraft>) {
    update({
      features: editor.features.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  }

  function removeFeature(index: number) {
    const feature = editor.features[index];
    if (!feature) return;
    update({ features: editor.features.filter((_, i) => i !== index) });
    setExpandedFeatures((prev) => ({
      ...prev,
      [feature.operation]: (prev[feature.operation] ?? []).filter(
        (i) => i !== index,
      ),
    }));
  }

  const headingTitle = editor.original
    ? d(editor.nodeKind === "directory" ? "editDirectory" : "editResource")
    : d(
        editor.nodeKind === "resource"
          ? "newResource"
          : editor.parent
            ? "newSubdirectory"
            : "newDirectory",
      );

  const requiredMissing = (val: string) => !!error && !val.trim();

  return (
    <section
      ref={rootRef}
      className="min-w-0 p-5 sm:p-6"
      data-testid="resource-node-editor"
    >
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-5 dark:border-gray-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white/95">
              {headingTitle}
            </h2>
            <span className="inline-flex items-center rounded-md bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">
              {d("unsaved")}
            </span>
          </div>
          <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">
            {d("saveNodeHint")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AButton onClick={onCancel}>{d("cancel")}</AButton>
          <AButton
            active
            testId="save-resource-node"
            disabled={disabled || hasPathConflict}
            onClick={onSave}
          >
            <SaveIcon aria-hidden="true" className="size-4" />
            {d("saveToDraft")}
          </AButton>
        </div>
      </header>

      {error && (error !== "invalidPosition" || section !== "basic") && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-error-200 bg-error-50 p-3.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-medium">{d(error)}</div>
            {errorPath && <code className="mt-0.5 block text-xs break-all">{errorPath}</code>}
          </div>
        </div>
      )}

      <div className="max-w-[1120px]">
        <div
          role="tablist"
          className="mb-6 flex flex-wrap gap-6 border-b border-gray-200 dark:border-gray-800"
        >
          <button
            id="resource-editor-tab-basic"
            type="button"
            role="tab"
            aria-controls="resource-editor-panel-basic"
            aria-selected={section === "basic"}
            onClick={() => update({ editorTab: "basic" })}
            className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
          >
            <BoxIcon aria-hidden="true" className="size-4" />
            {d("basicInfo")}
          </button>
          {editor.nodeKind === "resource" && (
            <>
              <button
                id="resource-editor-tab-entries"
                type="button"
                role="tab"
                aria-controls="resource-editor-panel-entries"
                aria-selected={section === "entries"}
                onClick={() => update({ editorTab: "entries" })}
                className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
              >
                <LayoutIcon aria-hidden="true" className="size-4" />
                {d("entries")}
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                  {editor.entries.length}
                </span>
              </button>
              <button
                id="resource-editor-tab-operations"
                type="button"
                role="tab"
                aria-controls="resource-editor-panel-operations"
                aria-selected={section === "operations"}
                onClick={() => update({ editorTab: "operations" })}
                className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
              >
                <SliderHorizontalIcon aria-hidden="true" className="size-4" />
                {d("operations")}
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                  {editor.permissionScope === "*" ? "*" : editor.operations.length}
                </span>
              </button>
            </>
          )}
        </div>

        {section === "basic" && (
          <div
            role="tabpanel"
            id="resource-editor-panel-basic"
            aria-labelledby="resource-editor-tab-basic"
            className="space-y-5"
          >
            <div>
              <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">
                {d("basicInfo")}
              </h3>
              <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                {d("basicInfoDescription")}
              </p>
              <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                {d("resourceNameHint")}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {d("type")}
              </div>
              {editor.parent ? (
                <div
                  role="group"
                  aria-label={d("type")}
                  className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
                >
                  {(
                    [
                      ["directory", d("subdirectory")],
                      ["resource", d("resource")],
                    ] as const
                  ).map(([val, textLabel]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={disabled || !!typeChangeIssue}
                      aria-pressed={editor.nodeKind === val}
                      onClick={() => changeKind(val)}
                      className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        editor.nodeKind === val
                          ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                          : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                      }`}
                    >
                      {textLabel}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="inline-flex items-center rounded-md bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                  {d(
                    editor.nodeKind === "resource"
                      ? "resource"
                      : editor.parent
                        ? "subdirectory"
                        : "directory",
                  )}
                </span>
              )}
              <p
                className={`text-xs ${
                  typeChangeError
                    ? "text-error-600 dark:text-error-400"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {d(typeChangeError ? error : typeChangeIssue || "typeChangeAvailable")}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
              <div className="space-y-1.5 md:col-span-2">
                <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                  <span className="me-1 text-error-500">*</span>
                  {d("identifier")}
                </label>
                <input
                  type="text"
                  data-testid="editor-key"
                  aria-label={d("identifier")}
                  disabled={disabled || !!editor.original}
                  value={editor.key}
                  className={`${fieldClass} ${identifierError ? "border-error-500" : ""}`}
                  onChange={(event) => update({ key: event.target.value })}
                />
                <p
                  className={`text-xs ${
                    identifierError
                      ? "text-error-600 dark:text-error-400"
                      : "text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {identifierError
                    ? [d(error), errorPath].filter(Boolean).join(" · ")
                    : d("nodeIdentifierHint")}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                  <span className="me-1 text-error-500">*</span>
                  {d("zh")}
                </label>
                <input
                  type="text"
                  data-testid="editor-zh"
                  aria-label={d("zh")}
                  disabled={disabled}
                  value={editor.zh}
                  className={`${fieldClass} ${requiredMissing(editor.zh) ? "border-error-500" : ""}`}
                  onChange={(event) => update({ zh: event.target.value })}
                />
                <p
                  className={`text-xs ${
                    requiredMissing(editor.zh)
                      ? "text-error-600 dark:text-error-400"
                      : "text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {requiredMissing(editor.zh) ? d("required") : d("resourceNameUsage")}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                  <span className="me-1 text-error-500">*</span>
                  English
                </label>
                <input
                  type="text"
                  data-testid="editor-en"
                  aria-label="English"
                  disabled={disabled}
                  value={editor.en}
                  className={`${fieldClass} ${requiredMissing(editor.en) ? "border-error-500" : ""}`}
                  onChange={(event) => update({ en: event.target.value })}
                />
                <p
                  className={`text-xs ${
                    requiredMissing(editor.en)
                      ? "text-error-600 dark:text-error-400"
                      : "text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {requiredMissing(editor.en) ? d("required") : d("resourceNameUsage")}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                  {d("parent")}
                </label>
                <SimpleSelect
                  ariaLabel={d("parent")}
                  disabled={disabled || !!editor.original}
                  value={editor.parent}
                  options={parentOptions}
                  onChange={(val) => changeParent(String(val))}
                />
                {editor.original && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {d("useTreeToMove")}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                  {d("position")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={positionCount}
                  aria-label={d("position")}
                  disabled={disabled}
                  value={
                    editor.position === null
                      ? ""
                      : String(editor.position ?? initialPosition)
                  }
                  className={`${fieldClass} ${
                    error === "invalidPosition" ? "border-error-500" : ""
                  }`}
                  onChange={(event) => {
                    const raw = event.target.value;
                    update({
                      position: raw === "" ? null : Number(raw),
                    });
                  }}
                />
                <p
                  className={`text-xs ${
                    error === "invalidPosition"
                      ? "text-error-600 dark:text-error-400"
                      : "text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {error === "invalidPosition"
                    ? d("invalidPosition")
                    : d("positionHint")}
                </p>
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  {d("frontendVisible")}
                </div>
                <div data-testid="editor-frontend-visible">
                  <Switch
                    checked={editor.frontendVisible ?? true}
                    disabled={disabled}
                    ariaLabel={d("frontendVisible")}
                    onChange={(checked) => update({ frontendVisible: checked })}
                  />
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {d("frontendVisibleHint")}
                </p>
              </div>
            </div>

            {referenceCollection && (
              <div className="space-y-1.5 pt-1">
                <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  {d("references")}
                </div>
                <ResourceReferencePicker
                  catalog={catalog}
                  scope={scope}
                  draft={editor}
                  disabled={disabled}
                  onChange={update}
                />
                {["invalidReference", "invalidReferenceOperations"].includes(error) && (
                  <p role="alert" className="text-xs text-error-600 dark:text-error-400">
                    {d(error)}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {section === "entries" && editor.nodeKind === "resource" && (
          <div
            role="tabpanel"
            id="resource-editor-panel-entries"
            aria-labelledby="resource-editor-tab-entries"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">
                  {d("entries")}
                </h3>
                <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                  {d("entriesDescription")}
                </p>
              </div>
              {!editor.entries.length && (
                <AButton disabled={disabled} onClick={addEntry}>
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {d("addEntry")}
                </AButton>
              )}
            </div>

            {!editor.entries.length ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 px-6 py-10 text-center dark:border-gray-700 dark:bg-white/[0.02]">
                <PanelTopDashedIcon
                  aria-hidden="true"
                  className="size-8 text-gray-400"
                />
                <strong className="text-sm font-medium text-gray-900 dark:text-white/90">
                  {d("noEntries")}
                </strong>
                <p className="text-[13px] text-gray-500 dark:text-gray-400">
                  {d("noEntriesHint")}
                </p>
                <div className="pt-2">
                  <AButton disabled={disabled} onClick={addEntry}>
                    <PlusIcon aria-hidden="true" className="size-4" />
                    {d("addEntry")}
                  </AButton>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {editor.entries.map((entry, index) => {
                  const isOpen = expandedEntries.includes(index);
                  const conflictOwner = conflictingPaths.get(entry.key);
                  return (
                    <div key={index} className="bg-white dark:bg-gray-900">
                      <div className="flex items-center gap-3 px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedEntries((prev) =>
                              prev.includes(index)
                                ? prev.filter((i) => i !== index)
                                : [...prev, index],
                            )
                          }
                          className="flex min-w-0 flex-1 items-center gap-3 text-start"
                        >
                          <MonitorIcon
                            aria-hidden="true"
                            className="size-4 shrink-0 text-gray-400"
                          />
                          <div className="min-w-0 flex-1">
                            <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                              {editor.zh || editor.en || d("newEntry")}
                            </strong>
                            <code className="block text-xs text-gray-500 dark:text-gray-400">
                              {entry.path || d("routePending")}
                            </code>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            update({
                              entries: editor.entries.filter((_, i) => i !== index),
                            })
                          }
                          className="shrink-0 text-xs font-medium text-error-600 hover:underline disabled:opacity-40 dark:text-error-400"
                        >
                          {d("remove")}
                        </button>
                        <ChevronDownIcon
                          aria-hidden="true"
                          className={`size-4 shrink-0 text-gray-400 transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </div>
                      {isOpen && (
                        <div className="grid grid-cols-1 gap-4 border-t border-gray-200 p-5 dark:border-gray-800">
                          <div className="space-y-1.5">
                            <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                              <span className="me-1 text-error-500">*</span>
                              {d("identifier")}
                            </label>
                            <input
                              type="text"
                              disabled={disabled}
                              aria-label={`${d("entries")} ${index + 1} ${d("identifier")}`}
                              value={entry.key}
                              className={`${fieldClass} ${
                                requiredMissing(entry.key) ? "border-error-500" : ""
                              }`}
                              onChange={(event) => {
                                const val = event.target.value;
                                update({
                                  entries: editor.entries.map((e, i) =>
                                    i === index ? { ...e, key: val } : e,
                                  ),
                                });
                              }}
                            />
                            {requiredMissing(entry.key) && (
                              <p className="text-xs text-error-600 dark:text-error-400">
                                {d("required")}
                              </p>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                              <span className="me-1 text-error-500">*</span>
                              {d("route")}
                            </label>
                            <input
                              type="text"
                              disabled={disabled}
                              aria-label={d("route")}
                              placeholder="/system/resource"
                              value={entry.path}
                              className={`${fieldClass} ${
                                conflictOwner || requiredMissing(entry.path)
                                  ? "border-error-500"
                                  : ""
                              }`}
                              onChange={(event) => {
                                const val = event.target.value;
                                update({
                                  entries: editor.entries.map((e, i) =>
                                    i === index ? { ...e, path: val } : e,
                                  ),
                                });
                              }}
                            />
                            {conflictOwner ? (
                              <p role="alert" className="text-xs text-error-600 dark:text-error-400">
                                {t("developer.menuPathConflictOwner", {
                                  key: conflictOwner,
                                })}
                              </p>
                            ) : requiredMissing(entry.path) ? (
                              <p className="text-xs text-error-600 dark:text-error-400">
                                {d("required")}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {section === "operations" && editor.nodeKind === "resource" && (
          <div
            role="tabpanel"
            id="resource-editor-panel-operations"
            aria-labelledby="resource-editor-tab-operations"
            className="space-y-5"
          >
            <div className="space-y-4">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">
                  {d("operations")}
                </h3>
                {editor.permissionScope !== "*" && (
                  <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                    {d("operationsHint")}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  {d("permissionScope")}
                </div>
                <div
                  role="group"
                  data-testid="editor-permission-scope"
                  aria-label={d("permissionScope")}
                  className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
                >
                  {(
                    [
                      ["", d("configuredScope")],
                      ["*", d("allScope")],
                    ] as const
                  ).map(([val, textLabel]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={disabled}
                      aria-pressed={(editor.permissionScope ?? "") === val}
                      onClick={() => update({ permissionScope: val })}
                      className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                        (editor.permissionScope ?? "") === val
                          ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                          : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                      }`}
                    >
                      {textLabel}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {d("permissionScopeHint")}
                </p>
              </div>
            </div>

            {editor.permissionScope !== "*" && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
                <nav aria-label={d("operation")} className="space-y-2">
                  {catalog.operations.map((op) => {
                    const isActive = activeOperation === op;
                    const enabled = editor.operations.includes(op);
                    return (
                      <div
                        key={op}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                          isActive
                            ? "border-brand-400 bg-brand-50/60 dark:border-brand-500/60 dark:bg-brand-500/10"
                            : "border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:hover:bg-white/[0.03]"
                        }`}
                      >
                        <button
                          type="button"
                          aria-current={isActive ? "true" : undefined}
                          onClick={() => update({ editorOperation: op })}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                        >
                          <OperationIcon
                            op={op}
                            className={`size-4 shrink-0 ${
                              isActive
                                ? "text-brand-600 dark:text-brand-300"
                                : "text-gray-400"
                            }`}
                          />
                          <span className="min-w-0">
                            <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                              {t(`operations.${op}`, { defaultValue: op })}
                            </strong>
                            <code className="block text-xs text-gray-500 dark:text-gray-400">
                              {op}
                            </code>
                          </span>
                        </button>
                        <Switch
                          checked={enabled}
                          disabled={disabled}
                          ariaLabel={`${d("enable")} ${op}`}
                          onChange={(checked) => toggleOperation(op, checked)}
                        />
                      </div>
                    );
                  })}
                </nav>

                <div className="min-w-0 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">
                        {t(`operations.${activeOperation}`, {
                          defaultValue: activeOperation,
                        })}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          editor.operations.includes(activeOperation)
                            ? "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                            : "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400"
                        }`}
                      >
                        {editor.operations.includes(activeOperation)
                          ? d("enabled")
                          : d("notEnabled")}
                      </span>
                    </div>
                    {editor.operations.includes(activeOperation) && (
                      <AButton
                        disabled={disabled}
                        onClick={() => addFeature(activeOperation)}
                      >
                        <PlusIcon aria-hidden="true" className="size-4" />
                        {d("addFeature")}
                      </AButton>
                    )}
                  </div>

                  {!editor.operations.includes(activeOperation) ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 px-6 py-10 text-center dark:border-gray-700 dark:bg-white/[0.02]">
                      <ToggleLeftIcon
                        aria-hidden="true"
                        className="size-8 text-gray-400"
                      />
                      <strong className="text-sm font-medium text-gray-900 dark:text-white/90">
                        {d("operationDisabled")}
                      </strong>
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">
                        {d("enableOperationHint")}
                      </p>
                      <div className="pt-2">
                        <AButton
                          disabled={disabled}
                          onClick={() => toggleOperation(activeOperation, true)}
                        >
                          {d("enable")}{" "}
                          {t(`operations.${activeOperation}`, {
                            defaultValue: activeOperation,
                          })}
                        </AButton>
                      </div>
                    </div>
                  ) : !activeFeatures.length ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 px-6 py-10 text-center dark:border-gray-700 dark:bg-white/[0.02]">
                      <BlocksIcon
                        aria-hidden="true"
                        className="size-8 text-gray-400"
                      />
                      <strong className="text-sm font-medium text-gray-900 dark:text-white/90">
                        {d("noFeatures")}
                      </strong>
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">
                        {d("noFeaturesHint")}
                      </p>
                      <div className="pt-2">
                        <AButton
                          disabled={disabled}
                          onClick={() => addFeature(activeOperation)}
                        >
                          {d("addFeature")}
                        </AButton>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                      {activeFeatures.map(({ feature, index }) => {
                        const openList = expandedFeatures[activeOperation] ?? [];
                        const isOpen = openList.includes(index);
                        return (
                          <div
                            key={index}
                            data-testid="catalog-feature"
                            className="bg-white dark:bg-gray-900"
                          >
                            <div className="flex items-center gap-3 px-4 py-3.5">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                onClick={() =>
                                  setExpandedFeatures((prev) => {
                                    const cur = prev[activeOperation] ?? [];
                                    return {
                                      ...prev,
                                      [activeOperation]: cur.includes(index)
                                        ? cur.filter((i) => i !== index)
                                        : [...cur, index],
                                    };
                                  })
                                }
                                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-start"
                              >
                                <strong className="text-sm font-medium text-gray-900 dark:text-white/90">
                                  {feature.zh || feature.en || d("newFeature")}
                                </strong>
                                <code className="text-xs text-gray-500 dark:text-gray-400">
                                  {feature.key}
                                </code>
                                <span className="ms-auto text-xs text-gray-500 dark:text-gray-400">
                                  {feature.buttons.length} {d("buttonCountLabel")} /{" "}
                                  {feature.http.length + feature.grpc.length}{" "}
                                  {d("endpointCountLabel")}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() => removeFeature(index)}
                                className="shrink-0 text-xs font-medium text-error-600 hover:underline disabled:opacity-40 dark:text-error-400"
                              >
                                {d("remove")}
                              </button>
                              <ChevronDownIcon
                                aria-hidden="true"
                                className={`size-4 shrink-0 text-gray-400 transition-transform ${
                                  isOpen ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                            {isOpen && (
                              <div
                                data-testid="catalog-feature-form"
                                className="space-y-5 border-t border-gray-200 p-4 dark:border-gray-800"
                              >
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                  <div className="space-y-1.5 md:col-span-2">
                                    <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <span className="me-1 text-error-500">*</span>
                                      {d("identifier")}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={disabled}
                                      aria-label={d("identifier")}
                                      value={feature.key}
                                      className={`${fieldClass} ${
                                        requiredMissing(feature.key)
                                          ? "border-error-500"
                                          : ""
                                      }`}
                                      onChange={(event) =>
                                        patchFeature(index, { key: event.target.value })
                                      }
                                    />
                                  </div>
                                  <div className="space-y-1.5">
                                    <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <span className="me-1 text-error-500">*</span>
                                      {d("zh")}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={disabled}
                                      aria-label={d("zh")}
                                      value={feature.zh}
                                      className={`${fieldClass} ${
                                        requiredMissing(feature.zh)
                                          ? "border-error-500"
                                          : ""
                                      }`}
                                      onChange={(event) =>
                                        patchFeature(index, { zh: event.target.value })
                                      }
                                    />
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("featureNameUsage")}
                                    </p>
                                  </div>
                                  <div className="space-y-1.5">
                                    <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <span className="me-1 text-error-500">*</span>
                                      English
                                    </label>
                                    <input
                                      type="text"
                                      disabled={disabled}
                                      aria-label="English"
                                      value={feature.en}
                                      className={`${fieldClass} ${
                                        requiredMissing(feature.en)
                                          ? "border-error-500"
                                          : ""
                                      }`}
                                      onChange={(event) =>
                                        patchFeature(index, { en: event.target.value })
                                      }
                                    />
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("featureNameUsage")}
                                    </p>
                                  </div>
                                  <div className="space-y-1.5">
                                    <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                                      {d("permissionResource")}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={disabled}
                                      aria-label={d("permissionResource")}
                                      placeholder="user / role / action"
                                      value={feature.permissionResource ?? ""}
                                      className={fieldClass}
                                      onChange={(event) =>
                                        patchFeature(index, {
                                          permissionResource: event.target.value,
                                        })
                                      }
                                    />
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("permissionResourceHint")}
                                    </p>
                                  </div>
                                  <div className="space-y-1.5">
                                    <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                                      {d("operation")}
                                    </label>
                                    <SimpleSelect
                                      ariaLabel={d("operation")}
                                      disabled={disabled}
                                      value={feature.operation}
                                      options={operationOptions}
                                      onChange={(val) =>
                                        patchFeature(index, { operation: String(val) })
                                      }
                                    />
                                  </div>
                                </div>

                                {!!scopeEntryOptions.length && (
                                  <div className="space-y-1.5">
                                    <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                                      {d("featureEntries")}
                                    </div>
                                    <div className="max-h-36 space-y-1.5 overflow-auto rounded-lg border border-gray-200 p-2.5 dark:border-gray-700">
                                      {scopeEntryOptions.map((opt) => (
                                        <Checkbox
                                          key={opt.value}
                                          disabled={disabled}
                                          checked={(feature.entryKeys ?? []).includes(
                                            opt.value,
                                          )}
                                          ariaLabel={opt.label}
                                          label={opt.label}
                                          onChange={(checked) => {
                                            const current = feature.entryKeys ?? [];
                                            patchFeature(index, {
                                              entryKeys: checked
                                                ? [...current, opt.value]
                                                : current.filter((v) => v !== opt.value),
                                            });
                                          }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <h4 className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <MousePointer2Icon
                                        aria-hidden="true"
                                        className="size-4 text-gray-400"
                                      />
                                      <span>{d("frontendButtons")}</span>
                                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                                        {feature.buttons.length}
                                      </span>
                                    </h4>
                                    <AButton
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, {
                                          buttons: [
                                            ...feature.buttons,
                                            `${editor.key.replace(":", ":btn:")}:`,
                                          ],
                                        })
                                      }
                                    >
                                      <PlusIcon aria-hidden="true" className="size-3.5" />
                                      {d("addButton")}
                                    </AButton>
                                  </div>
                                  {feature.buttons.map((btn, bi) => (
                                    <div
                                      key={bi}
                                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
                                    >
                                      <input
                                        type="text"
                                        disabled={disabled}
                                        aria-label={d("buttonKey")}
                                        placeholder={d("buttonKey")}
                                        value={btn}
                                        className={fieldClass}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            buttons: feature.buttons.map((v, i) =>
                                              i === bi ? event.target.value : v,
                                            ),
                                          })
                                        }
                                      />
                                      <button
                                        type="button"
                                        disabled={disabled}
                                        aria-label={`${d("remove")} ${d("buttonKey")} ${bi + 1}`}
                                        title={d("remove")}
                                        onClick={() =>
                                          patchFeature(index, {
                                            buttons: feature.buttons.filter(
                                              (_, i) => i !== bi,
                                            ),
                                          })
                                        }
                                        className="inline-flex size-10 items-center justify-center rounded-lg text-error-600 hover:bg-error-50 disabled:opacity-40 dark:text-error-400 dark:hover:bg-error-500/10"
                                      >
                                        <TrashBinIcon aria-hidden="true" className="size-4" />
                                      </button>
                                    </div>
                                  ))}
                                  {!feature.buttons.length && (
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("noButtons")}
                                    </p>
                                  )}
                                </div>

                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <h4 className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <NetworkIcon
                                        aria-hidden="true"
                                        className="size-4 text-gray-400"
                                      />
                                      <span>{d("http")}</span>
                                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                                        {feature.http.length}
                                      </span>
                                    </h4>
                                    <AButton
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, {
                                          http: [
                                            ...feature.http,
                                            { method: "GET", path: "" },
                                          ],
                                        })
                                      }
                                    >
                                      <PlusIcon aria-hidden="true" className="size-3.5" />
                                      {d("addHttp")}
                                    </AButton>
                                  </div>
                                  {!!feature.http.length && (
                                    <div className="grid grid-cols-[110px_minmax(0,1fr)_40px] gap-2 text-xs text-gray-500 dark:text-gray-400">
                                      <span>{d("method")}</span>
                                      <span>{d("path")}</span>
                                    </div>
                                  )}
                                  {feature.http.map((endpoint, hi) => (
                                    <div
                                      key={hi}
                                      className="grid grid-cols-[110px_minmax(0,1fr)_auto] gap-2"
                                    >
                                      <SimpleSelect
                                        ariaLabel={d("method")}
                                        disabled={disabled}
                                        value={endpoint.method}
                                        options={methods}
                                        onChange={(val) =>
                                          patchFeature(index, {
                                            http: feature.http.map((item, i) =>
                                              i === hi
                                                ? { ...item, method: String(val) }
                                                : item,
                                            ),
                                          })
                                        }
                                      />
                                      <input
                                        type="text"
                                        disabled={disabled}
                                        aria-label={d("path")}
                                        placeholder="/api/resource"
                                        value={endpoint.path}
                                        className={fieldClass}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            http: feature.http.map((item, i) =>
                                              i === hi
                                                ? { ...item, path: event.target.value }
                                                : item,
                                            ),
                                          })
                                        }
                                      />
                                      <button
                                        type="button"
                                        disabled={disabled}
                                        aria-label={`${d("remove")} ${d("http")} ${hi + 1}`}
                                        title={d("remove")}
                                        onClick={() =>
                                          patchFeature(index, {
                                            http: feature.http.filter((_, i) => i !== hi),
                                          })
                                        }
                                        className="inline-flex size-10 items-center justify-center rounded-lg text-error-600 hover:bg-error-50 disabled:opacity-40 dark:text-error-400 dark:hover:bg-error-500/10"
                                      >
                                        <TrashBinIcon aria-hidden="true" className="size-4" />
                                      </button>
                                    </div>
                                  ))}
                                  {!feature.http.length && (
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("noHttp")}
                                    </p>
                                  )}
                                </div>

                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <h4 className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200">
                                      <WorkflowIcon
                                        aria-hidden="true"
                                        className="size-4 text-gray-400"
                                      />
                                      <span>{d("grpc")}</span>
                                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                                        {feature.grpc.length}
                                      </span>
                                    </h4>
                                    <AButton
                                      disabled={disabled}
                                      onClick={() =>
                                        patchFeature(index, {
                                          grpc: [...feature.grpc, ""],
                                        })
                                      }
                                    >
                                      <PlusIcon aria-hidden="true" className="size-3.5" />
                                      {d("addGrpc")}
                                    </AButton>
                                  </div>
                                  {feature.grpc.map((grpcPath, gi) => (
                                    <div
                                      key={gi}
                                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
                                    >
                                      <input
                                        type="text"
                                        disabled={disabled}
                                        aria-label={d("grpc")}
                                        placeholder="/package.Service/Method"
                                        value={grpcPath}
                                        className={fieldClass}
                                        onChange={(event) =>
                                          patchFeature(index, {
                                            grpc: feature.grpc.map((v, i) =>
                                              i === gi ? event.target.value : v,
                                            ),
                                          })
                                        }
                                      />
                                      <button
                                        type="button"
                                        disabled={disabled}
                                        aria-label={`${d("remove")} ${d("grpc")} ${gi + 1}`}
                                        title={d("remove")}
                                        onClick={() =>
                                          patchFeature(index, {
                                            grpc: feature.grpc.filter((_, i) => i !== gi),
                                          })
                                        }
                                        className="inline-flex size-10 items-center justify-center rounded-lg text-error-600 hover:bg-error-50 disabled:opacity-40 dark:text-error-400 dark:hover:bg-error-500/10"
                                      >
                                        <TrashBinIcon aria-hidden="true" className="size-4" />
                                      </button>
                                    </div>
                                  ))}
                                  {!feature.grpc.length && (
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("noGrpc")}
                                    </p>
                                  )}
                                </div>

                                <p className="flex items-start gap-2 text-xs text-gray-500 dark:text-gray-400">
                                  <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                                  <span>{d("mappingHint")}</span>
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
