import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { Modal } from "@/components/ui/modal";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BlocksIcon,
  BoltIcon,
  BoxIcon,
  ChevronDownIcon,
  CloseLineIcon,
  CornerUpRightIcon,
  EyeCloseIcon,
  EyeIcon,
  FolderIcon,
  FolderInputIcon,
  LayoutIcon,
  Link2Icon,
  PanelTopDashedIcon,
  PanelTopIcon,
  PencilIcon,
  PlusIcon,
  ReplaceIcon,
  Settings2Icon,
  ShieldCheckIcon,
  SliderHorizontalIcon,
  TrashBinIcon,
} from "@/icons";
import { resourceBreadcrumb } from "../components/resource-catalog";
import { childOrderKey, resourceChildren } from "../components/resource-order";
import {
  referencedOperations,
  supportsResourceReferences,
} from "../components/resource-references";
import { AButton } from "../admin-ui";
import SimpleSelect from "../SimpleSelect";
import {
  enabledScopes,
  isResourceHidden,
  setResourceVisibility,
  text,
  type Draft,
  type ResourceDetailTab,
} from "./catalog-model";
import groupPreview from "./data/permission-groups.json";
import {
  applyResourceEditor,
  createResourceEditor,
  ResourceEditorError,
} from "./resource-editor-model";
import ResourceEditor from "./ResourceEditor";
import ResourceFeatureMappings from "./ResourceFeatureMappings";
import {
  canMoveResource,
  moveReference,
  moveResource,
  resourceStep,
  type ResourceDestination,
  type ResourceKeyChange,
} from "./resource-movement";
import { mergeKeyRenames } from "./resource-renames";
import {
  expandedCacheKey,
  mergeScopeExpanded,
  readScopeExpandedCache,
  remapScopeExpandedCache,
  resolveScopeExpanded,
  writeScopeExpandedCache,
} from "./resource-tree-expanded-cache";
import ResourceTree from "./ResourceTree";

interface Props {
  draft: Draft;
  disabled: boolean;
  navigate: (action: () => void) => void;
  onUpdate: (mutate: (draft: Draft) => void) => void;
  onNotice: (message: string) => void;
  onError: (code: string) => void;
}

function OpIcon({ op }: { op: string }) {
  if (op === "read") return <EyeIcon aria-hidden="true" className="size-4" />;
  if (op === "create") return <PlusIcon aria-hidden="true" className="size-4" />;
  if (op === "update") return <PencilIcon aria-hidden="true" className="size-4" />;
  if (op === "delete") return <TrashBinIcon aria-hidden="true" className="size-4" />;
  return <BoltIcon aria-hidden="true" className="size-4" />;
}

export default function CatalogResources({
  draft,
  disabled,
  navigate,
  onUpdate,
  onNotice,
  onError,
}: Props) {
  const auth = useAuth();
  const { t, i18n } = useTranslation();
  const cacheKey = expandedCacheKey(auth.user?.id ?? "");
  const d = (key: string) => t(`developer.${key}`);
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  const catalog = draft.document;
  const ui = draft.ui;
  const resources = catalog.resource_catalog.resources;
  const visibleScopes = useMemo(() => enabledScopes(catalog), [catalog]);

  useEffect(() => {
    if (visibleScopes.length > 0 && !visibleScopes.includes(ui.scope)) {
      const nextScope = visibleScopes[0]!;
      onUpdate((next) => {
        next.ui.scope = nextScope;
        if (!next.ui.resource.startsWith(`${nextScope}:`)) {
          next.ui.resource = "";
        }
      });
    }
  }, [visibleScopes, ui.scope, onUpdate]);

  const [formError, setFormError] = useState("");
  const [errorPath, setErrorPath] = useState("");
  const [keyChanges, setKeyChanges] = useState<ResourceKeyChange[]>([]);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveParent, setMoveParent] = useState<string>("");
  const [removeTarget, setRemoveTarget] = useState("");
  const [jumpTarget, setJumpTarget] = useState("");
  const [openOps, setOpenOps] = useState<string[]>([]);
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const treeRef = useRef<HTMLElement>(null);
  const scopeViews = useRef(new Map<string, { query: string; resource: string }>());

  useEffect(() => () => clearTimeout(jumpTimer.current), []);

  function persistScopeExpanded(
    scope: string,
    expanded: string[],
    sourceResources: typeof resources = resources,
  ) {
    const prefix = `${scope}:`;
    const keys = [
      ...new Set(
        expanded.filter(
          (key) =>
            key.startsWith(prefix) && sourceResources[key]?.kind === "directory",
        ),
      ),
    ];
    const cache = readScopeExpandedCache(localStorage, cacheKey);
    writeScopeExpandedCache(localStorage, cacheKey, { ...cache, [scope]: keys });
  }

  useEffect(() => {
    const cache = readScopeExpandedCache(localStorage, cacheKey);
    const resolved = resolveScopeExpanded(cache, resources, ui.scope);
    if (!resolved.hit) {
      writeScopeExpandedCache(localStorage, cacheKey, {
        ...cache,
        [ui.scope]: resolved.keys,
      });
    }
    const merged = mergeScopeExpanded(ui.expanded, ui.scope, resolved.keys);
    const changed =
      merged.length !== ui.expanded.length ||
      merged.some((item, index) => item !== ui.expanded[index]);
    if (changed) {
      onUpdate((next) => {
        next.ui.expanded = mergeScopeExpanded(
          next.ui.expanded,
          ui.scope,
          resolved.keys,
        );
      });
    }
    // Sync when mounting or switching active scope/user cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.scope, cacheKey]);

  const selected = ui.resource.startsWith(`${ui.scope}:`)
    ? resources[ui.resource]
    : undefined;

  useEffect(() => {
    setOpenOps([]);
  }, [ui.resource]);

  const label = (key: string) =>
    text(catalog, locale, "resources", key) ||
    text(catalog, "en-US", "resources", key) ||
    key;
  const breadcrumb = (key: string) =>
    resourceBreadcrumb(catalog.resource_catalog, key, label);

  const nodeType = (key: string) => {
    if (resources[key]?.kind === "resource") return "resource";
    if (resources[key]?.parent) return "subdirectory";
    return "directory";
  };

  const selectedSiblings = useMemo(
    () =>
      resourceChildren(
        catalog.resource_catalog,
        selected?.parent ?? "",
        ui.scope,
      ),
    [catalog.resource_catalog, selected?.parent, ui.scope],
  );
  const selectedPosition =
    selectedSiblings.findIndex(
      (item) => item.kind === "node" && item.key === ui.resource,
    ) + 1;

  const moveOptions = useMemo(() => {
    const key = ui.resource;
    const parent = selected?.parent ?? "";
    const options = Object.keys(resources)
      .filter(
        (target) => target !== parent && canMoveResource(catalog, key, target),
      )
      .map((value) => ({ value, label: breadcrumb(value) }))
      .toSorted((a, b) => a.label.localeCompare(b.label));
    if (parent && canMoveResource(catalog, key, "")) {
      options.unshift({ value: "", label: d("rootDirectory") });
    }
    return options;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, resources, ui.resource, selected?.parent, locale]);

  const referenceCollection = supportsResourceReferences(selected);
  const detailTab: ResourceDetailTab = (() => {
    const tab = ui.resourceTab;
    if (tab === "references" && referenceCollection) return tab;
    if (
      (tab === "entries" || tab === "operations") &&
      selected?.kind === "resource"
    )
      return tab;
    return "basic";
  })();

  const upDestination = resourceStep(catalog, ui.resource, -1);
  const downDestination = resourceStep(catalog, ui.resource, 1);

  const stepHint = (direction: -1 | 1) => {
    const destination = direction < 0 ? upDestination : downDestination;
    if (!destination) return d(direction < 0 ? "up" : "down");
    return destination.parent === (selected?.parent ?? "")
      ? d("moveSiblingHint")
      : `${d("moveTo")} ${
          destination.parent ? breadcrumb(destination.parent) : d("rootDirectory")
        }`;
  };

  const entries = Object.entries(selected?.entries ?? {});

  function jumpToResource(
    key: string,
    nextResources: typeof resources = resources,
  ) {
    if (!nextResources[key] || !key.startsWith(`${ui.scope}:`)) {
      onError("invalidReference");
      return;
    }
    navigate(() => {
      onUpdate((next) => {
        next.ui.resource = key;
        next.ui.query = "";
        const expanded = new Set(next.ui.expanded);
        const ancestors = new Set<string>();
        for (
          let parent = next.document.resource_catalog.resources[key]?.parent;
          parent && !ancestors.has(parent);
          parent = next.document.resource_catalog.resources[parent]?.parent
        ) {
          ancestors.add(parent);
          expanded.add(parent);
        }
        next.ui.expanded = [...expanded];
        persistScopeExpanded(
          next.ui.scope,
          next.ui.expanded,
          next.document.resource_catalog.resources,
        );
      });
      clearTimeout(jumpTimer.current);
      setJumpTarget(key);
      requestAnimationFrame(() => {
        const el = [
          ...(treeRef.current?.querySelectorAll<HTMLElement>("[data-resource-key]") ??
            []),
        ].find((node) => node.dataset.resourceKey === key);
        el?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
        });
      });
      jumpTimer.current = setTimeout(() => setJumpTarget(""), 1800);
    });
  }

  function relocate(key: string, destination: ResourceDestination) {
    if (disabled) return false;
    let movedKey = "";
    let movedResources: typeof resources | undefined;
    navigate(() => {
      try {
        const result = moveResource(
          catalog,
          key,
          destination,
          ui.resourceRenames,
        );
        if (!result.moved) {
          onNotice(d("positionUnchanged"));
          return;
        }
        onUpdate((next) => {
          next.document = result.document;
          next.ui.resource = result.key;
          next.ui.resourceRenames = mergeKeyRenames(
            next.ui.resourceRenames,
            result.resourceKeys,
          );
          next.ui.featureRenames = mergeKeyRenames(
            next.ui.featureRenames,
            result.featureKeys,
          );
          next.ui.expanded = [
            ...new Set(
              next.ui.expanded.map((id) => result.resourceKeys[id] ?? id),
            ),
          ];
          const cache = readScopeExpandedCache(localStorage, cacheKey);
          const remapped = remapScopeExpandedCache(cache, result.resourceKeys);
          writeScopeExpandedCache(localStorage, cacheKey, remapped);
          persistScopeExpanded(
            next.ui.scope,
            next.ui.expanded,
            next.document.resource_catalog.resources,
          );
        });
        setKeyChanges(result.changes);
        movedKey = result.key;
        movedResources = result.document.resource_catalog.resources;
        onNotice(d(result.changes.length > 0 ? "movedWithWords" : "orderSaved"));
      } catch (err) {
        onError(
          err instanceof Error && err.message === "identifierTooLong"
            ? "identifierTooLong"
            : "invalidMove",
        );
      }
    });
    if (movedKey) jumpToResource(movedKey, movedResources);
    return !!movedKey;
  }

  function reorderReference(
    owner: string,
    key: string,
    destination: ResourceDestination,
  ) {
    if (disabled) return;
    try {
      const before = resourceChildren(catalog.resource_catalog, owner, ui.scope)
        .map(childOrderKey)
        .join("|");
      const next = moveReference(catalog, owner, key, destination);
      const after = resourceChildren(next.resource_catalog, owner, ui.scope)
        .map(childOrderKey)
        .join("|");
      if (before === after) {
        onNotice(d("positionUnchanged"));
        return;
      }
      onUpdate((draftState) => {
        draftState.document = next;
      });
      onNotice(d("referenceOrderSaved"));
    } catch {
      onError("invalidMove");
    }
  }

  function openCreate() {
    navigate(() => {
      setFormError("");
      setErrorPath("");
      const parent = selected?.kind === "directory" ? ui.resource : "";
      onUpdate((next) => {
        next.ui.resourceEditor = createResourceEditor(
          next.document,
          ui.scope,
          "",
          parent,
        );
      });
    });
  }

  function openEdit(
    section: "basic" | "entries" | "operations" = "basic",
    operation = "",
  ) {
    if (!selected) return;
    navigate(() => {
      setFormError("");
      setErrorPath("");
      onUpdate((next) => {
        const editor = createResourceEditor(next.document, ui.scope, ui.resource);
        editor.editorTab = section;
        editor.editorOperation = operation;
        next.ui.resourceEditor = editor;
      });
    });
  }

  function handleSaveEditor() {
    const editor = ui.resourceEditor;
    if (!editor || disabled) return;
    setFormError("");
    setErrorPath("");
    try {
      const nextDoc = applyResourceEditor(
        catalog,
        ui.scope,
        editor,
        ui.resourceRenames,
      );
      onUpdate((next) => {
        next.document = nextDoc;
        next.ui.resource = editor.key;
        next.ui.query = "";
        const expanded = new Set(next.ui.expanded);
        for (
          let parent = editor.parent;
          parent;
          parent = nextDoc.resource_catalog.resources[parent]?.parent ?? ""
        ) {
          expanded.add(parent);
        }
        next.ui.expanded = [...expanded];
        persistScopeExpanded(
          next.ui.scope,
          next.ui.expanded,
          nextDoc.resource_catalog.resources,
        );
        next.ui.resourceTab = editor.editorTab || "basic";
        next.ui.resourceEditor = null;
      });
      onNotice(d("savedToDraft"));
    } catch (err) {
      setFormError(err instanceof ResourceEditorError ? err.code : "invalid");
      setErrorPath(err instanceof ResourceEditorError ? err.path : "");
    }
  }

  function handleRequestRemove() {
    const key = ui.resource;
    if (
      Object.values(resources).some((node) => node.references?.includes(key))
    ) {
      onError("referenceInUse");
      return;
    }
    if (Object.values(resources).some((node) => node.parent === key)) {
      onError("hasChildren");
      return;
    }
    setRemoveTarget(key);
  }

  function confirmRemove() {
    const key = removeTarget;
    setRemoveTarget("");
    if (!key) return;
    onUpdate((next) => {
      const nodes = next.document.resource_catalog.resources;
      const node = nodes[key];
      for (const binding of Object.values(node?.operations ?? {})) {
        for (const feature of binding.button_keys) {
          delete next.document.resource_catalog.buttons[feature];
        }
      }
      delete nodes[key];
      for (const sibling of Object.values(nodes)) {
        if (sibling.child_order) {
          sibling.child_order = sibling.child_order.filter(
            (item) => item.key !== key,
          );
        }
      }
      next.ui.resource = "";
    });
  }

  const selectedHidden = selected
    ? isResourceHidden(resources, ui.resource)
    : false;

  return (
    <div className="space-y-5">
      {visibleScopes.length > 1 && (
        <div className="catalog-scope-switch flex flex-wrap items-center gap-4">
          <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
            {d("scope")}
          </span>
          <div
            role="group"
            aria-label={d("scope")}
            className="inline-flex max-w-full overflow-x-auto rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
          >
            {visibleScopes.map((key) => (
              <button
                key={key}
                type="button"
                disabled={disabled}
                aria-pressed={ui.scope === key}
                onClick={() => {
                  if (key === ui.scope) return;
                  navigate(() => {
                    persistScopeExpanded(ui.scope, ui.expanded);
                    scopeViews.current.set(ui.scope, {
                      query: ui.query,
                      resource: ui.resource,
                    });
                    const view = scopeViews.current.get(key);
                    onUpdate((next) => {
                      next.ui.scope = key;
                      next.ui.resource =
                        view &&
                        next.document.resource_catalog.resources[view.resource]
                          ? view.resource
                          : "";
                      next.ui.query = view?.query ?? "";
                      const cache = readScopeExpandedCache(
                        localStorage,
                        cacheKey,
                      );
                      const resolved = resolveScopeExpanded(
                        cache,
                        next.document.resource_catalog.resources,
                        key,
                      );
                      next.ui.expanded = mergeScopeExpanded(
                        next.ui.expanded,
                        key,
                        resolved.keys,
                      );
                      if (!resolved.hit) {
                        writeScopeExpandedCache(localStorage, cacheKey, {
                          ...cache,
                          [key]: resolved.keys,
                        });
                      }
                    });
                  });
                }}
                className={`min-w-16 rounded-md px-4 py-1 text-sm font-medium transition ${
                  ui.scope === key
                    ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                    : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid min-h-[550px] grid-cols-1 overflow-hidden rounded-xl border border-gray-200 bg-white lg:grid-cols-[360px_minmax(0,1fr)] dark:border-gray-800 dark:bg-gray-900">
        <aside
          ref={treeRef}
          className="border-b border-gray-200 p-4.5 lg:border-e lg:border-b-0 dark:border-gray-800"
        >
          <span className="sr-only" role="status" aria-live="polite">
            {jumpTarget ? `${d("jumpedToResource")} ${breadcrumb(jumpTarget)}` : ""}
          </span>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white/90">
              {d("resourceTree")}
            </h3>
            <AButton
              active
              testId="add-resource-node"
              disabled={disabled}
              onClick={openCreate}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              {d("add")}
            </AButton>
          </div>
          <div className="relative">
            <input
              type="text"
              aria-label={d("searchResources")}
              placeholder={d("searchResources")}
              value={ui.query}
              onChange={(event) => {
                const value = event.target.value;
                onUpdate((next) => {
                  next.ui.query = value;
                });
              }}
              className="h-9 w-full rounded-lg border border-gray-300 bg-white ps-3 pe-8 text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
            {ui.query && (
              <button
                type="button"
                aria-label={t("common.reset")}
                onClick={() =>
                  onUpdate((next) => {
                    next.ui.query = "";
                  })
                }
                className="absolute inset-y-0 end-0 grid w-8 place-items-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <CloseLineIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
          <p className="mt-3 mb-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            {d("treeHierarchyHint")}
          </p>
          <ResourceTree
            catalog={catalog}
            scope={ui.scope}
            query={ui.query}
            editable={!disabled && !ui.resourceEditor && !ui.groupEditor && !ui.buffer}
            selected={ui.resource}
            expanded={ui.expanded}
            jumpTarget={jumpTarget}
            label={label}
            onToggleExpand={(key) =>
              onUpdate((next) => {
                next.ui.expanded = next.ui.expanded.includes(key)
                  ? next.ui.expanded.filter((k) => k !== key)
                  : [...next.ui.expanded, key];
                persistScopeExpanded(
                  next.ui.scope,
                  next.ui.expanded,
                  next.document.resource_catalog.resources,
                );
              })
            }
            onEnsureExpand={(key) =>
              onUpdate((next) => {
                if (!next.ui.expanded.includes(key)) {
                  next.ui.expanded = [...next.ui.expanded, key];
                  persistScopeExpanded(
                    next.ui.scope,
                    next.ui.expanded,
                    next.document.resource_catalog.resources,
                  );
                }
              })
            }
            onSelect={(key) => {
              if (key === ui.resource && !ui.resourceEditor) return;
              navigate(() => {
                onUpdate((next) => {
                  next.ui.resource = key;
                });
              });
            }}
            onMove={relocate}
            onReferenceMove={reorderReference}
          />
        </aside>

        {ui.resourceEditor ? (
          <ResourceEditor
            catalog={catalog}
            scope={ui.scope}
            editor={ui.resourceEditor}
            disabled={disabled}
            error={formError}
            errorPath={errorPath}
            onChange={(nextEditor) => {
              setFormError("");
              setErrorPath("");
              onUpdate((next) => {
                next.ui.resourceEditor = nextEditor;
              });
            }}
            onSave={handleSaveEditor}
            onCancel={() => navigate(() => {})}
          />
        ) : selected ? (
          <section
            className="min-w-0 p-5 sm:p-6"
            data-testid="developer-resource"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white/95">
                  <span>{label(ui.resource)}</span>
                  <span className="inline-flex items-center rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                    {d(nodeType(ui.resource))}
                  </span>
                </h2>
                <code
                  className={`block text-xs break-all ${
                    keyChanges.some((c) => c.after === ui.resource)
                      ? "font-medium text-brand-600 dark:text-brand-300"
                      : "text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {ui.resource}
                </code>
                {selected.parent && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {breadcrumb(ui.resource)}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AButton
                  disabled={disabled || !moveOptions.length}
                  onClick={() => {
                    setMoveParent(moveOptions[0]?.value ?? "");
                    setMoveDialogOpen(true);
                  }}
                >
                  <FolderInputIcon aria-hidden="true" className="size-4" />
                  {d("moveTo")}
                </AButton>
                <AButton
                  disabled={disabled || !upDestination}
                  ariaLabel={d("up")}
                  onClick={() => {
                    if (upDestination) relocate(ui.resource, upDestination);
                  }}
                >
                  <span title={stepHint(-1)} className="inline-flex">
                    <ArrowUpIcon aria-hidden="true" className="size-4" />
                  </span>
                </AButton>
                <AButton
                  disabled={disabled || !downDestination}
                  ariaLabel={d("down")}
                  onClick={() => {
                    if (downDestination) relocate(ui.resource, downDestination);
                  }}
                >
                  <span title={stepHint(1)} className="inline-flex">
                    <ArrowDownIcon aria-hidden="true" className="size-4" />
                  </span>
                </AButton>
                <AButton
                  testId="toggle-resource-visibility"
                  disabled={disabled}
                  onClick={() => {
                    const nextVisible = selectedHidden;
                    onUpdate((next) => {
                      setResourceVisibility(
                        next.document.resource_catalog.resources,
                        ui.resource,
                        nextVisible,
                      );
                    });
                  }}
                >
                  {selectedHidden ? (
                    <EyeIcon aria-hidden="true" className="size-4" />
                  ) : (
                    <EyeCloseIcon aria-hidden="true" className="size-4" />
                  )}
                  {d(selectedHidden ? "showNode" : "hideNode")}
                </AButton>
                <AButton
                  disabled={disabled}
                  onClick={() =>
                    openEdit(detailTab === "references" ? "basic" : detailTab)
                  }
                >
                  <PencilIcon aria-hidden="true" className="size-4" />
                  {d("edit")}
                </AButton>
                <AButton danger disabled={disabled} onClick={handleRequestRemove}>
                  {d("delete")}
                </AButton>
              </div>
            </div>

            {keyChanges.some((change) => change.after === ui.resource) && (
              <section
                role="status"
                aria-live="polite"
                className="mt-4 space-y-2 rounded-xl border border-brand-200 bg-brand-50/60 p-4 text-xs dark:border-brand-500/30 dark:bg-brand-500/10"
              >
                <strong className="flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-white/90">
                  <ReplaceIcon aria-hidden="true" className="size-4 text-brand-600 dark:text-brand-300" />
                  {d("wordsChanged")}
                </strong>
                <p className="text-gray-600 dark:text-gray-300">
                  {d("wordMigrationHint")}
                </p>
                <div className="space-y-1">
                  {keyChanges.map((change) => (
                    <div
                      key={change.after}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <code className="break-all text-gray-600 dark:text-gray-300">
                        {change.before}
                      </code>
                      <ArrowRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                      <code className="break-all font-medium text-brand-600 dark:text-brand-300">
                        {change.after}
                      </code>
                      {change.numbered && (
                        <span className="rounded bg-warning-50 px-1.5 py-0.5 text-[11px] text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">
                          {d("conflictNumbered")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="mt-5">
              <div
                role="tablist"
                className="mb-6 flex flex-wrap gap-6 border-b border-gray-200 dark:border-gray-800"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === "basic"}
                  onClick={() =>
                    onUpdate((next) => {
                      next.ui.resourceTab = "basic";
                    })
                  }
                  className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
                >
                  <BoxIcon aria-hidden="true" className="size-4" />
                  {d("basicInfo")}
                </button>
                {selected.kind === "resource" && (
                  <>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailTab === "entries"}
                      onClick={() =>
                        onUpdate((next) => {
                          next.ui.resourceTab = "entries";
                        })
                      }
                      className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
                    >
                      <LayoutIcon aria-hidden="true" className="size-4" />
                      {d("entries")}
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                        {entries.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailTab === "operations"}
                      onClick={() =>
                        onUpdate((next) => {
                          next.ui.resourceTab = "operations";
                        })
                      }
                      className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
                    >
                      <SliderHorizontalIcon aria-hidden="true" className="size-4" />
                      {d("operations")}
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                        {selected.permission_scope === "*"
                          ? "*"
                          : Object.keys(selected.operations ?? {}).length}
                      </span>
                    </button>
                  </>
                )}
                {referenceCollection && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === "references"}
                    onClick={() =>
                      onUpdate((next) => {
                        next.ui.resourceTab = "references";
                      })
                    }
                    className="inline-flex items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-medium text-gray-600 transition hover:text-brand-600 aria-selected:border-brand-500 aria-selected:text-brand-600 dark:text-gray-400 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
                  >
                    <Link2Icon aria-hidden="true" className="size-4" />
                    {d("references")}
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                      {selected.references?.length ?? 0}
                    </span>
                  </button>
                )}
              </div>

              {detailTab === "basic" && (
                <div className="space-y-5">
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
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-5 rounded-xl border border-gray-200 p-5 text-sm sm:grid-cols-2 dark:border-gray-800">
                    <div>
                      <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                        {d("zh")}
                      </dt>
                      <dd className="break-words text-gray-900 dark:text-white/90">
                        {text(catalog, "zh-CN", "resources", ui.resource) || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                        English
                      </dt>
                      <dd className="break-words text-gray-900 dark:text-white/90">
                        {text(catalog, "en-US", "resources", ui.resource) || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                        {d("parent")}
                      </dt>
                      <dd className="break-words text-gray-900 dark:text-white/90">
                        {selected.parent
                          ? breadcrumb(selected.parent)
                          : d("rootDirectory")}
                      </dd>
                    </div>
                    <div>
                      <dt
                        className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400"
                        title={d("positionHint")}
                      >
                        {d("position")}
                      </dt>
                      <dd
                        data-testid="resource-position"
                        className="tabular-nums text-gray-900 dark:text-white/90"
                      >
                        {selectedPosition} / {selectedSiblings.length}
                      </dd>
                    </div>
                    {selected.permission_group && (
                      <div>
                        <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                          {d("linkedPermissionGroup")}
                        </dt>
                        <dd
                          data-testid="resource-permission-group"
                          className="break-words text-gray-900 dark:text-white/90"
                        >
                          {groupPreview.groups.find(
                            (g) => g.key === selected.permission_group,
                          )?.names[locale as "zh-CN" | "en-US"] ||
                            selected.permission_group}
                        </dd>
                      </div>
                    )}
                    {selected.kind === "resource" && (
                      <div>
                        <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                          {d("permissionScope")}
                        </dt>
                        <dd
                          data-testid="resource-permission-scope"
                          className="text-gray-900 dark:text-white/90"
                        >
                          {selected.permission_scope === "*"
                            ? "*"
                            : d("configuredScope")}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="mb-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                        {d("frontendVisible")}
                      </dt>
                      <dd
                        data-testid="resource-frontend-visible"
                        className="text-gray-900 dark:text-white/90"
                      >
                        {d(selectedHidden ? "frontendHidden" : "frontendShown")}
                      </dd>
                    </div>
                  </dl>
                  {selected.kind === "directory" && (
                    <p className="text-[13px] text-gray-500 dark:text-gray-400">
                      {d("directoryContentsHint")}
                    </p>
                  )}
                </div>
              )}

              {detailTab === "entries" && selected.kind === "resource" && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                        <LayoutIcon aria-hidden="true" className="size-4.5" />
                      </span>
                      <div>
                        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-gray-900 dark:text-white/90">
                          <span>{d("entries")}</span>
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                            {entries.length}
                          </span>
                        </h3>
                        <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">
                          {d("entriesDescription")}
                        </p>
                      </div>
                    </div>
                    <AButton disabled={disabled} onClick={() => openEdit("entries")}>
                      <PencilIcon aria-hidden="true" className="size-4" />
                      {d("editEntry")}
                    </AButton>
                  </div>

                  {!entries.length ? (
                    <div className="flex flex-wrap items-center gap-3.5 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 p-5 dark:border-gray-700 dark:bg-white/[0.02]">
                      <PanelTopDashedIcon
                        aria-hidden="true"
                        className="size-6 shrink-0 text-gray-400"
                      />
                      <div className="min-w-0 flex-1">
                        <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                          {d("noEntries")}
                        </strong>
                        <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                          {d("noEntriesDescription")}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => openEdit("entries")}
                        className="shrink-0 text-sm font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-300"
                      >
                        {d("addEntry")}
                      </button>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {entries.map(([key, entry]) => (
                        <article
                          key={key}
                          className="rounded-xl border border-gray-200 p-4.5 dark:border-gray-800"
                        >
                          <div className="flex items-start gap-2.5">
                            <PanelTopIcon
                              aria-hidden="true"
                              className="mt-0.5 size-4.5 shrink-0 text-gray-400"
                            />
                            <div className="min-w-0 flex-1">
                              <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                                {text(catalog, locale, "menus", key) || key}
                              </strong>
                              <code className="mt-0.5 block text-xs break-all text-gray-500 dark:text-gray-400">
                                {key}
                              </code>
                            </div>
                          </div>
                          <dl className="mt-4 border-t border-gray-200 pt-4 text-sm dark:border-gray-800">
                            <dt className="mb-1 text-xs text-gray-500 dark:text-gray-400">
                              {d("route")}
                            </dt>
                            <dd className="break-all">
                              <code className="text-gray-800 dark:text-gray-200">
                                {entry.path}
                              </code>
                            </dd>
                          </dl>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {detailTab === "operations" && selected.kind === "resource" && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                        <SliderHorizontalIcon aria-hidden="true" className="size-4.5" />
                      </span>
                      <div>
                        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-gray-900 dark:text-white/90">
                          <span>{d("operations")}</span>
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-gray-100 px-1.5 text-xs font-normal text-gray-500 dark:bg-white/10 dark:text-gray-300">
                            {selected.permission_scope === "*"
                              ? "*"
                              : Object.keys(selected.operations ?? {}).length}
                          </span>
                        </h3>
                        {selected.permission_scope !== "*" && (
                          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">
                            {d("operationsDescription")}
                          </p>
                        )}
                      </div>
                    </div>
                    <AButton
                      disabled={disabled}
                      onClick={() => openEdit("operations")}
                    >
                      <Settings2Icon aria-hidden="true" className="size-4" />
                      {d("configure")}
                    </AButton>
                  </div>

                  {selected.permission_scope === "*" ? (
                    <div
                      data-testid="resource-all-permissions"
                      className="space-y-2 rounded-xl border border-gray-200 p-4.5 dark:border-gray-800"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-7.5 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                          <ShieldCheckIcon aria-hidden="true" className="size-4" />
                        </span>
                        <strong className="text-sm font-semibold text-gray-900 dark:text-white/90">
                          {d("allScope")}
                        </strong>
                      </div>
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">
                        {d("allScopeDescription")}
                      </p>
                    </div>
                  ) : !Object.keys(selected.operations ?? {}).length ? (
                    <div className="flex items-center gap-3.5 rounded-xl border border-dashed border-gray-300 bg-gray-50/50 p-5 dark:border-gray-700 dark:bg-white/[0.02]">
                      <SliderHorizontalIcon
                        aria-hidden="true"
                        className="size-6 shrink-0 text-gray-400"
                      />
                      <div>
                        <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                          {d("noOperations")}
                        </strong>
                        <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
                          {d("operationsDescription")}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                      {Object.entries(selected.operations ?? {}).map(
                        ([operation, binding]) => {
                          const isOpen = openOps.includes(operation);
                          return (
                            <div key={operation} className="bg-white dark:bg-gray-900">
                              <div className="flex items-center gap-3 px-5 py-4">
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  onClick={() =>
                                    setOpenOps((prev) =>
                                      prev.includes(operation)
                                        ? prev.filter((o) => o !== operation)
                                        : [...prev, operation],
                                    )
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                                >
                                  <span className="grid size-7.5 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300">
                                    <OpIcon op={operation} />
                                  </span>
                                  <strong className="text-sm font-semibold text-gray-900 dark:text-white/90">
                                    {t(`operations.${operation}`, {
                                      defaultValue: operation,
                                    })}
                                  </strong>
                                  <code className="text-xs text-gray-500 dark:text-gray-400">
                                    {operation}
                                  </code>
                                  <span className="ms-auto text-xs text-gray-500 dark:text-gray-400">
                                    {binding.button_keys.length} {d("featureCountLabel")}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={disabled}
                                  aria-label={`${d("configure")} ${t(
                                    `operations.${operation}`,
                                    { defaultValue: operation },
                                  )}`}
                                  onClick={() => openEdit("operations", operation)}
                                  className="shrink-0 text-xs font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-300"
                                >
                                  {d("configure")}
                                </button>
                                <ChevronDownIcon
                                  aria-hidden="true"
                                  className={`size-4 shrink-0 text-gray-400 transition-transform ${
                                    isOpen ? "rotate-180" : ""
                                  }`}
                                />
                              </div>
                              {isOpen && (
                                <div className="space-y-3 border-t border-gray-200 px-5 pt-3 pb-5 dark:border-gray-800">
                                  {binding.button_keys.map((key) => (
                                    <article
                                      key={key}
                                      className="rounded-xl border border-gray-200 p-4.5 dark:border-gray-800"
                                    >
                                      <div className="mb-4 flex items-start gap-2.5">
                                        <BlocksIcon
                                          aria-hidden="true"
                                          className="mt-0.5 size-4.5 shrink-0 text-brand-600 dark:text-brand-300"
                                        />
                                        <div className="min-w-0 flex-1">
                                          <strong className="block text-sm font-medium text-gray-900 dark:text-white/90">
                                            {text(catalog, locale, "features", key) || key}
                                          </strong>
                                          <code className="mt-0.5 block text-xs break-all text-gray-500 dark:text-gray-400">
                                            {key}
                                          </code>
                                        </div>
                                      </div>
                                      <ResourceFeatureMappings
                                        feature={catalog.resource_catalog.buttons[key]}
                                      />
                                    </article>
                                  ))}
                                  {!binding.button_keys.length && (
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                      {d("noFeaturesHint")}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  )}
                </section>
              )}

              {detailTab === "references" && referenceCollection && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">
                      {d("references")}
                    </h3>
                    <AButton disabled={disabled} onClick={() => openEdit("basic")}>
                      <Link2Icon aria-hidden="true" className="size-4" />
                      {d("manageReferences")}
                    </AButton>
                  </div>
                  <p className="text-[13px] text-gray-500 dark:text-gray-400">
                    {d("referenceOwnershipHint")}
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(selected.references ?? []).map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={!resources[key]}
                        aria-label={`${d("goToOriginal")} ${breadcrumb(key)}`}
                        onClick={() => jumpToResource(key)}
                        className="flex items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white p-4 text-start transition hover:border-brand-500 hover:bg-brand-50/40 hover:text-brand-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-brand-500 dark:hover:bg-brand-500/10 dark:hover:text-brand-300"
                      >
                        {resources[key]?.kind === "directory" ? (
                          <FolderIcon aria-hidden="true" className="size-4.5 shrink-0" />
                        ) : (
                          <BoxIcon aria-hidden="true" className="size-4.5 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1">
                          <strong className="block text-sm font-medium">
                            {label(key)}
                          </strong>
                          <small className="mt-1 block text-xs break-words text-gray-500 dark:text-gray-400">
                            {breadcrumb(key)}
                          </small>
                          <span className="mt-2 flex flex-wrap gap-1">
                            {referencedOperations(
                              catalog.resource_catalog,
                              ui.resource,
                              key,
                            ).map((op) => (
                              <span
                                key={op}
                                className="inline-flex items-center rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                              >
                                {t(`operations.${op}`, { defaultValue: op })}
                              </span>
                            ))}
                          </span>
                        </span>
                        <CornerUpRightIcon aria-hidden="true" className="size-4.5 shrink-0" />
                      </button>
                    ))}
                  </div>
                  {!selected.references?.length && (
                    <p className="text-[13px] text-gray-500 dark:text-gray-400">
                      {d("noReferences")}
                    </p>
                  )}
                </section>
              )}
            </div>
          </section>
        ) : (
          <div className="grid place-items-center p-10 text-center text-sm text-gray-500 dark:text-gray-400">
            {d("selectResource")}
          </div>
        )}
      </div>

      <Modal
        ariaLabel={d("moveTo")}
        className="mx-4 max-w-lg p-6"
        closeLabel={t("common.close")}
        isOpen={moveDialogOpen}
        onClose={() => setMoveDialogOpen(false)}
      >
        <h2 className="pe-10 text-lg font-semibold">{d("moveTo")}</h2>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {ui.resource ? breadcrumb(ui.resource) : ""}
        </p>
        <div className="mt-4 space-y-1.5">
          <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
            {d("parent")}
          </label>
          <SimpleSelect
            ariaLabel={d("parent")}
            disabled={disabled}
            value={moveParent}
            options={moveOptions}
            onChange={(val) => setMoveParent(String(val))}
          />
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {d("moveDestinationHint")}
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <AButton onClick={() => setMoveDialogOpen(false)}>{d("cancel")}</AButton>
          <AButton
            active
            disabled={
              disabled || !moveOptions.some((o) => o.value === moveParent)
            }
            onClick={() => {
              if (relocate(ui.resource, { parent: moveParent })) {
                setMoveDialogOpen(false);
              }
            }}
          >
            {d("confirmMove")}
          </AButton>
        </div>
      </Modal>

      <Modal
        ariaLabel={d("deleteConfirm")}
        className="mx-4 max-w-md p-6"
        closeLabel={t("common.close")}
        isOpen={!!removeTarget}
        onClose={() => setRemoveTarget("")}
      >
        <h2 className="pe-10 text-lg font-semibold">{d("deleteConfirm")}</h2>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {removeTarget ? label(removeTarget) : ""}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton onClick={() => setRemoveTarget("")}>{d("cancel")}</AButton>
          <AButton danger onClick={confirmRemove}>
            {d("delete")}
          </AButton>
        </div>
      </Modal>
    </div>
  );
}
