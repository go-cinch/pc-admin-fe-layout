import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router";
import type { PermissionNavigation } from "@/api/auth";
import { SidebarProvider, useSidebar } from "@/context/SidebarContext";
import { useAuth } from "@/context/AuthContext";
import { Copyright } from "@/context/CopyrightContext";
import PreferencesPanel from "@/components/header/PreferencesPanel";
import { GearIcon } from "@/icons";
import { cn } from "@/utils";
import AppHeader from "./AppHeader";
import AppSidebar from "./AppSidebar";
import Backdrop from "./Backdrop";
import ScreenLock from "./ScreenLock";
import PageTabs from "./PageTabs";
import HeaderNavigation from "./HeaderNavigation";
import RailSidebar from "./RailSidebar";
import { layoutMode, type LayoutMode } from "./layoutModes";
import { menuRoots, navigationLeaf, navigationTrail } from "./navigationPresentation";

interface GroupSelection {
  key: string;
  path: string;
  layout: LayoutMode;
}

function LayoutContent() {
  const { isExpanded, isMobile, isMobileOpen } = useSidebar(),
    { user, savePreferences } = useAuth(),
    { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [pageRevision, setPageRevision] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [contentMaximized, setContentMaximized] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [layoutError, setLayoutError] = useState("");
  const [headerGroup, setHeaderGroup] = useState<GroupSelection>();
  const [railGroup, setRailGroup] = useState<GroupSelection>();
  const lastLeaves = useRef(new Map<string, string>());
  const ui = user?.ui_preferences?.tail_pc;
  const roots = menuRoots(user?.permission.navigation, user?.permission.menus ?? []);
  useEffect(() => {
    for (const node of navigationTrail(roots, pathname).slice(0, -1)) {
      lastLeaves.current.set(node.resource_key, pathname);
    }
  }, [roots, pathname]);
  if (!user) return null;

  const preferredLayout = layoutMode(ui?.app.layout);
  const layout = isMobile && preferredLayout !== "full-content" ? "sidebar-nav" : preferredLayout;
  const full = layout === "full-content";
  const headerSpans = ["header-nav", "header-sidebar-nav", "mixed-nav"].includes(layout);
  const hasHeaderNav = ["header-nav", "mixed-nav", "header-mixed-nav"].includes(layout);
  const rail = layout === "sidebar-mixed-nav" || layout === "header-mixed-nav";
  const header = !full && !contentMaximized && (ui?.header.enable ?? true);
  const hideSidebar = ui?.sidebar.hidden ?? sidebarHidden;
  const sidebarEnabled = !full && !contentMaximized && layout !== "header-nav" && ui?.sidebar.enable !== false;
  const split = header && sidebarEnabled && !hideSidebar &&
    (layout === "header-mixed-nav" || (layout === "mixed-nav" && ui?.navigation?.split !== false));
  const selectedGroup = (nodes: PermissionNavigation[], selection?: GroupSelection) =>
    (selection?.path === pathname && selection.layout === layout
      ? nodes.find((node) => node.resource_key === selection.key)
      : undefined) ?? navigationTrail(nodes, pathname)[0];
  const activeHeader = selectedGroup(roots, headerGroup);
  const sideNodes = split ? activeHeader?.children ?? [] : roots;
  const sidebar = sidebarEnabled && (!hideSidebar || isMobileOpen) && (!split || sideNodes.length > 0);
  const activeRail = selectedGroup(sideNodes, railGroup);
  const extraPinned = ui?.sidebar.expand_on_hover !== false;
  const extraCollapsed = ui?.sidebar.extra_collapse ?? false;
  const sidebarWidth = ui?.sidebar.width ?? 224;
  const collapseWidth = ui?.sidebar.collapse_width ?? 60;
  const railWidth = 80;
  const extraWidth = extraCollapsed ? collapseWidth : sidebarWidth;
  const sideWidth = !sidebar ? 0 : rail
    ? railWidth + (extraPinned && activeRail?.children?.length ? extraWidth : 0)
    : isExpanded ? sidebarWidth : collapseWidth;
  const offset = "xl:ms-[var(--tail-main-offset)] transition-[margin] duration-300 ease-in-out";
  const prefPosition = ui?.app.preferences_button_position ?? "auto";
  const floating =
    !contentMaximized && (prefPosition === "fixed" || (!header && prefPosition !== "none"));
  const copyright = ui?.copyright;

  function updateSidebar(patch: Record<string, boolean>) {
    setLayoutError("");
    void savePreferences({ sidebar: patch }).catch((error: Error) => setLayoutError(error.message));
  }

  function selectGroup(node: PermissionNavigation, inRail = false) {
    const selection = { key: node.resource_key, path: pathname, layout };
    if (inRail) setRailGroup(selection);
    else {
      setHeaderGroup(selection);
      setRailGroup(undefined);
    }
    activateGroup(node);
  }

  function activateGroup(node: PermissionNavigation) {
    if (!ui?.sidebar.auto_activate_child) return;
    const last = lastLeaves.current.get(node.resource_key);
    const path = last && navigationTrail([node], last).length ? last : navigationLeaf(node);
    if (path) navigate(path);
  }
  return (
    <ScreenLock key={user.id} account={user.id}>
      {(onLock) => (
        <div
          data-layout-region="layout"
          data-layout={layout}
          style={
            {
              "--tail-sidebar-width": sidebarWidth + "px",
              "--tail-sidebar-collapse-width": collapseWidth + "px",
              "--tail-rail-width": railWidth + "px",
              "--tail-main-offset": sideWidth + "px",
              "--tail-header-height": "50px",
            } as CSSProperties
          }
          className="min-h-screen"
        >
          {sidebar && (
            <>
              {rail ? (
                <RailSidebar
                  nodes={sideNodes}
                  active={activeRail}
                  pinned={extraPinned}
                  collapsed={extraCollapsed}
                  showPin={ui?.sidebar.fixed_button !== false}
                  showCollapse={ui?.sidebar.collapsed_button !== false}
                  onSelectGroup={(node) => selectGroup(node, true)}
                  onPin={() => updateSidebar({ expand_on_hover: !extraPinned })}
                  onCollapse={() => updateSidebar({ extra_collapse: !extraCollapsed })}
                />
              ) : (
                <AppSidebar nodes={sideNodes} underHeader={header && headerSpans} onExpandGroup={activateGroup} />
              )}
              <Backdrop />
            </>
          )}
          <div className="flex min-h-screen min-w-0 flex-col">
            {layoutError && <p role="alert" className="px-4 py-2 text-sm text-error-500">{layoutError}</p>}
            <div className={cn("pointer-events-none z-999", (headerSpans || ui?.header.mode !== "static") ? "sticky top-0" : "relative")}>
              {header && (
                <div className={cn("pointer-events-auto", !headerSpans && offset)}>
                  <AppHeader
                    showSidebar={sidebarEnabled && layout !== "sidebar-mixed-nav" && layout !== "mixed-nav"}
                    sidebarVisible={sidebar}
                    showBrand={headerSpans}
                    navigation={hasHeaderNav && (
                      <HeaderNavigation
                        key={layout}
                        roots={roots}
                        selected={activeHeader?.resource_key}
                        onSelectGroup={split ? selectGroup : undefined}
                        align={ui?.header.menu_align}
                      />
                    )}
                    toggleSidebarVisibility={() => {
                      if (ui) updateSidebar({ hidden: !hideSidebar });
                      else setSidebarHidden((current) => !current);
                    }}
                    onLock={onLock}
                    onPreferences={() => setSettingsOpen(true)}
                  />
                </div>
              )}
              {ui?.tabbar.enable !== false && !full && (
                <div className={cn("pointer-events-auto", offset)}>
                  <PageTabs
                    maximized={contentMaximized}
                    onMaximize={() => setContentMaximized((value) => !value)}
                    onRefresh={() => setPageRevision((n) => n + 1)}
                  />
                </div>
              )}
            </div>
            <div data-layout-region="main" className={cn("flex min-w-0 flex-1 flex-col", offset)}>
              <main className={cn("mx-auto w-full flex-1 p-4", ui?.app.content_compact === "compact" && "max-w-300")}>
                <Outlet key={pageRevision} />
              </main>
              {!full && !contentMaximized && ui?.footer.enable !== false && (
                <footer
                  data-layout-region="footer"
                  className={cn(
                    "flex min-h-8 items-center justify-center border-t border-gray-200 bg-white px-4 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400",
                    ui?.footer.fixed && "sticky bottom-0 z-10",
                  )}
                >
                  <Copyright
                    className="[&_a]:text-brand-500 [&_a:hover]:text-brand-600"
                    settings={
                      copyright
                        ? {
                            enabled: copyright.enable,
                            date:
                              copyright.date ||
                              String(new Date().getFullYear()),
                            company: copyright.company_name,
                            companyLink: copyright.company_site_link,
                            icp: copyright.icp,
                            icpLink: copyright.icp_link,
                          }
                        : undefined
                    }
                  />
                </footer>
              )}
            </div>
          </div>
          {floating && (
            <button
              type="button"
              data-testid="preferences-floating"
              aria-label={t("tailPreferences.title")}
              className="fixed end-4 bottom-5 z-999 grid size-11 place-items-center rounded-full bg-brand-500 text-white shadow-theme-lg"
              onClick={() => setSettingsOpen(true)}
            >
              <GearIcon className="size-5" />
            </button>
          )}
          <PreferencesPanel
            open={settingsOpen}
            close={() => setSettingsOpen(false)}
          />
        </div>
      )}
    </ScreenLock>
  );
}
export default function AppLayout() {
  const { user } = useAuth();
  return (
    <SidebarProvider
      initialExpanded={!user?.ui_preferences?.tail_pc.sidebar.collapsed}
    >
      <LayoutContent />
    </SidebarProvider>
  );
}
