const key = "tail-react:pending-anonymous-theme";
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
