'use client';

import { usePreferences } from '@/features/preferences/context';
import { SidebarProvider } from '@/components/ui/sidebar';
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';

const SidebarHover = createContext<(hover: boolean) => void>(() => {});

export function useSidebarHover() {
  return useContext(SidebarHover);
}

export function LayoutFrame({
  children,
  defaultSidebarOpen
}: {
  children: ReactNode;
  defaultSidebarOpen: boolean;
}) {
  const { settings, change } = usePreferences();
  const [hovered, setHovered] = useState(false);
  const width = settings.sidebar?.width;
  const collapsed = settings.sidebar?.collapsed ?? !defaultSidebarOpen;
  const expandOnHover = settings.sidebar?.expand_on_hover === false;
  const temporarilyExpanded = expandOnHover && !!collapsed && hovered;
  return (
    <div
      data-layout-region='layout'
      data-layout={String(settings.app?.layout ?? 'sidebar-nav')}
      data-header-hidden={
        settings.header?.enable === false || settings.header?.hidden === true || undefined
      }
      data-sidebar-hidden={
        settings.sidebar?.enable === false || settings.sidebar?.hidden === true || undefined
      }
      data-sidebar-hover={temporarilyExpanded || undefined}
      style={
        {
          '--app-sidebar-width': typeof width === 'number' ? `${width}px` : undefined
        } as CSSProperties
      }
    >
      <SidebarHover.Provider value={setHovered}>
        <SidebarProvider
          open={!collapsed || temporarilyExpanded}
          onOpenChange={(open) => {
            setHovered(false);
            change({ sidebar: { collapsed: !open } });
          }}
          style={
            {
              '--sidebar-width': 'var(--app-sidebar-width, 224px)',
              '--sidebar-width-icon': '60px'
            } as CSSProperties
          }
        >
          {children}
        </SidebarProvider>
      </SidebarHover.Provider>
    </div>
  );
}
