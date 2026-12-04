import {
  listRecords,
  type ResourceKind,
  type SystemRecord,
} from "@/api/system";
import { useAuth } from "@/context/AuthContext";
import { CloseLineIcon } from "@/icons";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const storageKey = "tail-react:filter-history";

function readHistory(key: string) {
  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey) || "{}",
    ) as Record<string, unknown>;
    return Array.isArray(stored[key])
      ? stored[key]
          .filter((value): value is string => typeof value === "string")
          .slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

function writeHistory(key: string, values: string[]) {
  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey) || "{}",
    ) as Record<string, unknown>;
    localStorage.setItem(
      storageKey,
      JSON.stringify({ ...stored, [key]: values.slice(0, 10) }),
    );
  } catch {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ [key]: values.slice(0, 10) }),
    );
  }
}

export default function SearchFilterInput({
  fieldKey,
  label,
  placeholder = label,
  onChange,
  onCommit,
  resource,
  value,
  loadSuggestions,
  multiple = false,
  splitLines = false,
  onFocus,
}: {
  fieldKey: string;
  label: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
  onFocus?: () => void;
  value: string;
  multiple?: boolean;
  splitLines?: boolean;
} & (
  | { resource: ResourceKind; loadSuggestions?: undefined }
  | {
      resource: "mail-template";
      loadSuggestions: (
        query: string,
        signal: AbortSignal,
      ) => Promise<string[]>;
    }
)) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const historyKey = `${user?.id}:${resource}:${fieldKey}`;
  const [history, setHistory] = useState(() => readHistory(historyKey));
  const [backend, setBackend] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const requestId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const query = multiple ? draft : value;
  const selected = multiple && value ? value.split(",") : [];
  const normalize = (item: string) =>
    fieldKey === "code" && (resource === "user" || resource === "action")
      ? item.trim().toUpperCase()
      : item.trim();

  useEffect(() => {
    setHistory(readHistory(historyKey));
    setBackend([]);
  }, [historyKey]);

  useEffect(() => {
    const search = query.trim();
    const currentRequest = ++requestId.current;
    if (!search) {
      setBackend([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        if (loadSuggestions) {
          const results = await loadSuggestions(search, controller.signal);
          if (
            !controller.signal.aborted &&
            requestId.current === currentRequest
          ) {
            setBackend([...new Set(results)].filter((item) => item !== query));
          }
          return;
        }
        const suggestionResource: ResourceKind =
          fieldKey === "action_code" ? "action" : resource;
        const suggestionField = fieldKey === "action_code" ? "code" : fieldKey;
        const result = await listRecords(suggestionResource, {
          [suggestionField]: search,
          p: 1,
          s: 10,
          f: suggestionField,
        });
        if (controller.signal.aborted || requestId.current !== currentRequest)
          return;
        const values = result.items.flatMap((record: SystemRecord) => {
          const candidate = (record as unknown as Record<string, unknown>)[
            suggestionField
          ];
          return typeof candidate === "string" || typeof candidate === "number"
            ? [String(candidate)]
            : [];
        });
        setBackend([...new Set(values)]);
      } catch {
        if (!controller.signal.aborted && requestId.current === currentRequest)
          setBackend([]);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [fieldKey, resource, loadSuggestions, query]);

  const visibleHistory = useMemo(
    () =>
      history.filter((item) =>
        item.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [history, query],
  );
  const save = (values: string[]) => {
    const normalized = values.map(normalize).filter(Boolean);
    if (!normalized.length) return;
    const next = [...new Set([...normalized, ...history])].slice(0, 10);
    setHistory(next);
    writeHistory(historyKey, next);
  };
  const changeSelection = (values: string[]) => {
    const next = values.join(",");
    onChange(next);
    onCommit(next);
  };
  const addValues = (value: string) => {
    const added = value.split(",").map(normalize).filter(Boolean);
    if (!added.length) return;
    changeSelection([...new Set([...selected, ...added])]);
    save(added);
    setDraft("");
  };
  const select = (nextValue: string) => {
    if (multiple) {
      addValues(nextValue);
      return;
    }
    onChange(nextValue);
    save([nextValue]);
    setOpen(false);
    onCommit(nextValue);
  };
  const removeHistory = (item: string) => {
    const next = history.filter((value) => value !== item);
    setHistory(next);
    writeHistory(historyKey, next);
  };
  const listId = useId();
  const [active, setActive] = useState(-1);
  const backendSuggestions = backend.filter((item) => !selected.includes(item));
  const historySuggestions = visibleHistory.filter(
    (item) => !selected.includes(item),
  );
  const suggestions = [...backendSuggestions, ...historySuggestions];
  useEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(`${listId}-${active}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [listId, open, active]);
  const hasSuggestions = suggestions.length > 0;
  const nativeSearch = resource === "mail-template";

  return (
    <div className="group relative" data-testid={`system-filter-${fieldKey}`}>
      <div
        className={
          multiple
            ? "flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-gray-300 px-1 py-0.5 pe-6 focus-within:border-brand-300 focus-within:ring-2 focus-within:ring-brand-500/10 dark:border-gray-700"
            : undefined
        }
      >
        {selected.map((item) => (
          <span
            className="inline-flex max-w-full items-center gap-1 rounded border border-gray-200 bg-gray-100 px-1.5 text-xs dark:border-gray-700 dark:bg-gray-800"
            key={item}
          >
            <span
              className={
                splitLines ? "wrap-anywhere whitespace-pre-line" : "truncate"
              }
            >
              {item}
            </span>
            <button
              aria-label={t("select.remove", { value: item })}
              className="shrink-0 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                changeSelection(selected.filter((value) => value !== item));
                inputRef.current?.focus();
              }}
              type="button"
            >
              <CloseLineIcon aria-hidden="true" className="size-3" />
            </button>
          </span>
        ))}
        <input
          type={nativeSearch ? "search" : "text"}
          role={nativeSearch ? undefined : "combobox"}
          aria-autocomplete="list"
          aria-expanded={nativeSearch ? undefined : open && hasSuggestions}
          aria-controls={open && hasSuggestions ? listId : undefined}
          aria-activedescendant={
            open && active >= 0 && suggestions[active]
              ? listId + "-" + active
              : undefined
          }
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              setActive(-1);
            }
            if (
              suggestions.length &&
              (event.key === "ArrowDown" || event.key === "ArrowUp")
            ) {
              event.preventDefault();
              setOpen(true);
              setActive((old) =>
                event.key === "ArrowDown"
                  ? (old + 1) % suggestions.length
                  : old <= 0
                    ? suggestions.length - 1
                    : old - 1,
              );
            }
            if (
              event.key === "Enter" &&
              open &&
              active >= 0 &&
              suggestions[active]
            ) {
              event.preventDefault();
              select(suggestions[active]);
              setActive(-1);
            } else if (
              multiple &&
              (event.key === "," || (event.key === "Enter" && draft.trim()))
            ) {
              event.preventDefault();
              addValues(draft);
            } else if (
              multiple &&
              event.key === "Backspace" &&
              !draft &&
              selected.length
            ) {
              changeSelection(selected.slice(0, -1));
            }
          }}
          aria-label={label}
          autoComplete="off"
          className={
            multiple
              ? "min-h-7 min-w-12 flex-1 bg-transparent px-1 text-sm outline-hidden"
              : "h-8 w-full rounded-md border border-gray-300 bg-transparent ps-2.5 pe-7 text-sm focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 [&::-webkit-search-cancel-button]:appearance-none"
          }
          name={fieldKey}
          onBlur={() => {
            if (multiple) addValues(draft);
            else {
              save([value]);
              onCommit(value);
            }
            setOpen(false);
            setActive(-1);
          }}
          onChange={(event) => {
            setActive(-1);
            if (multiple) setDraft(event.target.value);
            else onChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            onFocus?.();
            setOpen(true);
          }}
          placeholder={selected.length ? undefined : placeholder}
          ref={inputRef}
          value={query}
        />
      </div>
      {(value || query) && (
        <button
          aria-label={t("select.clear")}
          className="absolute end-2 top-1/2 -translate-y-1/2 text-gray-400 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            inputRef.current?.focus();
            setDraft("");
            changeSelection([]);
          }}
          type="button"
        >
          <CloseLineIcon aria-hidden="true" className="size-4" />
        </button>
      )}
      {open && hasSuggestions && (
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-50 mt-1 max-h-72 w-full min-w-56 overflow-auto rounded-xl border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900"
        >
          {backendSuggestions.length > 0 && (
            <SuggestionGroup
              id={listId}
              offset={0}
              active={active}
              label={t("search.backend")}
              items={backendSuggestions}
              onSelect={select}
              query={query}
            />
          )}
          {historySuggestions.length > 0 && (
            <SuggestionGroup
              history
              id={listId}
              offset={backendSuggestions.length}
              active={active}
              label={t("search.history")}
              items={historySuggestions}
              onRemove={removeHistory}
              onSelect={select}
              query={query}
              removeLabel={(item) => t("search.removeHistory", { value: item })}
            />
          )}
        </div>
      )}
    </div>
  );
}

function SuggestionGroup({
  id,
  offset,
  active,
  history = false,
  items,
  label,
  onRemove,
  onSelect,
  query,
  removeLabel,
}: {
  id: string;
  offset: number;
  active: number;
  history?: boolean;
  items: string[];
  label: string;
  onRemove?: (item: string) => void;
  onSelect: (item: string) => void;
  query: string;
  removeLabel?: (item: string) => string;
}) {
  return (
    <div className="mb-1 last:mb-0">
      <p className="px-2 py-1 text-xs font-medium text-gray-400 uppercase">
        {label}
      </p>
      {items.map((item, index) => (
        <div
          className="flex items-center rounded-lg hover:bg-gray-100 dark:hover:bg-white/5"
          key={item}
        >
          <button
            id={id + "-" + (offset + index)}
            role="option"
            aria-selected={active === offset + index}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate rounded-lg px-2 py-2 text-start text-sm text-gray-700 aria-selected:bg-brand-50 dark:text-gray-300 dark:aria-selected:bg-brand-500/15"
            onMouseDown={(event) => {
              event.preventDefault();
              onSelect(item);
            }}
            type="button"
          >
            <Highlighted value={item} query={query} />
          </button>
          {history && (
            <button
              aria-label={removeLabel?.(item)}
              className="me-1 rounded p-1 text-gray-400 hover:text-error-500"
              onMouseDown={(event) => {
                event.preventDefault();
                onRemove?.(item);
              }}
              type="button"
            >
              <CloseLineIcon className="size-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function Highlighted({ query, value }: { query: string; value: string }) {
  const index = value.toLowerCase().indexOf(query.trim().toLowerCase());
  if (!query.trim() || index < 0) return value;
  return (
    <>
      {value.slice(0, index)}
      <mark className="bg-transparent font-semibold text-error-500">
        {value.slice(index, index + query.trim().length)}
      </mark>
      {value.slice(index + query.trim().length)}
    </>
  );
}
