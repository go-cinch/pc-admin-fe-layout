import {
  clearUserInfoCache,
  getUserInfo,
  login,
  logout as logoutApi,
  type UserInfo,
} from "@/api/auth";
import {
  ApiError,
  clearSession,
  getRefreshToken,
  refreshSession,
  onBrowserSessionChange,
} from "@/api/client";
import {
  publicOptions,
  readRequirements,
  resolveMsgBroadcastExpiryDays,
  skipStep,
  type PublicOptions,
} from "@/api/onboarding";
import {
  canVisit,
  rememberReturn,
  consumeReturn,
  destination,
  requiredStep,
  resolveRequirements,
  stepPaths,
  type Requirements,
  type Step,
} from "@/utils/authNavigation";
import { loadCatalogMessages } from "@/i18n/catalog";
import { patchPreferences, type PreferencePatch } from "@/api/preferences";
import { jsonRequest } from "@/api/client";
import { useTheme } from "./ThemeContext";
import { setDefaultPageSize } from "@/utils/admin/page-size";
import {
  authLayoutToPosition,
  claimAnonymousAuthLayout,
  claimAnonymousTheme,
  claimAnonymousThemeColor,
  clearAnonymousAuthLayout,
  clearAnonymousTheme,
  clearAnonymousThemeColor,
  clearTailLoginPageUIPreferences,
  readTailLoginPagePreferences,
  resolveTailBrowserLocaleTag,
  resolveTailGlobalPreference,
  resolveTailIncrementalUIPatch,
  writeTailLoginPagePreferences,
  type AuthPageLayout,
} from "@/utils/pendingTheme";
import i18n from "@/i18n";
import { setAdminTimezone } from "@/utils/admin/timezone";
import { clearLegacyLoginCredentials } from "@/utils/loginAccountHistory";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface AuthContextValue {
  loading: boolean;
  restoreFailed: boolean;
  signedOut: boolean;
  retryRestore: () => void;
  user: UserInfo | null;
  options: PublicOptions | null;
  msgBroadcastExpiryDays: number;
  refreshOptions: () => Promise<PublicOptions>;
  step?: Step;
  requirements?: Requirements;
  canButton: (code: string) => boolean;
  canMenu: (path: string) => boolean;
  continueLogin: (redirect?: string | null) => Promise<string>;
  login: (
    values: Parameters<typeof login>[0],
    redirect?: string | null,
  ) => Promise<string>;
  logout: (preserveReturn?: boolean) => Promise<void>;
  reloadUser: () => Promise<UserInfo>;
  savePreferences: (patch: PreferencePatch) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [signedOut, setSignedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [step, setStep] = useState<Step>();
  const [requirements, setRequirements] = useState<Requirements>();
  const [options, setOptions] = useState<PublicOptions | null>(null);
  const epoch = useRef(0);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const { setTheme, setThemeColor } = useTheme();
  const refreshOptions = useCallback(async () => {
    const properties = await publicOptions();
    setOptions(properties);
    return properties;
  }, []);

  const reloadUser = useCallback(async () => {
    const owner = epoch.current;
    const info = await getUserInfo(
      options?.email_enabled,
      !!options?.ui_preferences?.tail_pc,
      { fresh: true },
    );
    if (owner === epoch.current) setUser(info);
    return info;
  }, [options?.email_enabled, options?.ui_preferences?.tail_pc]);

  useEffect(() => {
    if (!user) return;
    let pending = false;
    const recheck = () => {
      if (pending) return;
      pending = true;
      void reloadUser()
        .catch(() => {})
        .finally(() => {
          pending = false;
        });
    };
    window.addEventListener("tail-react-permission-denied", recheck);
    return () =>
      window.removeEventListener("tail-react-permission-denied", recheck);
  }, [user, reloadUser]);

  useEffect(
    () =>
      onBrowserSessionChange(() => {
        ++epoch.current;
        clearUserInfoCache();
        setUser(null);
        setStep(undefined);
        setRequirements(undefined);
        setLoading(true);
        setAttempt((n) => n + 1);
      }),
    [],
  );
  const resolveSession = useCallback(
    async (
      redirect?: string | null,
      options?: { fresh?: boolean; promptForEmail?: boolean },
    ) => {
      const owner = epoch.current;
      const current = () => {
        if (owner !== epoch.current) throw new Error("Session changed");
      };
      const status = await resolveRequirements(
        readRequirements,
        async (gate) => {
          current();
          await skipStep(gate);
        },
      );
      current();
      setRequirements(status);
      let gate = requiredStep(status);
      let home: string | undefined;
      if (!gate) {
        const properties = await refreshOptions();
        current();
        let info = await getUserInfo(
          properties.email_enabled,
          !!properties.ui_preferences?.tail_pc,
          options,
        );
        current();
        const enabledTags = (
          properties.locales?.filter((item) => item.enabled && item.tag) ?? [
            { tag: "zh-CN" },
            { tag: "en-US" },
          ]
        ).map((item) => item.tag);
        const defaultLocale = properties.default_locale || "zh-CN";
        const systemLocaleTag = resolveTailBrowserLocaleTag(
          enabledTags,
          defaultLocale,
        );
        const systemTimezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        const isValidTimezone = (value: string) => {
          if (!value || value === "Local") return false;
          try {
            new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
            return true;
          } catch {
            return false;
          }
        };
        const cached = readTailLoginPagePreferences();
        const legacyAnonLang = localStorage.getItem(
          "tail-react:anonymous-language",
        );
        const cachedLangTag =
          cached.language ??
          (legacyAnonLang === "zh"
            ? "zh-CN"
            : legacyAnonLang === "en"
              ? "en-US"
              : undefined);
        const cachedTz =
          cached.timezone ??
          localStorage.getItem("tail-react:anonymous-timezone") ??
          undefined;

        const langResult = resolveTailGlobalPreference({
          backend: info.metadata?.language,
          cached: cachedLangTag,
          system: systemLocaleTag,
          validate: (value) => enabledTags.includes(value),
        });
        const tzResult = resolveTailGlobalPreference({
          backend: info.metadata?.timezone,
          cached: cachedTz,
          system: systemTimezone,
          validate: isValidTimezone,
        });
        if (langResult.shouldSave || tzResult.shouldSave) {
          if (langResult.shouldSave)
            await jsonRequest("/info", "PATCH", {
              metadata: { language: langResult.value },
            });
          current();
          if (tzResult.shouldSave)
            await jsonRequest("/info", "PATCH", {
              metadata: { timezone: tzResult.value },
            });
          current();
          info = await getUserInfo(
            properties.email_enabled,
            !!properties.ui_preferences?.tail_pc,
            { fresh: true },
          );
        }
        if (info.ui_preferences?.tail_pc) {
          const mode = claimAnonymousTheme(sessionStorage, info.id);
          const themeColor = claimAnonymousThemeColor(sessionStorage, info.id);
          const authLayout = claimAnonymousAuthLayout(sessionStorage, info.id);
          const defaultsUI = properties.ui_preferences?.tail_pc;
          const incrementalPatch = resolveTailIncrementalUIPatch(
            info.ui_preferences.tail_pc,
            defaultsUI,
            { mode, themeColor, authLayout },
            cached,
          );
          if (Object.keys(incrementalPatch).length > 0) {
            const saved = await patchPreferences(incrementalPatch);
            current();
            info = { ...info, ui_preferences: saved.ui_preferences };
          }
          if (mode) clearAnonymousTheme(sessionStorage);
          if (themeColor) clearAnonymousThemeColor(sessionStorage);
          if (authLayout) clearAnonymousAuthLayout(sessionStorage);
          const resolvedUI = info.ui_preferences?.tail_pc;
          const savedPosition = authLayoutToPosition(
            resolvedUI?.app?.auth_page_layout,
          );
          if (savedPosition)
            localStorage.setItem("auth-panel-position", savedPosition);
          if (resolvedUI) {
            const nextLayout =
              resolvedUI.app?.auth_page_layout &&
              (resolvedUI.app.auth_page_layout !==
                defaultsUI?.app?.auth_page_layout ||
                cached.app?.auth_page_layout)
                ? (resolvedUI.app.auth_page_layout as AuthPageLayout)
                : undefined;
            const nextMode =
              resolvedUI.theme?.mode &&
              (resolvedUI.theme.mode !== defaultsUI?.theme?.mode ||
                cached.theme?.mode)
                ? resolvedUI.theme.mode
                : undefined;
            const colorDiffers =
              resolvedUI.theme?.builtin_type !==
                defaultsUI?.theme?.builtin_type ||
              resolvedUI.theme?.color_primary !==
                defaultsUI?.theme?.color_primary;
            const nextBuiltin =
              resolvedUI.theme?.builtin_type &&
              (colorDiffers || cached.theme?.builtin_type)
                ? resolvedUI.theme.builtin_type
                : undefined;
            const nextColor =
              resolvedUI.theme?.color_primary &&
              (colorDiffers || cached.theme?.color_primary)
                ? resolvedUI.theme.color_primary
                : undefined;
            if (nextLayout || nextMode || nextBuiltin || nextColor) {
              writeTailLoginPagePreferences({
                ...(nextLayout ? { app: { auth_page_layout: nextLayout } } : {}),
                ...(nextMode || nextBuiltin || nextColor
                  ? {
                      theme: {
                        ...(nextMode ? { mode: nextMode } : {}),
                        ...(nextBuiltin ? { builtin_type: nextBuiltin } : {}),
                        ...(nextColor ? { color_primary: nextColor } : {}),
                      },
                    }
                  : {}),
              });
            }
          }
        }
        current();
        if (
          options?.promptForEmail !== false &&
          properties.email_enabled &&
          !status.email_onboarding_hidden &&
          !info.email &&
          !info.metadata?.email_binding_skipped &&
          info.permission.profile_actions?.includes("bind_email")
        ) {
          gate = "email";
        }
        const effectiveLanguage = info.metadata?.language || langResult.value;
        if (effectiveLanguage === "zh-CN" || effectiveLanguage === "en-US") {
          await i18n.changeLanguage(effectiveLanguage.split("-")[0]);
          current();
          writeTailLoginPagePreferences({ language: effectiveLanguage });
        }
        const effectiveTimezone = info.metadata?.timezone || tzResult.value;
        setAdminTimezone(effectiveTimezone || "local");
        if (isValidTimezone(effectiveTimezone)) {
          writeTailLoginPagePreferences({ timezone: effectiveTimezone });
        }
        setUser(info);
        home = destination(
          info.permission,
          consumeReturn(sessionStorage, info.id, redirect),
        );
      } else setUser(null);
      setStep(gate);
      if (gate)
        return (
          stepPaths[gate] +
          (redirect ? "?" + new URLSearchParams({ redirect }) : "")
        );
      return home!;
    },
    [refreshOptions],
  );
  const continueLogin = useCallback(
    async (redirect?: string | null) =>
      resolveSession(redirect, { fresh: true }),
    [resolveSession],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRestoreFailed(false);
    clearLegacyLoginCredentials();
    const catalogReady = loadCatalogMessages().catch(() => {});
    const applyAnonymousDefaults = async (properties: PublicOptions) => {
      if (!active) return;
      const cached = readTailLoginPagePreferences();
      const enabledTags = (
        properties.locales?.filter((item) => item.enabled && item.tag) ?? [
          { tag: "zh-CN" },
          { tag: "en-US" },
        ]
      ).map((item) => item.tag);
      const fallbackTag = properties.default_locale || "zh-CN";
      const legacyAnon = localStorage.getItem("tail-react:anonymous-language");
      const cachedLang =
        cached.language ??
        (legacyAnon === "zh"
          ? "zh-CN"
          : legacyAnon === "en"
            ? "en-US"
            : undefined);
      const selectedTag =
        cachedLang && enabledTags.includes(cachedLang)
          ? cachedLang
          : resolveTailBrowserLocaleTag(enabledTags, fallbackTag);
      const selectedKey = selectedTag.split("-")[0];
      if (selectedKey === "en" || selectedKey === "zh") {
        await i18n.changeLanguage(selectedKey);
      }
      setAdminTimezone(
        cached.timezone ||
          localStorage.getItem("tail-react:anonymous-timezone") ||
          "local",
      );
    };
    (async () => {
      const publicEmailLink =
        typeof window !== "undefined" &&
        (window.location.pathname === "/auth/unbind-email" ||
          window.location.pathname === "/auth/recover-email");
      if (!publicEmailLink && getRefreshToken()) {
        await refreshSession();
        if (active)
          await resolveSession(undefined, {
            promptForEmail:
              typeof window !== "undefined" &&
              window.location.pathname === stepPaths.email,
          });
      } else {
        const properties = await refreshOptions();
        await applyAnonymousDefaults(properties);
      }
    })()
      .catch((error) => {
        if (active) {
          if (
            getRefreshToken() &&
            (!(error instanceof ApiError) || error.status !== 401)
          ) {
            setRestoreFailed(true);
            return;
          }
          clearSession();
          void refreshOptions()
            .then((properties) => applyAnonymousDefaults(properties))
            .catch(() => {});
        }
      })
      .finally(async () => {
        await catalogReady;
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, resolveSession, refreshOptions]);

  const signIn = useCallback(
    async (values: Parameters<typeof login>[0], redirect?: string | null) => {
      ++epoch.current;
      clearUserInfoCache();
      setSignedOut(false);
      await login(values);
      return resolveSession(redirect);
    },
    [resolveSession],
  );

  const savePreferences = useCallback(
    (patch: PreferencePatch) => {
      if (!user?.ui_preferences?.tail_pc)
        return Promise.reject(new Error(i18n.t("tailPreferences.unavailable")));
      if (patch === null) {
        clearTailLoginPageUIPreferences();
        localStorage.removeItem("tail-react:anonymous-theme");
        localStorage.removeItem("auth-panel-position");
      } else {
        const nextLayout = patch.app?.auth_page_layout;
        const nextMode = patch.theme?.mode;
        const nextBuiltin = patch.theme?.builtin_type;
        const nextColor = patch.theme?.color_primary;
        if (
          typeof nextLayout === "string" ||
          typeof nextMode === "string" ||
          typeof nextBuiltin === "string" ||
          typeof nextColor === "string"
        ) {
          writeTailLoginPagePreferences({
            ...(nextLayout === "panel-left" ||
            nextLayout === "panel-center" ||
            nextLayout === "panel-right"
              ? { app: { auth_page_layout: nextLayout } }
              : {}),
            ...(nextMode === "auto" ||
            nextMode === "dark" ||
            nextMode === "light" ||
            typeof nextBuiltin === "string" ||
            typeof nextColor === "string"
              ? {
                  theme: {
                    ...(nextMode === "auto" ||
                    nextMode === "dark" ||
                    nextMode === "light"
                      ? { mode: nextMode }
                      : {}),
                    ...(typeof nextBuiltin === "string"
                      ? { builtin_type: nextBuiltin }
                      : {}),
                    ...(typeof nextColor === "string"
                      ? { color_primary: nextColor }
                      : {}),
                  },
                }
              : {}),
          });
        }
      }
      const owner = epoch.current;
      const job = writeQueue.current
        .catch(() => {})
        .then(async () => {
          if (owner !== epoch.current)
            throw new DOMException("Session changed", "AbortError");
          const saved = await patchPreferences(patch);
          if (owner === epoch.current)
            setUser((current) =>
              current?.id === user.id
                ? { ...current, ui_preferences: saved.ui_preferences }
                : current,
            );
        });
      writeQueue.current = job;
      return job;
    },
    [user],
  );
  const settings = user?.ui_preferences?.tail_pc;
  useEffect(() => {
    const cached = readTailLoginPagePreferences();
    const anon =
      cached.theme?.mode ?? localStorage.getItem("tail-react:anonymous-theme");
    const mode =
      settings?.theme.mode ??
      (anon === "light" || anon === "dark" || anon === "auto"
        ? anon
        : options?.ui_preferences?.tail_pc?.theme.mode);
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      if (!mode) return;
      setTheme(mode === "auto" ? (system.matches ? "dark" : "light") : mode);
    };
    apply();
    if (settings) {
      setThemeColor(settings.theme.builtin_type, settings.theme.color_primary);
      const savedPosition = authLayoutToPosition(
        settings.app?.auth_page_layout,
      );
      if (savedPosition)
        localStorage.setItem("auth-panel-position", savedPosition);
      setDefaultPageSize(settings.custom.default_table_size);
      const root = document.documentElement;
      root.style.setProperty("--tail-radius", settings.theme.radius + "rem");
      root.dataset.tailPreferences = "true";
      root.style.fontSize = settings.theme.font_size + "px";
      root.classList.toggle("grayscale-mode", Boolean(settings.app?.color_gray_mode));
      root.classList.toggle("invert-mode", Boolean(settings.app?.color_weak_mode));
    } else if (cached.theme?.builtin_type || cached.theme?.color_primary) {
      setThemeColor(
        cached.theme.builtin_type ??
          options?.ui_preferences?.tail_pc?.theme.builtin_type ??
          "default",
        cached.theme.color_primary ??
          options?.ui_preferences?.tail_pc?.theme.color_primary,
      );
    } else if (options?.ui_preferences?.tail_pc?.theme) {
      setThemeColor(
        options.ui_preferences.tail_pc.theme.builtin_type,
        options.ui_preferences.tail_pc.theme.color_primary,
      );
    }
    if (mode === "auto") system.addEventListener("change", apply);
    return () => {
      system.removeEventListener("change", apply);
      if (settings) {
        const root = document.documentElement;
        delete root.dataset.tailPreferences;
        root.style.removeProperty("--tail-radius");
        root.style.removeProperty("font-size");
        root.classList.remove("grayscale-mode", "invert-mode");
      }
    };
  }, [
    settings,
    options?.ui_preferences?.tail_pc?.theme,
    setTheme,
    setThemeColor,
  ]);
  const signOut = useCallback(async (preserveReturn = true) => {
    ++epoch.current;
    clearUserInfoCache();
    setSignedOut(true);
    if (preserveReturn && user)
      rememberReturn(
        sessionStorage,
        user.id,
        location.pathname + location.search + location.hash,
        user.permission,
      );
    try {
      await logoutApi();
    } finally {
      setUser(null);
      setStep(undefined);
      setRequirements(undefined);
    }
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      restoreFailed,
      signedOut,
      retryRestore: () => setAttempt((n) => n + 1),
      user,
      step,
      requirements,
      options,
      msgBroadcastExpiryDays: resolveMsgBroadcastExpiryDays(options),
      refreshOptions,
      continueLogin,
      login: signIn,
      logout: signOut,
      reloadUser,
      savePreferences,
      canMenu: (path) => !!user && canVisit(user.permission, path),
      canButton: (code) => {
        const parts = code
          .replace("system.user.group", "system.user-group")
          .split(".");
        const operation = parts.pop() ?? "";
        const control =
          ({ read: "query", update: "edit" } as Record<string, string>)[
            operation
          ] ?? operation;
        return Boolean(
          user?.permission.btns.includes(
            `admin:btn:${parts.join(":")}:${control}`,
          ) || user?.permission.btns.includes(code),
        );
      },
    }),
    [
      loading,
      restoreFailed,
      signedOut,
      user,
      step,
      requirements,
      options,
      refreshOptions,
      continueLogin,
      signIn,
      signOut,
      reloadUser,
      savePreferences,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
