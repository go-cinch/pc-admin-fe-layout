import { canCloseTab } from "./navigationGuard";
import { useAuth } from "@/context/AuthContext";
import { ArrowRightIcon, ChevronLeftIcon, CloseLineIcon, FullscreenIcon, LayoutGridIcon, ListIcon, MinimizeIcon, PageIcon, PinIcon, PinOffIcon, RotateCwIcon } from "@/icons";
import { Dropdown } from "@/components/ui/dropdown/Dropdown";
import { navigationPresentation, navigationTrail } from "./navigationPresentation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";

interface PageTab {
  path: string;
  pinned: boolean;
  location?: string;
}

const overview: PageTab = { path: "/dashboard/overview", pinned: true };

function readTabs(key: string, home: PageTab): PageTab[] {
  try {
    const tabs = JSON.parse(sessionStorage.getItem(key) || "[]") as PageTab[];
    return [
      home,
      ...tabs.filter(
        (tab) =>
          tab &&
          typeof tab.path === "string" &&
          tab.path !== home.path &&
          tab.path in labelKeys,
      ),
    ];
  } catch {
    return [home];
  }
}

const labelKeys: Record<string, string> = {
  "/dashboard/overview": "dashboard.overview",
  "/dashboard/workspace": "dashboard.workspace",
  "/profile": "profile.title",
  "/system/mail-template": "mail.title",
  "/msg/inbox": "msg.inbox",
  "/system/msg": "nav.message",
  "/audit/login": "pc.audit.login",
  "/audit/operation": "pc.audit.operation",
  "/system/user": "system.users",
  "/system/role": "system.roles",
  "/system/user-group": "system.userGroups",
  "/system/action": "system.actions",
  "/system/dictionary": "system.dictionaries",
  "/system/developer": "developer.title",
};

export default function PageTabs({ maximized, onMaximize, onRefresh }: {
  maximized: boolean;
  onMaximize: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const auth = useAuth();
  const navigate = useNavigate();
  const key = "tail-react:tabs:" + auth.user?.id;
  const home = auth.canMenu(overview.path)
    ? overview
    : { path: "/profile", pinned: true };
  const preferences = auth.user?.ui_preferences?.tail_pc?.tabbar;
  const persist = preferences?.persist ?? true;
  const [moreOpen, setMoreOpen] = useState(false);
  const [context, setContext] = useState<{ path: string; x: number; y: number; opener: HTMLElement }>();
  const contextMenu = useRef<HTMLDivElement>(null);
  const [tabs, setTabs] = useState<PageTab[]>(() =>
    persist ? readTabs(key, home) : [home],
  );

  useEffect(() => {
    setTabs((current) => {
      const granted = current.filter((tab) => auth.canMenu(tab.path));
      if (!labelKeys[location.pathname] || !auth.canMenu(location.pathname)) return granted;
      const fullPath = location.pathname + location.search + location.hash;
      const existing = granted.find((tab) => tab.path === location.pathname);
      return existing
        ? granted.map((tab) => tab === existing ? { ...tab, location: fullPath } : tab)
        : [...granted, { path: location.pathname, pinned: false, location: fullPath }];
    });
  }, [location.pathname, location.search, location.hash, auth.user]);
  useEffect(() => {
    if (persist) sessionStorage.setItem(key, JSON.stringify(tabs));
    else sessionStorage.removeItem(key);
  }, [tabs, key, persist]);
  useEffect(() => {
    if (!context) return;
    contextMenu.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!contextMenu.current?.contains(event.target as Node)) setContext(undefined);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [context]);

  function openContext(tab: PageTab, x: number, y: number, opener: HTMLElement) {
    setMoreOpen(false);
    setContext({
      path: tab.path,
      x: Math.max(0, Math.min(x, window.innerWidth - 216)),
      y: Math.max(0, Math.min(y, window.innerHeight - 360)),
      opener,
    });
  }

  const active = tabs.find((tab) => tab.path === location.pathname);
  const close = async (paths: string[]) => {
    const closed: string[] = [];
    for (const path of paths) {
      if (await canCloseTab(path)) closed.push(path);
    }
    const visible = tabs.filter((tab) => !closed.includes(tab.path) || tab.pinned);
    setTabs(visible);
    if (closed.includes(location.pathname)) {
      const activeIndex = tabs.findIndex((tab) => tab.path === location.pathname);
      const previous = tabs.slice(0, activeIndex).findLast((tab) => visible.includes(tab));
      const next = previous ?? visible[0] ?? home;
      navigate(next.location ?? next.path);
    }
  };
  const togglePin = (path: string) => {
    setTabs((current) =>
      current.map((item) => item.path === path ? { ...item, pinned: !item.pinned } : item),
    );
  };
  async function refresh() {
    if (await canCloseTab(location.pathname)) onRefresh();
  }
  const actionButtons = (tab: PageTab | undefined, dismiss: () => void) => {
    const index = tab ? tabs.indexOf(tab) : -1;
    const unpinned = tabs.filter((item) => !item.pinned);
    const closeTabs = (items: PageTab[]) => () => void close(items.map((item) => item.path));
    const left = tabs.slice(0, Math.max(0, index)).filter((item) => !item.pinned);
    const right = tabs.slice(index + 1).filter((item) => !item.pinned);
    const others = unpinned.filter((item) => item !== tab);
    const actions = [
      { label: "tabs.close", Icon: CloseLineIcon, disabled: !tab || tab.pinned, run: () => tab && void close([tab.path]) },
      { label: tab?.pinned ? "tabs.unpin" : "tabs.pin", Icon: tab?.pinned ? PinOffIcon : PinIcon, disabled: !tab || tab.path === home.path, run: () => tab && togglePin(tab.path) },
      { label: maximized ? "tabs.restore" : "tabs.maximize", Icon: maximized ? MinimizeIcon : FullscreenIcon, run: () => {
        if (!maximized && tab && tab !== active) navigate(tab.location ?? tab.path);
        onMaximize();
      } },
      { label: "security.refreshTab", Icon: RotateCwIcon, disabled: tab !== active, run: () => void refresh() },
      { label: "tabs.openInNewWindow", Icon: ArrowRightIcon, disabled: !tab, separator: true, run: () => tab && window.open(tab.location ?? tab.path, "_blank", "noopener") },
      { label: "tabs.closeLeft", Icon: ChevronLeftIcon, disabled: !left.length, run: closeTabs(left) },
      { label: "tabs.closeRight", Icon: ChevronLeftIcon, disabled: !right.length, run: closeTabs(right) },
      { label: "tabs.closeOthers", Icon: ListIcon, disabled: !others.length, run: closeTabs(others) },
      { label: "tabs.closeAll", Icon: CloseLineIcon, disabled: !unpinned.length, run: closeTabs(unpinned) },
    ];
    return actions.map(({ label, Icon, disabled, separator, run }) => (
      <div key={label} className={separator ? "mb-1 border-b border-gray-200 pb-1 dark:border-gray-800" : undefined}>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800"
          disabled={disabled}
          onClick={() => { dismiss(); run(); }}
        >
          <Icon aria-hidden="true" className={`size-4 shrink-0 ${label === "tabs.closeRight" ? "rotate-180" : ""}`} />
          {t(label)}
        </button>
      </div>
    ));
  };
  const toolClass = "grid h-full w-8.5 shrink-0 place-items-center border-s border-gray-200 text-gray-500 hover:bg-gray-100 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-gray-800";
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const sync = () => {
      const max = node.scrollWidth - node.clientWidth;
      setOverflow({
        left: node.scrollLeft > 2,
        right: max > 2 && node.scrollLeft < max - 2,
      });
    };
    const scrollActiveIntoView = () => {
      const activeEl = node.querySelector<HTMLElement>(
        `[data-tab-item="${CSS.escape(location.pathname)}"]`,
      );
      if (!activeEl) return;
      const targetLeft = activeEl.offsetLeft;
      const targetRight = targetLeft + activeEl.offsetWidth;
      if (targetLeft < node.scrollLeft) {
        node.scrollLeft = Math.max(0, targetLeft - 8);
      } else if (targetRight > node.scrollLeft + node.clientWidth) {
        node.scrollLeft = targetRight - node.clientWidth + 12;
      }
    };
    scrollActiveIntoView();
    sync();
    const raf = requestAnimationFrame(() => {
      scrollActiveIntoView();
      sync();
    });
    const ro = new ResizeObserver(() => {
      scrollActiveIntoView();
      sync();
    });
    ro.observe(node);
    node.addEventListener("scroll", sync, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      node.removeEventListener("scroll", sync);
    };
  }, [location.pathname, tabs.length]);

  const scrollTabs = (dir: -1 | 1) => {
    const node = scrollerRef.current;
    if (!node) return;
    node.scrollBy({ left: dir * Math.max(180, node.clientWidth * 0.5), behavior: "smooth" });
  };

  return (
    <section
      data-testid="page-tabs"
      data-layout-region="tabbar"
      className="flex h-9.5 items-stretch border-y border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
    >
      {overflow.left && (
        <button
          type="button"
          aria-label={t("tabs.scrollLeft", { defaultValue: "向左滚动页签" })}
          onClick={() => scrollTabs(-1)}
          className="grid h-full w-7 shrink-0 place-items-center border-e border-gray-200 text-gray-500 hover:bg-gray-100 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
        </button>
      )}
      <div
        ref={scrollerRef}
        className="no-scrollbar flex min-w-0 flex-1 items-end overflow-x-auto px-2 pt-1.5"
        aria-label={t("tabs.openPages")}
      >
        {tabs.map((tab) => {
          const Icon = navigationPresentation(tab.path)?.Icon ?? PageIcon;
          const entry = navigationTrail(auth.user?.permission.navigation ?? [], tab.path).at(-1);
          const label = entry
            ? t(`resources.${entry.resource_key}`, { defaultValue: t(labelKeys[tab.path]) })
            : t(labelKeys[tab.path]);
          return (
          <div
            className={`group relative flex h-full shrink-0 items-center rounded-t-md pe-3 text-sm ${location.pathname === tab.path ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-gray-600 after:absolute after:inset-e-0 after:h-4 after:border-e after:border-gray-200 last:after:hidden dark:text-gray-400 dark:after:border-gray-800"}`}
            data-tab-item={tab.path}
            key={tab.path}
            onContextMenu={(event) => {
              event.preventDefault();
              const opener = event.currentTarget.querySelector("button");
              if (opener) openContext(tab, event.clientX, event.clientY, opener);
            }}
          >
            <button
              aria-current={location.pathname === tab.path ? "page" : undefined}
              className="flex h-full items-center gap-1.5 px-3 focus-visible:rounded-sm focus-visible:outline-brand-500"
              onClick={() => navigate(tab.location ?? tab.path)}
              onKeyDown={(event) => {
                if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
                event.preventDefault();
                const box = event.currentTarget.getBoundingClientRect();
                openContext(tab, box.x, box.bottom, event.currentTarget);
              }}
              type="button"
            >
              {preferences?.show_icon !== false && (
                <Icon aria-hidden="true" className="size-4" />
              )}
              {label}
            </button>
            {tab.path !== home.path && (
              <button
                aria-label={tab.pinned ? t("tabs.unpin") : t("tabs.pin")}
                className="flex h-4 w-0 shrink-0 items-center justify-center overflow-hidden rounded-sm opacity-0 transition-all group-focus-within:w-4 group-focus-within:opacity-100 group-hover:w-4 group-hover:opacity-100 focus:w-4 focus:opacity-100 focus-visible:outline-brand-500"
                onClick={() => togglePin(tab.path)}
                title={tab.pinned ? t("tabs.unpin") : t("tabs.pin")}
                type="button"
              >
                {tab.pinned ? (
                  <PinOffIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  <PinIcon aria-hidden="true" className="size-3.5" />
                )}
              </button>
            )}
            {!tab.pinned && (
              <button
                aria-label={t("tabs.close")}
                className="grid size-4 shrink-0 place-items-center rounded-sm focus-visible:outline-brand-500"
                onClick={() => void close([tab.path])}
                title={t("tabs.close")}
                type="button"
              >
                <CloseLineIcon aria-hidden="true" className="size-3" />
              </button>
            )}
          </div>
          );
        })}
      </div>
      {overflow.right && (
        <button
          type="button"
          aria-label={t("tabs.scrollRight", { defaultValue: "向右滚动页签" })}
          onClick={() => scrollTabs(1)}
          className={toolClass}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-3.5 rotate-180" />
        </button>
      )}
      {preferences?.show_more !== false && (
        <div className="relative" onKeyDown={(event) => {
          if (event.key === "Escape") {
            setMoreOpen(false);
            event.currentTarget.querySelector("button")?.focus();
          }
        }}>
          <button type="button" aria-label={t("tabs.more")} aria-expanded={moreOpen} title={t("tabs.more")} className={`dropdown-toggle ${toolClass}`} onClick={() => { setContext(undefined); setMoreOpen((value) => !value); }}>
            <LayoutGridIcon aria-hidden="true" className="size-4" />
          </button>
          <Dropdown isOpen={moreOpen} onClose={() => setMoreOpen(false)} className="z-999 min-w-48 rounded-md p-1">
            {actionButtons(active, () => setMoreOpen(false))}
          </Dropdown>
        </div>
      )}
      {preferences?.show_refresh !== false && (
        <button type="button" aria-label={t("security.refreshTab")} title={t("security.refreshTab")} className={toolClass} onClick={() => void refresh()}>
          <RotateCwIcon aria-hidden="true" className="size-4" />
        </button>
      )}
      {context && createPortal(
        <div ref={contextMenu} className="fixed z-9999" style={{ left: context.x, top: context.y }} onKeyDown={(event) => {
          if (event.key === "Escape") {
            setContext(undefined);
            context.opener.focus();
          }
        }}>
          <Dropdown isOpen onClose={() => setContext(undefined)} className="!start-0 !end-auto !mt-0 min-w-52 rounded-md p-1">
            {actionButtons(tabs.find((tab) => tab.path === context.path), () => setContext(undefined))}
          </Dropdown>
        </div>,
        document.body,
      )}
      {(maximized || preferences?.show_maximize !== false) && (
        <button type="button" aria-label={t(maximized ? "tabs.restore" : "tabs.maximize")} aria-pressed={maximized} title={t(maximized ? "tabs.restore" : "tabs.maximize")} className={toolClass} onClick={onMaximize}>
          {maximized ? <MinimizeIcon aria-hidden="true" className="size-4" /> : <FullscreenIcon aria-hidden="true" className="size-4" />}
        </button>
      )}
    </section>
  );
}
