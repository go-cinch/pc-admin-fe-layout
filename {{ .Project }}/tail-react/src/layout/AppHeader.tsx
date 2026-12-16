import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useSidebar } from "@/context/SidebarContext";
import {
  widgetOrder,
  widgetPosition,
  widgetLabels,
  type Widget,
} from "@/utils/headerWidgets";
import {
  FullscreenIcon,
  GearIcon,
  ChevronLeftIcon,
  LockKeyholeIcon,
  LogoutIcon,
  MinimizeIcon,
  MoonStarIcon,
  RotateCwIcon,
  SearchIcon,
  SidebarFoldIcon,
  SunIcon,
} from "@/icons";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import LanguageControl from "@/components/common/LanguageControl";
import TimezoneControl from "@/components/common/TimezoneControl";
import CommandSearch from "@/components/header/CommandSearch";
import NotificationDropdown from "@/components/header/NotificationDropdown";
import UserDropdown from "@/components/header/UserDropdown";
import { navigationPresentation, navigationTrail } from "./navigationPresentation";
import BrandLink from "./BrandLink";

export default function AppHeader({
  onLock,
  onPreferences,
  showSidebar,
  sidebarVisible,
  toggleSidebarVisibility,
  navigation,
  showBrand = false,
}: {
  onLock: () => void;
  onPreferences: () => void;
  showSidebar: boolean;
  sidebarVisible: boolean;
  toggleSidebarVisibility: () => void;
  navigation?: ReactNode;
  showBrand?: boolean;
}) {
  const auth = useAuth(),
    { theme, toggleTheme } = useTheme(),
    { t } = useTranslation(),
    navigate = useNavigate();
  const { isMobile, isMobileOpen, toggleMobileSidebar } =
    useSidebar();
  const sidebarExpanded = isMobile ? isMobileOpen : sidebarVisible;
  const { pathname } = useLocation();
  const [searchOpen, setSearchOpen] = useState(false),
    [logout, setLogout] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);
  const pref = auth.user?.ui_preferences?.tail_pc;
  const ordered = widgetOrder(pref);
  const shortcuts = pref?.shortcut_keys;
  const family = "/" + pathname.split("/")[1];
  const trail = navigationTrail(auth.user?.permission.navigation ?? [], pathname);
  const breadcrumbs = trail.length ? trail.map((node, index) => {
    const item = navigationPresentation(node.menu_path ?? (index === 0 ? family : undefined));
    return {
      key: node.resource_key,
      label: t(`resources.${node.resource_key}`, { defaultValue: item ? t(item.label) : node.resource_key }),
      Icon: item?.Icon,
    };
  }) : [...new Set([family, pathname])].flatMap((path) => {
    const item = navigationPresentation(path);
    return item ? [{ key: path, label: t(item.label), Icon: item.Icon }] : [];
  });
  const searchOpener = useRef<HTMLElement | null>(null);
  const openSearch = useCallback((origin = document.activeElement) => {
    searchOpener.current = origin instanceof HTMLElement ? origin : document.body;
    setSearchOpen(true);
  }, []);
  useEffect(() => {
    const updateFullscreen = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);
  useLayoutEffect(() => {
    if (searchOpen || !searchOpener.current) return;
    const origin = searchOpener.current;
    searchOpener.current = null;
    const target = origin.isConnected && origin !== document.body ? origin :
      document.querySelector<HTMLElement>('[data-testid="global-search-trigger"], [data-testid="user-avatar"]');
    target?.focus({ preventScroll: true });
  }, [searchOpen]);
  useEffect(() => {
    if (shortcuts?.enable === false) return;
    const shortcut = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && shortcuts?.global_search !== false && widgetPosition(pref, "globalSearch") !== "none") {
        e.preventDefault();
        if (searchOpen) setSearchOpen(false);
        else openSearch();
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !document.querySelector('[aria-modal="true"]')) {
        if (e.code === "KeyL" && shortcuts?.global_lock_screen !== false && widgetPosition(pref, "lockScreenBtn") !== "none") {
          e.preventDefault();
          onLock();
        }
        if (e.code === "KeyQ" && shortcuts?.global_logout !== false && widgetPosition(pref, "logoutBtn") !== "none") {
          e.preventDefault();
          setLogout(true);
        }
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [onLock, openSearch, pref, searchOpen, shortcuts]);
  function render(id: Widget, menu = false, close = () => {}) {
    const pos = widgetPosition(pref, id);
    if (
      menu
        ? pos !== "user-dropdown"
        : pos !== "header" && !(id === "preferences" && pos === "auto")
    )
      return null;
    if (id === "notification" && !auth.canMenu("/msg/inbox")) return null;
    const label = t(id === "fullscreen" && fullscreen ? "table.exitFullscreen" : widgetLabels[id]);
    const classes = menu
      ? "mx-1 flex w-[calc(100%-0.5rem)] items-center gap-3 rounded-sm px-3 py-2 text-start text-sm hover:bg-gray-100 dark:hover:bg-white/5"
      : "flex size-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800";
    if (id === "languageToggle")
      return (
        <LanguageControl
          key={id}
          className={classes}
          authenticated
          caption={menu}
        />
      );
    if (id === "timezone")
      return (
        <TimezoneControl
          key={id}
          className={classes}
          authenticated
          caption={menu}
          onTriggerClick={menu ? close : undefined}
        />
      );
    if (id === "notification")
      return <NotificationDropdown key={id} menu={menu} />;
    const button = (icon: ReactNode, action: (origin: HTMLButtonElement) => void, testId?: string, className = classes) => (
      <button
        key={id}
        type="button"
        aria-label={label}
        title={label}
        data-testid={testId}
        className={className}
        onClick={(event) => {
          close();
          action(event.currentTarget);
        }}
      >
        {icon}
        {menu && label}
        {menu && shortcuts?.enable !== false && (
          (id === "lockScreenBtn" && shortcuts?.global_lock_screen !== false) ||
          (id === "logoutBtn" && shortcuts?.global_logout !== false)
        ) && (
          <kbd aria-hidden="true" className="ms-auto text-xs text-gray-500 dark:text-gray-400">
            {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌥" : "Alt"} {id === "lockScreenBtn" ? "L" : "Q"}
          </kbd>
        )}
      </button>
    );
    switch (id) {
      case "globalSearch":
        return button(
          <>
            <SearchIcon className="size-4 shrink-0" aria-hidden="true" />
            {!menu && (
              <>
                <span className="hidden md:block">{label}</span>
                {shortcuts?.enable !== false && shortcuts?.global_search !== false && <kbd aria-hidden="true" className="hidden rounded-sm rounded-e-xl bg-white px-1.5 py-1 leading-none dark:bg-gray-900 md:block">
                  {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} K
                </kbd>}
              </>
            )}
          </>,
          openSearch,
          "global-search-trigger",
          menu ? classes : "me-1 flex h-8 shrink-0 items-center gap-3 rounded-md px-2 text-xs text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800 sm:me-3 md:bg-gray-100 md:dark:bg-gray-800",
        );
      case "preferences":
        return button(
          <GearIcon className="size-4" />,
          onPreferences,
          "preferences-open",
        );
      case "themeToggle":
        return button(
          theme === "dark" ? (
            <SunIcon className="size-4" />
          ) : (
            <MoonStarIcon className="size-4" />
          ),
          () => {
            if (!pref) {
              toggleTheme();
              return;
            }
            void auth
              .savePreferences({
                theme: { mode: theme === "dark" ? "light" : "dark" },
              })
              .catch((err) => setError(err.message));
          },
        );
      case "fullscreen":
        return button(fullscreen ? <MinimizeIcon className="size-4" /> : <FullscreenIcon className="size-4" />, () => {
          void (
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          ).catch((err) => setError(err.message));
        });
      case "refresh":
        return button(<RotateCwIcon className="size-4" />, () =>
          window.location.reload(),
        );
      case "lockScreenBtn":
        return button(<LockKeyholeIcon className="size-4" />, onLock);
      case "logoutBtn":
        return button(<LogoutIcon className="size-4" />, () => setLogout(true));
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className="text-error-600">
          {error}
        </p>
      )}
      <header
        data-layout-region="header"
        className="flex h-[var(--tail-header-height)] w-full border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="flex w-full min-w-0 items-center justify-between gap-3 ps-2 pe-1">
          <div className="flex min-w-0 items-center gap-1">
            {isMobile && <BrandLink iconOnly className="w-10 shrink-0" />}
            {!isMobile && showBrand && <BrandLink className="min-w-[var(--tail-sidebar-width)] shrink-0 ps-2 pe-3" />}
            {showSidebar && <button
              type="button"
              aria-label={t("header.toggleSidebar")}
              data-layout-action="toggle-sidebar"
              className="grid size-8 shrink-0 place-items-center rounded-md text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              onClick={() => {
                if (isMobile) {
                  toggleMobileSidebar();
                  return;
                }
                toggleSidebarVisibility();
              }}
              aria-expanded={sidebarExpanded}
            >
              <SidebarFoldIcon aria-hidden="true" className={`size-4 ${sidebarExpanded ? "rtl:-scale-x-100" : "-scale-x-100 rtl:scale-x-100"}`} />
            </button>}
            {!navigation && breadcrumbs.length > 0 && (
              <nav aria-label={t("header.breadcrumb")} className="hidden min-w-0 xl:block">
                <ol className="flex min-w-0 items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  {breadcrumbs.map(({ key, label, Icon }, index) => (
                    <li key={key} className="flex min-w-0 items-center gap-2" aria-current={index === breadcrumbs.length - 1 ? "page" : undefined}>
                      {index > 0 && <ChevronLeftIcon aria-hidden="true" className="size-3 shrink-0 rotate-180 rtl:rotate-0" />}
                      {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                      <span className="truncate">{label}</span>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </div>
          {navigation}
          <div className="flex min-w-0 items-center gap-1">
            {ordered.map((id) => {
              const node = render(id);
              return (
                node && (
                  <div className="contents" key={id} data-header-widget={id}>
                    {node}
                  </div>
                )
              );
            })}
            <UserDropdown
              accountActions={(close) => (["lockScreenBtn", "logoutBtn"] as const).map((id) => {
                const node = render(id, true, close);
                return node && (
                  <div key={id} className="border-t border-gray-200 py-1 dark:border-gray-800" data-account-widget={id}>
                    {node}
                  </div>
                );
              })}
              items={(close) =>
                ordered.filter((id) => id !== "lockScreenBtn" && id !== "logoutBtn").map((id) => {
                  const node = render(id, true, close);
                  return (
                    node && (
                      <div
                        className="contents"
                        key={id}
                        data-account-widget={id}
                      >
                        {node}
                      </div>
                    )
                  );
                })
              }
            />
          </div>
        </div>
      </header>
      {searchOpen && <CommandSearch key={auth.user?.id} onClose={() => setSearchOpen(false)} />}
      <Modal
        isOpen={logout}
        onClose={() => {
          if (!busy) setLogout(false);
        }}
        ariaLabel={t("auth.logout")}
        showCloseButton={false}
        className="mx-4 max-w-lg rounded-lg p-5"
      >
        <h2 className="text-lg font-semibold dark:text-white">
          {t("auth.logout")}
        </h2>
        <p className="px-3 py-5 text-sm text-gray-600 dark:text-gray-300">{t("header.logoutPrompt")}</p>
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setLogout(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await auth.logout();
              } finally {
                navigate("/auth/login", { replace: true });
              }
            }}
          >
            {t("security.confirmAction")}
          </Button>
        </div>
      </Modal>
    </>
  );
}
