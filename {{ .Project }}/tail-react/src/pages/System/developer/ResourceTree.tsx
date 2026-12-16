import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BoxIcon,
  ChevronDownIcon,
  FolderIcon,
  FoldersIcon,
  Link2Icon,
} from "@/icons";
import { resourceBreadcrumb } from "../components/resource-catalog";
import { resourceChildren } from "../components/resource-order";
import { isResourceHidden, type Catalog } from "./catalog-model";
import type { ResourceDestination } from "./resource-movement";
import {
  referenceStep,
  resourceDropTarget,
  resourceRowId,
  type ResourceDrop,
  type ResourceTreeRow,
} from "./resource-drag";

interface Props {
  catalog: Catalog;
  scope: string;
  query: string;
  editable: boolean;
  selected: string;
  expanded: string[];
  jumpTarget?: string;
  label: (key: string) => string;
  onToggleExpand: (key: string) => void;
  onEnsureExpand: (key: string) => void;
  onSelect: (key: string) => void;
  onMove: (key: string, destination: ResourceDestination) => void;
  onReferenceMove: (
    owner: string,
    key: string,
    destination: ResourceDestination,
  ) => void;
}

export default function ResourceTree({
  catalog,
  scope,
  query,
  editable,
  selected,
  expanded,
  jumpTarget,
  label,
  onToggleExpand,
  onEnsureExpand,
  onSelect,
  onMove,
  onReferenceMove,
}: Props) {
  const { t } = useTranslation();
  const d = (key: string) => String(t(`developer.${key}`));
  const source = useRef<ResourceTreeRow | null>(null);
  const expandTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expandCandidate = useRef("");
  const [dragging, setDragging] = useState<string>();
  const [preview, setPreview] = useState<ResourceDrop | null>(null);
  const enabled = editable && !query.trim();

  useEffect(() => () => clearTimeout(expandTimer.current), []);

  const resources = catalog.resource_catalog.resources;
  const breadcrumb = (key: string) =>
    resourceBreadcrumb(catalog.resource_catalog, key, label);

  function nodeType(key: string) {
    if (resources[key]?.kind === "resource") return "resource";
    if (resources[key]?.parent) return "subdirectory";
    return "directory";
  }

  function finish() {
    source.current = null;
    setDragging(undefined);
    setPreview(null);
    clearTimeout(expandTimer.current);
    expandCandidate.current = "";
  }

  function destination(event: DragEvent<HTMLElement>, target: ResourceTreeRow) {
    if (!enabled || !source.current) return null;
    const bounds = event.currentTarget.getBoundingClientRect();
    return resourceDropTarget(
      catalog,
      scope,
      source.current,
      target,
      (event.clientY - bounds.top) / Math.max(bounds.height, 1),
    );
  }

  function over(event: DragEvent<HTMLElement>, target: ResourceTreeRow) {
    event.stopPropagation();
    const next = destination(event, target);
    setPreview(next);
    if (event.dataTransfer) event.dataTransfer.dropEffect = next ? "move" : "none";
    if (next) event.preventDefault();
    const candidate =
      next?.mode === "inside" && target.kind === "node" ? target.key : "";
    if (candidate !== expandCandidate.current) {
      clearTimeout(expandTimer.current);
      expandCandidate.current = candidate;
      if (candidate && !expanded.includes(candidate)) {
        expandTimer.current = setTimeout(() => {
          if (expandCandidate.current === candidate) onEnsureExpand(candidate);
        }, 550);
      }
    }
  }

  function drop(event: DragEvent<HTMLElement>, target: ResourceTreeRow) {
    event.stopPropagation();
    event.preventDefault();
    const next = destination(event, target);
    const row = source.current;
    finish();
    if (!next || !row) return;
    if (row.kind === "reference") {
      onReferenceMove(row.parent, row.key, next.destination);
    } else {
      onMove(row.key, next.destination);
    }
  }

  const trimmedQuery = query.trim().toLocaleLowerCase();

  function matchesSubtree(key: string, seen = new Set<string>()): boolean {
    if (!trimmedQuery) return true;
    if (seen.has(key)) return false;
    const nextSeen = new Set(seen).add(key);
    const searchText = `${key} ${label(key)}`.toLocaleLowerCase();
    if (searchText.includes(trimmedQuery)) return true;
    return resourceChildren(catalog.resource_catalog, key, scope).some((child) =>
      matchesSubtree(child.key, nextSeen),
    );
  }

  function renderBranch(parent = "", seen = new Set<string>()): ReactNode {
    const order = resourceChildren(catalog.resource_catalog, parent, scope);
    const visibleItems = order.filter((item) => {
      const node = resources[item.key];
      if (!node) return false;
      if (!trimmedQuery) return true;
      return matchesSubtree(item.key, seen);
    });
    if (!visibleItems.length) return null;

    return (
      <ul className={parent ? "ms-4 mt-0.5 space-y-0.5 border-s border-gray-200/80 ps-2 dark:border-gray-800" : "space-y-0.5"}>
        {visibleItems.map((item) => {
          const node = resources[item.key];
          if (!node) return null;
          const row: ResourceTreeRow = { ...item, parent };
          const id = resourceRowId(row);
          if (seen.has(id)) return null;
          const nextSeen = new Set(seen).add(id);
          const reference = item.kind === "reference";
          const children = !reference && node.kind === "directory"
            ? resourceChildren(catalog.resource_catalog, item.key, scope)
            : [];
          const hasChildren = children.length > 0;
          const isExpanded = !!trimmedQuery || expanded.includes(item.key);
          const isSelected = !reference && selected === item.key;
          const isHidden = !reference && isResourceHidden(resources, item.key);
          const activeDrop =
            preview && resourceRowId(preview.row) === id
              ? preview.mode
              : undefined;
          const type = nodeType(item.key);
          const refUp = reference ? referenceStep(catalog, parent, item.key, -1) : null;
          const refDown = reference ? referenceStep(catalog, parent, item.key, 1) : null;

          return (
            <li key={id} data-tree-kind={item.kind} data-tree-owner={parent}>
              <div
                data-tree-key={id}
                data-resource-key={reference ? undefined : item.key}
                data-reference-key={reference ? item.key : undefined}
                data-drop-mode={activeDrop}
                draggable={enabled}
                onDragStart={(event) => {
                  event.stopPropagation();
                  if (!enabled) {
                    event.preventDefault();
                    return;
                  }
                  source.current = row;
                  setDragging(id);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", id);
                }}
                onDragEnd={(event) => {
                  event.stopPropagation();
                  finish();
                }}
                onDragOver={(event) => over(event, row)}
                onDrop={(event) => drop(event, row)}
                onDragLeave={(event) => {
                  const related = event.relatedTarget;
                  if (
                    !(related instanceof Node) ||
                    !event.currentTarget.contains(related)
                  ) {
                    setPreview(null);
                  }
                }}
                className={`group relative flex min-h-8 items-center gap-1 rounded-md px-1.5 py-1 text-sm transition ${
                  reference
                    ? "my-0.5 border border-dashed border-gray-300 bg-gray-50/50 hover:border-brand-400 hover:text-brand-600 dark:border-gray-700 dark:bg-white/[0.03] dark:hover:border-brand-500 dark:hover:text-brand-300"
                    : isSelected
                      ? "bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
                      : "text-gray-700 hover:bg-gray-100/80 dark:text-gray-200 dark:hover:bg-white/5"
                } ${dragging === id ? "opacity-40" : ""} ${
                  isHidden
                    ? "catalog-tree-hidden border border-dashed border-gray-300 opacity-85 dark:border-gray-700"
                    : ""
                } ${
                  activeDrop === "inside"
                    ? "bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/20"
                    : ""
                } ${
                  jumpTarget === item.key && !reference
                    ? "ring-2 ring-brand-500/60 bg-brand-50 dark:bg-brand-500/20"
                    : ""
                }`}
              >
                {activeDrop && activeDrop !== "inside" && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 h-0.5 bg-brand-500 ${
                      activeDrop === "before" ? "top-0" : "bottom-0"
                    }`}
                  />
                )}
                {hasChildren ? (
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={label(item.key)}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleExpand(item.key);
                    }}
                    className="grid size-5 shrink-0 place-items-center rounded text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
                  >
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={`size-3.5 transition-transform ${
                        isExpanded ? "" : "-rotate-90"
                      }`}
                    />
                  </button>
                ) : (
                  <span className="inline-block size-5 shrink-0" aria-hidden="true" />
                )}
                <button
                  type="button"
                  data-testid="resource-node-select"
                  aria-pressed={isSelected}
                  title={
                    reference
                      ? `${d("goToOriginal")}: ${breadcrumb(item.key)}`
                      : label(item.key)
                  }
                  onClick={() => onSelect(item.key)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
                >
                  {type === "resource" ? (
                    <BoxIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                  ) : type === "subdirectory" ? (
                    <FoldersIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                  ) : (
                    <FolderIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                  )}
                  <span className="min-w-0 truncate">{label(item.key)}</span>
                  {reference && (
                    <Link2Icon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-gray-400"
                    />
                  )}
                </button>
                {reference && editable && (
                  <span className="inline-flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={d("referenceUp")}
                      disabled={!enabled || !refUp}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (refUp) onReferenceMove(parent, item.key, refUp);
                      }}
                      className="grid size-5 place-items-center rounded text-gray-500 hover:bg-gray-200/70 disabled:opacity-30 dark:hover:bg-white/10"
                    >
                      <ArrowUpIcon aria-hidden="true" className="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={d("referenceDown")}
                      disabled={!enabled || !refDown}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (refDown) onReferenceMove(parent, item.key, refDown);
                      }}
                      className="grid size-5 place-items-center rounded text-gray-500 hover:bg-gray-200/70 disabled:opacity-30 dark:hover:bg-white/10"
                    >
                      <ArrowDownIcon aria-hidden="true" className="size-3" />
                    </button>
                  </span>
                )}
                <small className="ms-1 shrink-0 text-[11px] font-normal text-gray-600 dark:text-gray-400">
                  {reference ? d("reference") : d(type)}
                </small>
              </div>
              {hasChildren && isExpanded && renderBranch(item.key, nextSeen)}
            </li>
          );
        })}
      </ul>
    );
  }

  const content = renderBranch();

  return (
    <div data-testid="resource-catalog-tree" className="mt-3">
      <p className="sr-only" role="status" aria-live="polite">
        {preview
          ? `${
              preview.mode === "inside"
                ? d("dropIntoDirectory")
                : d(preview.mode === "before" ? "up" : "down")
            } ${label(preview.row.key)}`
          : ""}
      </p>
      {content ?? (
        <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
          {d("empty")}
        </p>
      )}
    </div>
  );
}
