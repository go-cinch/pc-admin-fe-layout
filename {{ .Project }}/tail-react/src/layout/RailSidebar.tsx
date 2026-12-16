import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { PermissionNavigation } from "@/api/auth";
import { ChevronsRightIcon, PinIcon, PinOffIcon } from "@/icons";
import { cn } from "@/utils";
import { CatalogNavigation } from "./AppSidebar";
import BrandLink from "./BrandLink";
import { navigationNodePresentation } from "./navigationPresentation";

interface RailSidebarProps {
  nodes: PermissionNavigation[];
  active?: PermissionNavigation;
  pinned: boolean;
  collapsed: boolean;
  showPin: boolean;
  showCollapse: boolean;
  onSelectGroup: (node: PermissionNavigation) => void;
  onPin: () => void;
  onCollapse: () => void;
}

export default function RailSidebar({ nodes, active, pinned, collapsed, showPin, showCollapse, onSelectGroup, onPin, onCollapse }: RailSidebarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [hoveredKey, setHoveredKey] = useState<string>();
  const extra = pinned ? active : nodes.find((node) => node.resource_key === hoveredKey);
  const menuLabel = t("nav.main");
  const railButton = "flex w-full min-w-0 flex-col items-center gap-1.5 rounded-md px-1 py-2.5 text-xs";
  const sidebarTool = "grid size-6 place-items-center rounded-sm bg-gray-100 text-gray-500 hover:text-gray-800 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-100";

  return (
    <aside
      data-layout-region="sidebar"
      className="fixed inset-y-0 start-0 z-50 flex bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100"
      onMouseLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) setHoveredKey(undefined);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHoveredKey(undefined);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setHoveredKey(undefined);
      }}
    >
      <div className="flex w-[var(--tail-rail-width)] flex-col border-e border-gray-200 dark:border-gray-800">
        <div className="grid h-[var(--tail-header-height)] shrink-0 place-items-center"><BrandLink iconOnly /></div>
        <nav className="no-scrollbar overflow-auto p-2" aria-label={menuLabel} data-layout-region="sidebar-rail">
          <ul className="space-y-1">
            {nodes.map((node) => {
              const { label: fallback, Icon } = navigationNodePresentation(node);
              const label = t(`resources.${node.resource_key}`, { defaultValue: t(fallback) });
              const selected = node.resource_key === (extra ?? active)?.resource_key;
              const content = <>
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="w-full truncate text-center">{label}</span>
              </>;
              const className = cn(railButton, selected ? "menu-item-active" : "menu-item-inactive");
              return (
                <li key={node.resource_key} onMouseEnter={() => !pinned && setHoveredKey(node.resource_key)}>
                  {node.menu_path ? (
                    <Link className={className} to={node.menu_path} aria-current={pathname === node.menu_path ? "page" : undefined} title={label}>
                      {content}
                    </Link>
                  ) : (
                    <button type="button" className={className} title={label} aria-expanded={extra?.resource_key === node.resource_key} onClick={() => {
                      setHoveredKey(node.resource_key);
                      onSelectGroup(node);
                    }}>
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      {!!extra?.children?.length && (
        <nav
          aria-label={t("nav.submenu")}
          data-layout-region="sidebar-extra"
          className={cn(
            "flex min-h-0 flex-col border-e border-gray-200 bg-white px-2 dark:border-gray-800 dark:bg-gray-900",
            collapsed ? "w-[var(--tail-sidebar-collapse-width)]" : "w-[var(--tail-sidebar-width)]",
          )}
        >
          {!collapsed && <div className="flex h-[var(--tail-header-height)] shrink-0 items-center px-2"><BrandLink textOnly /></div>}
          <ul className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-auto pt-2">
            <CatalogNavigation key={extra.resource_key} nodes={extra.children} showText={!collapsed} onSelect={() => setHoveredKey(undefined)} />
          </ul>
          <div className="flex h-10 shrink-0 items-end justify-between px-1 pb-2">
            {pinned && showCollapse && (
              <button type="button" className={sidebarTool} aria-label={t(collapsed ? "header.expandSidebar" : "header.collapseSidebar")} aria-pressed={collapsed} onClick={onCollapse}>
                <ChevronsRightIcon className={cn("size-4", collapsed ? "rtl:rotate-180" : "rotate-180 rtl:rotate-0")} aria-hidden="true" />
              </button>
            )}
            {showPin && !collapsed && (
              <button type="button" className={cn("ms-auto", sidebarTool)} aria-label={t(pinned ? "header.unpinSidebar" : "header.pinSidebar")} aria-pressed={pinned} onClick={onPin}>
                {pinned ? <PinIcon className="size-3.5" aria-hidden="true" /> : <PinOffIcon className="size-3.5" aria-hidden="true" />}
              </button>
            )}
          </div>
        </nav>
      )}
    </aside>
  );
}
