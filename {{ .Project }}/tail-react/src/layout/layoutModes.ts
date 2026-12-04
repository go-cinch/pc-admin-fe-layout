export const layoutModes = [
  "sidebar-nav",
  "sidebar-mixed-nav",
  "header-nav",
  "header-sidebar-nav",
  "mixed-nav",
  "header-mixed-nav",
  "full-content",
] as const;

export type LayoutMode = typeof layoutModes[number];

export function layoutMode(value?: string): LayoutMode {
  return layoutModes.find((mode) => mode === value) ?? "sidebar-nav";
}
