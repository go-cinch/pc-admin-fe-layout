const key = "tail-react:pending-anonymous-theme";
const layoutKey = "tail-react:pending-anonymous-auth-layout";
export type AuthPageLayout = "panel-left" | "panel-center" | "panel-right";
export type AuthPanelPosition = "start" | "center" | "end";

export function authLayoutToPosition(
  layout?: string | null,
): AuthPanelPosition | undefined {
  if (layout === "panel-left") return "start";
  if (layout === "panel-center") return "center";
  if (layout === "panel-right") return "end";
}

export function positionToAuthLayout(
  position: AuthPanelPosition,
): AuthPageLayout {
  if (position === "start") return "panel-left";
  if (position === "center") return "panel-center";
  return "panel-right";
}

export function markAnonymousTheme(storage: Storage, mode: "light" | "dark") {
  storage.setItem(key, JSON.stringify({ mode }));
}
export function claimAnonymousTheme(
  storage: Storage,
  owner: number,
): "light" | "dark" | undefined {
  const raw = storage.getItem(key);
  if (!raw) return;
  try {
    const entry = JSON.parse(raw);
    if (
      (entry.mode === "light" || entry.mode === "dark") &&
      (entry.owner === undefined || entry.owner === owner)
    ) {
      storage.setItem(key, JSON.stringify({ mode: entry.mode, owner }));
      return entry.mode;
    }
  } catch {
    /* Ignore invalid device state. */
  }
  storage.removeItem(key);
}
export function clearAnonymousTheme(storage: Storage) {
  storage.removeItem(key);
}

export function markAnonymousAuthLayout(
  storage: Storage,
  layout: AuthPageLayout,
) {
  storage.setItem(layoutKey, JSON.stringify({ layout }));
}
export function claimAnonymousAuthLayout(
  storage: Storage,
  owner: number,
): AuthPageLayout | undefined {
  const raw = storage.getItem(layoutKey);
  if (!raw) return;
  try {
    const entry = JSON.parse(raw);
    if (
      (entry.layout === "panel-left" ||
        entry.layout === "panel-center" ||
        entry.layout === "panel-right") &&
      (entry.owner === undefined || entry.owner === owner)
    ) {
      storage.setItem(layoutKey, JSON.stringify({ layout: entry.layout, owner }));
      return entry.layout;
    }
  } catch {
    /* Ignore invalid device state. */
  }
  storage.removeItem(layoutKey);
}
export function clearAnonymousAuthLayout(storage: Storage) {
  storage.removeItem(layoutKey);
}
