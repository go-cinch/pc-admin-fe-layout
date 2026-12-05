import {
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
  clearAnonymousAuthLayout,
  clearAnonymousTheme,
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
  step?: Step;
  requirements?: Requirements;
  canButton: (code: string) => boolean;
  canMenu: (path: string) => boolean;
  continueLogin: (redirect?: string | null) => Promise<string>;
  login: (
    values: Parameters<typeof login>[0],
    redirect?: string | null,
  ) => Promise<string>;
  logout: () => Promise<void>;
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
  const { setTheme } = useTheme();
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
        setUser(null);
        setStep(undefined);
        setRequirements(undefined);
        setLoading(true);
        setAttempt((n) => n + 1);
      }),
    [],
  );
  const continueLogin = useCallback(
    async (redirect?: string | null) => {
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
        );
        current();
        if (!info.metadata?.language || !info.metadata?.timezone) {
          if (!info.metadata?.language)
            await jsonRequest("/info", "PATCH", {
              metadata: {
                language: i18n.language.startsWith("zh") ? "zh-CN" : "en-US",
              },
            });
          current();
          if (!info.metadata?.timezone)
            await jsonRequest("/info", "PATCH", {
              metadata: {
                timezone:
                  localStorage.getItem("tail-react:anonymous-timezone") ||
                  Intl.DateTimeFormat().resolvedOptions().timeZone ||
                  "UTC",
              },
            });
          current();
          info = await getUserInfo(
            properties.email_enabled,
            !!properties.ui_preferences?.tail_pc,
          );
        }
        if (info.ui_preferences?.tail_pc) {
          const mode = claimAnonymousTheme(sessionStorage, info.id);
          const authLayout = claimAnonymousAuthLayout(sessionStorage, info.id);
          if (mode || authLayout) {
            const saved = await patchPreferences({
              ...(mode ? { theme: { mode } } : {}),
              ...(authLayout ? { app: { auth_page_layout: authLayout } } : {}),
            });
            current();
            info = { ...info, ui_preferences: saved.ui_preferences };
            if (mode) clearAnonymousTheme(sessionStorage);
            if (authLayout) clearAnonymousAuthLayout(sessionStorage);
          }
          const savedPosition = authLayoutToPosition(
            info.ui_preferences?.tail_pc?.app?.auth_page_layout,
          );
          if (savedPosition)
            localStorage.setItem("auth-panel-position", savedPosition);
        }
        current();
        if (
          properties.email_enabled &&
          !status.email_onboarding_hidden &&
          !info.email &&
          !info.metadata?.email_binding_skipped &&
          info.permission.profile_actions?.includes("bind_email")
        ) {
          gate = "email";
        }
        if (
          info.metadata?.language === "zh-CN" ||
          info.metadata?.language === "en-US"
        ) {
          await i18n.changeLanguage(info.metadata.language.split("-")[0]);
          current();
        }
        setAdminTimezone(
          info.metadata?.timezone ||
            localStorage.getItem("tail-react:anonymous-timezone") ||
            "local",
        );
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRestoreFailed(false);
    clearLegacyLoginCredentials();
    const catalogReady = loadCatalogMessages().catch(() => {});
    (async () => {
      if (getRefreshToken()) {
        await refreshSession();
        if (active) await continueLogin();
      } else {
        const properties = await refreshOptions();
        if (active) {
          const anonymous = localStorage.getItem(
            "tail-react:anonymous-language",
          );
          const selected =
            anonymous ?? properties.default_locale?.split("-")[0];
          if (selected === "en" || selected === "zh")
            await i18n.changeLanguage(selected);
          setAdminTimezone(
            localStorage.getItem("tail-react:anonymous-timezone") || "local",
          );
        }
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
          void refreshOptions().catch(() => {});
        }
      })
      .finally(async () => {
        await catalogReady;
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt, continueLogin, refreshOptions]);

  const signIn = useCallback(
    async (values: Parameters<typeof login>[0], redirect?: string | null) => {
      ++epoch.current;
      setSignedOut(false);
      await login(values);
      return continueLogin(redirect);
    },
    [continueLogin],
  );

  const savePreferences = useCallback(
    (patch: PreferencePatch) => {
      if (!user?.ui_preferences?.tail_pc)
        return Promise.reject(new Error(i18n.t("tailPreferences.unavailable")));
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
    const anon = localStorage.getItem("tail-react:anonymous-theme");
    const mode =
      settings?.theme.mode ??
      (anon === "light" || anon === "dark"
        ? anon
        : options?.ui_preferences?.tail_pc?.theme.mode);
    if (!mode) return;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      setTheme(mode === "auto" ? (system.matches ? "dark" : "light") : mode);
    apply();
    if (settings) {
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
    }
    if (mode === "auto") system.addEventListener("change", apply);
    return () => {
      system.removeEventListener("change", apply);
      if (settings) {
        const root = document.documentElement;
        delete root.dataset.tailPreferences;
        root.style.removeProperty("--tail-radius");
        root.style.removeProperty("font-size");
      }
    };
  }, [settings, options?.ui_preferences?.tail_pc?.theme.mode, setTheme]);
  const signOut = useCallback(async () => {
    ++epoch.current;
    setSignedOut(true);
    if (user)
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
