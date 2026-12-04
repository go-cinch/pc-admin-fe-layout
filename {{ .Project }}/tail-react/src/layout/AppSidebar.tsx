import type { PermissionNavigation } from "@/api/auth";
import { useAuth } from "@/context/AuthContext";
import { useSidebar } from "@/context/SidebarContext";
import {
  ChevronDownIcon,
  ChevronsRightIcon,
  PinIcon,
  PinOffIcon,
} from "@/icons";
import { useEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { navigationNodePresentation } from "./navigationPresentation";
import BrandLink from "./BrandLink";
import { cn } from "@/utils";

type MenuIcon = ComponentType<SVGProps<SVGSVGElement>>;

function MenuSection({
  icon: Icon,
  label,
  open,
  showText,
  toggle,
  children,
}: {
  icon: MenuIcon;
  label: string;
  open: boolean;
  showText: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        aria-label={label}
        aria-expanded={open}
        className={`group menu-item menu-item-inactive min-h-10 gap-2 !rounded-md ${showText ? "xl:justify-start" : "xl:justify-center"}`}
        onClick={toggle}
        type="button"
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {showText && (
          <>
            <span className="menu-item-text flex-1 text-start">{label}</span>
            <ChevronDownIcon aria-hidden="true"
              className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </>
        )}
      </button>
      {showText && open && (
        <ul className="mt-1 space-y-1 overflow-hidden [&>li>a]:ps-7">{children}</ul>
      )}
    </li>
  );
}


export function CatalogNavigation({ nodes, showText, onSelect, onExpandGroup }: {
  nodes: PermissionNavigation[];
  showText: boolean;
  onSelect?: () => void;
  onExpandGroup?: (node: PermissionNavigation) => void;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const contains = (node: PermissionNavigation): boolean =>
    node.menu_path === pathname || (node.children ?? []).some(contains);

  return (
    <>
      {nodes.map((node) => {
        const { label: fallback, Icon } = navigationNodePresentation(node);
        const label = t(`resources.${node.resource_key}`, { defaultValue: t(fallback) });
        if (node.menu_path) {
          const selected = pathname === node.menu_path;
          return (
            <li key={`${node.resource_key}:${node.menu_key}`}>
              <Link
                title={showText ? undefined : label}
                aria-label={showText ? undefined : label}
                aria-current={selected ? "page" : undefined}
                className={cn("menu-item min-h-10 !gap-2 !rounded-md", !showText && "justify-center", selected ? "menu-item-active" : "menu-item-inactive")}
                to={node.menu_path}
                onClick={onSelect}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {showText && <span className="break-words">{label}</span>}
              </Link>
            </li>
          );
        }
        const open = opened[node.resource_key] ?? contains(node);
        return (
          <MenuSection
            key={node.resource_key}
            icon={Icon}
            label={label}
            open={open}
            showText={showText}
            toggle={() => {
              setOpened((current) => ({ ...current, [node.resource_key]: !open }));
              if (!open) onExpandGroup?.(node);
            }}
          >
            <CatalogNavigation nodes={node.children ?? []} showText={showText} onSelect={onSelect} />
          </MenuSection>
        );
      })}
    </>
  );
}
export default function AppSidebar({ nodes, underHeader = false, onExpandGroup }: {
  nodes: PermissionNavigation[];
  underHeader?: boolean;
  onExpandGroup?: (node: PermissionNavigation) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const location = useLocation();
  const { isExpanded, isMobileOpen, isHovered, setIsHovered, setIsMobileOpen, toggleSidebar } =
    useSidebar();
  const sidebar = auth.user?.ui_preferences?.tail_pc?.sidebar;
  const fixed = sidebar?.expand_on_hover ?? false;
  const showText = isExpanded || isHovered || isMobileOpen;
  const [error, setError] = useState("");
  const previousPath = useRef(location.pathname);
  useEffect(() => {
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname;
      setIsMobileOpen(false);
    }
  }, [location.pathname, setIsMobileOpen]);

  const sidebarTool = "grid size-6 place-items-center rounded-sm bg-gray-100 text-gray-500 hover:text-gray-800 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-100";
  function saveSidebar(change: Record<string, boolean>) {
    setError("");
    void auth.savePreferences({ sidebar: change }).catch((reason: Error) => setError(reason.message));
  }

  return (
    <aside
      data-layout-region="sidebar"
      className={cn(
        "fixed start-0 top-[var(--tail-header-height)] z-9999 flex h-[calc(100dvh-var(--tail-header-height))] flex-col border-e border-gray-200 bg-white px-2 text-gray-900 transition-all duration-300 ease-in-out xl:translate-x-0 dark:border-gray-800 dark:bg-gray-900",
        !underHeader && "xl:top-0 xl:h-dvh",
        showText ? "w-[var(--tail-sidebar-width)]" : "w-[var(--tail-sidebar-collapse-width)]",
        isMobileOpen ? "translate-x-0" : "-translate-x-full rtl:translate-x-full",
      )}
      onMouseEnter={() => !isExpanded && !fixed && !isMobileOpen && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {!underHeader && <div
        className={`flex h-[var(--tail-header-height)] shrink-0 items-center ${showText ? "justify-start px-2" : "justify-center"}`}
      >
        <BrandLink iconOnly={!showText} short={(sidebar?.width ?? 224) < 260} />
      </div>}
      <nav className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pt-2" aria-label={t("nav.main")}>
        <ul className="flex flex-col gap-1">
          <CatalogNavigation nodes={nodes} showText={showText} onExpandGroup={onExpandGroup} />
        </ul>
      </nav>
      {error && <p role="alert" className="px-1 py-2 text-sm text-error-500">{error}</p>}
      <div className="hidden h-10 shrink-0 items-end justify-between px-1 pb-2 xl:flex">
        {sidebar?.collapsed_button !== false && (
          <button type="button" data-layout-action="toggle-sidebar-collapse" className={sidebarTool} aria-pressed={!isExpanded} aria-label={t(isExpanded ? "header.collapseSidebar" : "header.expandSidebar")} onClick={() => {
            setIsHovered(false);
            if (sidebar) saveSidebar({ collapsed: isExpanded });
            else toggleSidebar();
          }}>
            <ChevronsRightIcon className={`size-4 ${isExpanded ? "rotate-180 rtl:rotate-0" : "rtl:rotate-180"}`} aria-hidden="true" />
          </button>
        )}
        {sidebar?.fixed_button !== false && showText && sidebar && (
          <button type="button" className={`ms-auto ${sidebarTool}`} aria-label={t(fixed ? "header.unpinSidebar" : "header.pinSidebar")} aria-pressed={fixed} onClick={() => {
            setIsHovered(!fixed);
            saveSidebar({ expand_on_hover: !fixed, collapsed: fixed });
          }}>
            {fixed ? <PinIcon aria-hidden="true" className="size-3.5" /> : <PinOffIcon aria-hidden="true" className="size-3.5" />}
          </button>
        )}
      </div>
    </aside>
  );
}
