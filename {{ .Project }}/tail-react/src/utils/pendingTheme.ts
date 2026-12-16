const key = "tail-react:pending-anonymous-theme";
const layoutKey = "tail-react:pending-anonymous-auth-layout";
const colorKey = "tail-react:pending-anonymous-theme-color";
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

export interface PendingThemeColor {
  builtinType: string;
  colorPrimary: string;
}

export function markAnonymousThemeColor(
  storage: Storage,
  builtinType: string,
  colorPrimary: string,
) {
  storage.setItem(colorKey, JSON.stringify({ builtinType, colorPrimary }));
}

export function claimAnonymousThemeColor(
  storage: Storage,
  owner: number,
): PendingThemeColor | undefined {
  const raw = storage.getItem(colorKey);
  if (!raw) return;
  try {
    const entry = JSON.parse(raw);
    if (
      typeof entry.builtinType === "string" &&
      typeof entry.colorPrimary === "string" &&
      (entry.owner === undefined || entry.owner === owner)
    ) {
      storage.setItem(
        colorKey,
        JSON.stringify({
          builtinType: entry.builtinType,
          colorPrimary: entry.colorPrimary,
          owner,
        }),
      );
      return {
        builtinType: entry.builtinType,
        colorPrimary: entry.colorPrimary,
      };
    }
  } catch {
    /* Ignore invalid device state. */
  }
  storage.removeItem(colorKey);
}

export function clearAnonymousThemeColor(storage: Storage) {
  storage.removeItem(colorKey);
}

export const tailLoginPreferencesKey = "tail-react:login-page-preferences";

export interface TailLoginPagePreferences {
  language?: string;
  timezone?: string;
  app?: {
    auth_page_layout?: AuthPageLayout;
  };
  theme?: {
    mode?: "auto" | "dark" | "light";
    builtin_type?: string;
    color_primary?: string;
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function cleanNonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

export function resolveTailBrowserLocaleTag(
  enabledTags: string[],
  fallback: string,
  browserLanguages?: readonly string[],
): string {
  const candidates = (
    browserLanguages ??
    (typeof navigator === "undefined"
      ? []
      : [
          ...(Array.isArray(navigator.languages) ? navigator.languages : []),
          navigator.language,
        ])
  ).filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0);

  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase();
    const exact = enabledTags.find((tag) => tag.toLowerCase() === normalized);
    if (exact) return exact;
    const base = normalized.split("-")[0];
    const prefix = enabledTags.find(
      (tag) => tag.toLowerCase().split("-")[0] === base,
    );
    if (prefix) return prefix;
  }
  return fallback;
}

export function readTailLoginPagePreferences(
  store: Pick<StorageLike, "getItem"> | undefined = typeof localStorage ===
  "undefined"
    ? undefined
    : localStorage,
): TailLoginPagePreferences {
  if (!store) return {};
  try {
    const raw = store.getItem(tailLoginPreferencesKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    const appObj =
      parsed.app && typeof parsed.app === "object"
        ? (parsed.app as Record<string, unknown>)
        : {};
    const themeObj =
      parsed.theme && typeof parsed.theme === "object"
        ? (parsed.theme as Record<string, unknown>)
        : {};
    const rawLayout = cleanNonEmpty(appObj.auth_page_layout);
    const authLayout =
      rawLayout === "panel-left" ||
      rawLayout === "panel-center" ||
      rawLayout === "panel-right"
        ? rawLayout
        : undefined;
    const rawMode = cleanNonEmpty(themeObj.mode);
    const mode =
      rawMode === "auto" || rawMode === "dark" || rawMode === "light"
        ? rawMode
        : undefined;
    const builtinType = cleanNonEmpty(themeObj.builtin_type);
    const colorPrimary = cleanNonEmpty(themeObj.color_primary);
    const language = cleanNonEmpty(parsed.language);
    const timezone = cleanNonEmpty(parsed.timezone);
    return {
      ...(language ? { language } : {}),
      ...(timezone ? { timezone } : {}),
      ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
      ...(mode || builtinType || colorPrimary
        ? {
            theme: {
              ...(mode ? { mode } : {}),
              ...(builtinType ? { builtin_type: builtinType } : {}),
              ...(colorPrimary ? { color_primary: colorPrimary } : {}),
            },
          }
        : {}),
    };
  } catch {
    return {};
  }
}

export function writeTailLoginPagePreferences(
  updates: TailLoginPagePreferences,
  store: StorageLike | undefined = typeof localStorage === "undefined"
    ? undefined
    : localStorage,
) {
  if (!store) return;
  const previous = readTailLoginPagePreferences(store);
  const language = cleanNonEmpty(updates.language ?? previous.language);
  const timezone = cleanNonEmpty(updates.timezone ?? previous.timezone);
  const authLayout =
    updates.app?.auth_page_layout ?? previous.app?.auth_page_layout;
  const mode = updates.theme?.mode ?? previous.theme?.mode;
  const builtinType = cleanNonEmpty(
    updates.theme?.builtin_type ?? previous.theme?.builtin_type,
  );
  const colorPrimary = cleanNonEmpty(
    updates.theme?.color_primary ?? previous.theme?.color_primary,
  );
  const next: TailLoginPagePreferences = {
    ...(language ? { language } : {}),
    ...(timezone ? { timezone } : {}),
    ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
    ...(mode || builtinType || colorPrimary
      ? {
          theme: {
            ...(mode ? { mode } : {}),
            ...(builtinType ? { builtin_type: builtinType } : {}),
            ...(colorPrimary ? { color_primary: colorPrimary } : {}),
          },
        }
      : {}),
  };
  try {
    if (Object.keys(next).length === 0) store.removeItem(tailLoginPreferencesKey);
    else store.setItem(tailLoginPreferencesKey, JSON.stringify(next));
  } catch {
    /* Optional storage access. */
  }
}

export function clearTailLoginPageUIPreferences(
  store: StorageLike | undefined = typeof localStorage === "undefined"
    ? undefined
    : localStorage,
) {
  if (!store) return;
  const previous = readTailLoginPagePreferences(store);
  const next: TailLoginPagePreferences = {
    ...(previous.language ? { language: previous.language } : {}),
    ...(previous.timezone ? { timezone: previous.timezone } : {}),
  };
  try {
    if (Object.keys(next).length === 0) store.removeItem(tailLoginPreferencesKey);
    else store.setItem(tailLoginPreferencesKey, JSON.stringify(next));
  } catch {
    /* Optional storage access. */
  }
}

export function resolveTailGlobalPreference(options: {
  backend?: string;
  cached?: string;
  system: string;
  validate?: (value: string) => boolean;
}): { value: string; shouldSave: boolean } {
  const valid = (v?: string) => {
    const trimmed = cleanNonEmpty(v);
    if (!trimmed) return undefined;
    return !options.validate || options.validate(trimmed) ? trimmed : undefined;
  };
  const backend = valid(options.backend);
  if (backend) return { value: backend, shouldSave: false };
  const next = valid(options.cached) ?? options.system;
  return { value: next, shouldSave: true };
}

export interface TailUISnapshot {
  app?: { auth_page_layout?: string };
  theme?: {
    mode?: string;
    builtin_type?: string;
    color_primary?: string;
  };
}

/** Explicit login-page choices apply once to the signing-in account; passive display cache never mutates account metadata. */
export function resolveTailIncrementalUIPatch(
  _serverEffective: TailUISnapshot,
  _serverDefaults: TailUISnapshot | undefined,
  manual?: {
    mode?: "light" | "dark";
    themeColor?: PendingThemeColor;
    authLayout?: AuthPageLayout;
  },
  _cached?: TailLoginPagePreferences,
): {
  app?: { auth_page_layout?: AuthPageLayout };
  theme?: {
    mode?: "auto" | "dark" | "light";
    builtin_type?: string;
    color_primary?: string;
  };
} {
  const themePatch: {
    mode?: "auto" | "dark" | "light";
    builtin_type?: string;
    color_primary?: string;
  } = {};
  if (manual?.mode) {
    themePatch.mode = manual.mode;
  }
  if (manual?.themeColor?.builtinType) {
    themePatch.builtin_type = manual.themeColor.builtinType;
  }
  if (manual?.themeColor?.colorPrimary) {
    themePatch.color_primary = manual.themeColor.colorPrimary;
  }

  const appPatch: { auth_page_layout?: AuthPageLayout } = {};
  if (manual?.authLayout) {
    appPatch.auth_page_layout = manual.authLayout;
  }

  return {
    ...(Object.keys(appPatch).length > 0 ? { app: appPatch } : {}),
    ...(Object.keys(themePatch).length > 0 ? { theme: themePatch } : {}),
  };
}
