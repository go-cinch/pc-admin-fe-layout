import type { TailPreferences } from "@/api/preferences";
import i18n from "@/i18n";
import {
  authLayoutToPosition,
  readTailLoginPagePreferences,
  writeTailLoginPagePreferences,
  type AuthPageLayout,
} from "@/utils/pendingTheme";

export function extractAndStripHashToken(pathname: string): string {
  if (typeof window === "undefined") return "";
  const rawHash = window.location.hash || "";
  const hashToken = new URLSearchParams(rawHash.slice(1)).get("token") ?? "";
  if (hashToken) {
    const cleanURL = window.location.pathname + window.location.search;
    const nextState =
      window.history.state && typeof window.history.state === "object"
        ? { ...window.history.state, current: pathname }
        : window.history.state;
    window.history.replaceState(nextState, "", cleanURL);
  }
  return hashToken;
}

export async function syncRemoteEmailPageAppearance(
  result: {
    language?: string;
    ui_preferences?: { tail_pc?: TailPreferences };
  },
  applyTheme: (mode: "light" | "dark") => void,
  applyThemeColor: (builtinType?: string, colorPrimary?: string) => void,
  isAlive: () => boolean,
) {
  const localCached = readTailLoginPagePreferences();
  const remoteUI = result.ui_preferences?.tail_pc;
  if (remoteUI) {
    const remoteMode = remoteUI.theme?.mode;
    const remoteBuiltin = remoteUI.theme?.builtin_type;
    const remotePrimary = remoteUI.theme?.color_primary;
    const remoteLayout = remoteUI.app?.auth_page_layout;
    const modeChanged =
      (remoteMode === "auto" ||
        remoteMode === "dark" ||
        remoteMode === "light") &&
      localCached.theme?.mode !== remoteMode;
    const builtinChanged =
      typeof remoteBuiltin === "string" &&
      remoteBuiltin.length > 0 &&
      localCached.theme?.builtin_type !== remoteBuiltin;
    const primaryChanged =
      typeof remotePrimary === "string" &&
      remotePrimary.length > 0 &&
      localCached.theme?.color_primary !== remotePrimary;
    const layoutChanged =
      (remoteLayout === "panel-left" ||
        remoteLayout === "panel-center" ||
        remoteLayout === "panel-right") &&
      localCached.app?.auth_page_layout !== remoteLayout;

    if (modeChanged || builtinChanged || primaryChanged || layoutChanged || !localCached.theme) {
      if (
        remoteMode === "auto" ||
        remoteMode === "dark" ||
        remoteMode === "light"
      ) {
        const systemDark = window.matchMedia(
          "(prefers-color-scheme: dark)",
        ).matches;
        applyTheme(
          remoteMode === "auto"
            ? systemDark
              ? "dark"
              : "light"
            : remoteMode,
        );
      }
      if (remoteBuiltin || remotePrimary) {
        applyThemeColor(remoteBuiltin, remotePrimary);
      }
      const pos = authLayoutToPosition(remoteLayout);
      if (pos) {
        try {
          localStorage.setItem("auth-panel-position", pos);
        } catch {
          /* Optional storage. */
        }
      }
      writeTailLoginPagePreferences({
        ...(remoteLayout === "panel-left" ||
        remoteLayout === "panel-center" ||
        remoteLayout === "panel-right"
          ? { app: { auth_page_layout: remoteLayout as AuthPageLayout } }
          : {}),
        ...(remoteMode || remoteBuiltin || remotePrimary
          ? {
              theme: {
                ...(remoteMode === "auto" ||
                remoteMode === "dark" ||
                remoteMode === "light"
                  ? { mode: remoteMode }
                  : {}),
                ...(remoteBuiltin ? { builtin_type: remoteBuiltin } : {}),
                ...(remotePrimary ? { color_primary: remotePrimary } : {}),
              },
            }
          : {}),
      });
    }
  }
  if (result.language) {
    const normalized = result.language.toLowerCase();
    const targetTag = normalized.startsWith("zh")
      ? "zh-CN"
      : normalized.startsWith("en")
        ? "en-US"
        : undefined;
    if (targetTag) {
      const code = targetTag.split("-")[0];
      if (i18n.language !== code) {
        await i18n.changeLanguage(code).catch(() => {});
      }
      if (!isAlive()) return;
      if (localCached.language !== targetTag) {
        writeTailLoginPagePreferences({ language: targetTag });
      }
    }
  }
}
