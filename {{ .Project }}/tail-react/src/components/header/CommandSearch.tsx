import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/context/AuthContext";
import { type PermissionNavigation } from "@/api/auth";
import { ArrowDownIcon, ArrowUpIcon, CloseLineIcon, CornerEnterIcon, PageIcon, SearchIcon, SearchXIcon } from "@/icons";
import { navigationPresentation } from "@/layout/navigationPresentation";
import { searchMatchParts } from "./search-match";

function highlighted(text: string, query: string) {
  return searchMatchParts(text, query).map((part, index) => index % 2 === 0 ? part : (
    <mark key={index} className="bg-transparent font-semibold text-brand-600 dark:text-brand-400">{part}</mark>
  ));
}

const labels: Record<string, string> = {
  "/dashboard/overview": "dashboard.overview",
  "/dashboard/workspace": "dashboard.workspace",
  "/system/user": "system.users",
  "/system/user-group": "system.userGroups",
  "/system/role": "system.roles",
  "/system/action": "system.actions",
  "/system/dictionary": "system.dictionaries",
  "/system/developer": "developer.title",
  "/system/mail-template": "mail.title",
  "/system/msg": "nav.message",
  "/msg/inbox": "msg.inbox",
  "/audit/login": "pc.audit.login",
  "/audit/operation": "pc.audit.operation",
  "/profile": "profile.title",
};
export default function CommandSearch({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation(),
    auth = useAuth(),
    navigate = useNavigate();
  const key = "tail-react:navigation-history:" + auth.user?.id;
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState(0),
    [recent, setRecent] = useState<string[]>(() => {
      try {
        const stored = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(stored) ? stored.filter((v: unknown) => typeof v === "string") : [];
      } catch {
        return [];
      }
    });
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    const dialog = list.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;
    const wrapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = dialog.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])');
      const first = controls[0], last = controls[controls.length - 1];
      const target = event.shiftKey && document.activeElement === first ? last :
        !event.shiftKey && document.activeElement === last ? first : undefined;
      if (target) {
        event.preventDefault();
        target.focus();
      }
    };
    dialog.addEventListener("keydown", wrapFocus);
    return () => dialog.removeEventListener("keydown", wrapFocus);
  }, []);
  const names = new Map<string, string>();
  function collect(nodes: PermissionNavigation[]) {
    for (const node of nodes) {
      if (node.menu_path && auth.canMenu(node.menu_path))
        names.set(
          node.menu_path,
          String(
            t("resources." + node.resource_key, {
              defaultValue: t(labels[node.menu_path] || node.resource_key),
            }),
          ),
        );
      if (node.children) collect(node.children);
    }
  }
  collect(auth.user?.permission.navigation ?? []);
  for (const [path, label] of Object.entries(labels))
    if (!names.has(path) && auth.canMenu(path)) names.set(path, t(label));
  const needle = query.trim().toLocaleLowerCase();
  const paths = needle
    ? [...names.keys()].filter(
        (path) =>
          names.get(path)!.toLocaleLowerCase().includes(needle) ||
          path.toLocaleLowerCase().includes(needle),
      )
    : recent.filter((path) => names.has(path));
  function enter(path: string) {
    if (!auth.canMenu(path)) return;
    const next = [path, ...recent.filter((v) => v !== path)].slice(0, 15);
    localStorage.setItem(key, JSON.stringify(next));
    setRecent(next);
    onClose();
    navigate(path);
  }
  function move(offset: number) {
    const next = (selected + offset + paths.length) % paths.length;
    setSelected(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  function remove(path: string) {
    const next = recent.filter((value) => value !== path);
    localStorage.setItem(key, JSON.stringify(next));
    setRecent(next);
    setSelected((current) => Math.min(current, Math.max(0, paths.length - 2)));
  }
  return (
    <Modal
      isOpen
      onClose={onClose}
      ariaLabel={t("header.search")}
      showCloseButton={false}
      className="mx-3 max-w-150 rounded-lg"
    >
      <header className="flex items-center gap-2 border-b border-gray-200 px-5 py-2 dark:border-gray-800">
        <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
        <input
          autoFocus
          aria-label={t("header.search")}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={paths[selected] ? listId + "-" + selected : undefined}
          className="min-w-0 flex-1 rounded-md bg-transparent px-2.5 py-2 text-sm text-gray-800 placeholder:text-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 dark:text-gray-100"
          placeholder={t("header.searchPlaceholder")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (!paths.length || event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              move(event.key === "ArrowDown" ? 1 : -1);
            }
            if (event.key === "Enter" && paths[selected]) {
              event.preventDefault();
              enter(paths[selected]);
            }
          }}
        />
        <button type="button" aria-label={t("search.close")} onClick={onClose} className="grid size-7 shrink-0 place-items-center rounded-sm text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800">
          <CloseLineIcon aria-hidden="true" className="size-4" />
        </button>
      </header>
      {!paths.length && (
        <p role="status" className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
          {needle && <SearchXIcon aria-hidden="true" className="mx-auto mb-3 size-8" />}
          {t(needle ? "security.noSearchResults" : "security.noSearchHistory")}
        </p>
      )}
      {paths.length > 0 && (
        <h3 className="px-5 py-2 text-xs text-gray-600 dark:text-gray-300">
          {t(needle ? "search.results" : "search.history")}
        </h3>
      )}
      <div
        id={listId}
        ref={list}
        role="listbox"
        aria-label={t("header.search")}
        className="max-h-112.5 space-y-1 overflow-y-auto px-2"
      >
        {paths.map((path, i) => {
          const Icon = navigationPresentation(path)?.Icon ?? PageIcon;
          return (
          <div
            key={path}
            role="presentation"
            onMouseEnter={() => setSelected(i)}
            className={`flex min-w-0 items-center gap-2 rounded-md px-3 py-2 text-sm dark:text-gray-300 ${i === selected ? "bg-[var(--color-brand-tint-bg)] text-[var(--color-brand-text)]" : ""}`}
          >
            <button
              type="button"
              role="option"
              id={listId + "-" + i}
              tabIndex={-1}
              aria-label={names.get(path)}
              title={names.get(path)}
              aria-selected={i === selected}
              onClick={() => enter(path)}
              className="flex min-w-0 flex-1 items-center gap-2 text-start"
            >
              {needle && <Icon className="size-4 shrink-0" aria-hidden="true" />}
              <span className={needle ? "min-w-0 wrap-anywhere" : "truncate rounded-sm border border-gray-200 bg-gray-50 px-2 py-0.5 dark:border-gray-800 dark:bg-gray-900"}>
                {highlighted(names.get(path)!, needle)}
                {needle && !names.get(path)!.toLocaleLowerCase().includes(needle) && (
                  <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{highlighted(path, needle)}</span>
                )}
              </span>
            </button>
            {!needle && (
              <button type="button" aria-label={t("search.removeHistory").replace("{value}", names.get(path)!)} onClick={() => remove(path)} className="grid size-6 shrink-0 place-items-center rounded-sm text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800">
                <CloseLineIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
          );
        })}
      </div>
      <footer className="flex items-center gap-2 border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
        <span className="inline-flex items-center gap-1"><CornerEnterIcon aria-hidden="true" className="size-3" />{t("search.keyboardSelect")}</span>
        <span className="inline-flex items-center gap-1"><ArrowUpIcon aria-hidden="true" className="size-3" /><ArrowDownIcon aria-hidden="true" className="size-3" />{t("search.keyboardNavigate")}</span>
        <span className="inline-flex items-center gap-1"><kbd className="rounded border border-gray-200 px-1 dark:border-gray-800">Esc</kbd>{t("search.close")}</span>
      </footer>
    </Modal>
  );
}
