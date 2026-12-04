import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { PermissionNavigation } from "@/api/auth";
import { ChevronDownIcon } from "@/icons";
import { cn } from "@/utils";
import { CatalogNavigation } from "./AppSidebar";
import { navigationNodePresentation } from "./navigationPresentation";

interface HeaderNavigationProps {
  roots: PermissionNavigation[];
  selected?: string;
  onSelectGroup?: (node: PermissionNavigation) => void;
  align?: string;
}

export default function HeaderNavigation({ roots, selected, onSelectGroup, align }: HeaderNavigationProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState<string>();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) setOpen(undefined);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <nav
      ref={nav}
      aria-label={t("nav.main")}
      data-layout-region="header-nav"
      className={cn(
        "hidden min-w-0 flex-1 items-center xl:flex",
        align === "center" ? "justify-center" : align === "end" ? "justify-end" : "justify-start",
      )}
    >
      <ul className="flex min-w-0 items-center gap-1">
        {roots.map((node) => {
          const { label: fallback, Icon } = navigationNodePresentation(node);
          const label = t(`resources.${node.resource_key}`, { defaultValue: t(fallback) });
          const expanded = open === node.resource_key && !onSelectGroup;
          const active = node.resource_key === selected;
          const classes = cn("flex h-9 min-w-0 items-center gap-1.5 rounded-md px-2 text-sm whitespace-nowrap", active ? "menu-item-active" : "menu-item-inactive");
          const content = <>
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="max-w-36 truncate">{label}</span>
          </>;
          return (
            <li
              className="relative min-w-0"
              key={node.resource_key}
              onMouseEnter={() => {
                if (!onSelectGroup && node.children?.length) setOpen(node.resource_key);
              }}
              onMouseLeave={(event) => {
                if (!event.currentTarget.contains(document.activeElement)) setOpen(undefined);
              }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && expanded) {
                  setOpen(undefined);
                  event.currentTarget.querySelector("button")?.focus();
                }
              }}
            >
              {node.menu_path ? (
                <Link className={classes} aria-current={pathname === node.menu_path ? "page" : undefined} to={node.menu_path}>
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  className={classes}
                  aria-pressed={onSelectGroup ? active : undefined}
                  aria-expanded={onSelectGroup ? undefined : expanded}
                  onClick={() => onSelectGroup ? onSelectGroup(node) : setOpen(node.resource_key)}
                >
                  {content}
                  {!onSelectGroup && <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0" />}
                </button>
              )}
              {expanded && (
                <div className="absolute start-0 top-full z-999 w-max min-w-48 max-w-80 pt-2">
                  <ul className="max-h-[calc(100dvh-6rem)] overflow-auto rounded-md border border-gray-200 bg-white p-1 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900">
                    <CatalogNavigation nodes={node.children ?? []} showText onSelect={() => setOpen(undefined)} />
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
