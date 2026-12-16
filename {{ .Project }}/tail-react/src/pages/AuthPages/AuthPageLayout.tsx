import {
  authLayoutToPosition,
  markAnonymousAuthLayout,
  markAnonymousTheme,
  markAnonymousThemeColor,
  positionToAuthLayout,
  readTailLoginPagePreferences,
  writeTailLoginPagePreferences,
  type AuthPanelPosition,
} from "@/utils/pendingTheme";
import { QUICK_COLOR_PRESETS } from "@/utils/themeColors";
import { useAuth } from "@/context/AuthContext";
import TimezoneControl from "@/components/common/TimezoneControl";
import TintedLogo from "@/components/common/TintedLogo";
import GridShape from "@/components/common/GridShape";
import LanguageControl from "@/components/common/LanguageControl";
import { useTheme } from "@/context/ThemeContext";
import {
  MoonIcon,
  PaletteIcon,
  PanelCenterIcon,
  PanelLeftIcon,
  SunIcon,
} from "@/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Copyright } from "@/context/CopyrightContext";

type PanelPosition = AuthPanelPosition;
const panelPositions = [
  { value: "start", label: "authControls.alignStart", Icon: PanelLeftIcon },
  { value: "center", label: "authControls.alignCenter", Icon: PanelCenterIcon },
  { value: "end", label: "authControls.alignEnd", Icon: PanelLeftIcon },
] as const;

export default function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const { theme, toggleTheme, colorPreset, setThemeColor } = useTheme();
  const userPosition = authLayoutToPosition(
    auth.user?.ui_preferences?.tail_pc?.app?.auth_page_layout,
  );
  const defaultPosition = authLayoutToPosition(
    auth.options?.ui_preferences?.tail_pc?.app?.auth_page_layout,
  );
  const [position, setPosition] = useState<PanelPosition>(() => {
    const cached = authLayoutToPosition(
      readTailLoginPagePreferences().app?.auth_page_layout,
    );
    if (cached) return cached;
    const saved = localStorage.getItem("auth-panel-position");
    if (saved === "start" || saved === "center" || saved === "end")
      return saved;
    return userPosition ?? defaultPosition ?? "end";
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const panelMenu = useRef<HTMLDetailsElement>(null);
  const CurrentPanelIcon =
    position === "center" ? PanelCenterIcon : PanelLeftIcon;

  useEffect(() => {
    if (userPosition) {
      setPosition(userPosition);
      return;
    }
    const cached = authLayoutToPosition(
      readTailLoginPagePreferences().app?.auth_page_layout,
    );
    if (cached) {
      setPosition(cached);
    } else if (defaultPosition) {
      setPosition(defaultPosition);
    }
  }, [userPosition, defaultPosition]);

  const handleSelectColor = (presetType: string, colorHex: string) => {
    setThemeColor(presetType, colorHex);
    writeTailLoginPagePreferences({
      theme: { builtin_type: presetType, color_primary: colorHex },
    });
    if (auth.user?.ui_preferences?.tail_pc) {
      void auth
        .savePreferences({
          theme: { builtin_type: presetType, color_primary: colorHex },
        })
        .catch(() => {});
    } else {
      markAnonymousThemeColor(sessionStorage, presetType, colorHex);
    }
  };

  const controlClass =
    "flex size-8 items-center justify-center rounded-md text-gray-600 transition hover:bg-gray-100 hover:text-brand-500 dark:text-gray-300 dark:hover:bg-gray-700";

  return (
    <div className="relative z-1 min-h-screen auth-surface bg-white p-6 sm:p-0 dark:bg-gray-900">
      <Link
        className={`fixed start-4 top-4 z-50 flex items-center gap-2 text-gray-900 dark:text-white ${position === "end" ? "lg:text-white" : ""}`}
        to="/auth/login"
      >
        <TintedLogo className="size-10 shrink-0" />
        <span className="text-base font-semibold min-[360px]:hidden">
          Go Cinch
        </span>
        <span className="hidden text-lg font-semibold min-[360px]:inline lg:hidden">
          Go Cinch Admin
        </span>
        <span className="hidden text-xl font-semibold lg:inline">
          {t("app.name")}
        </span>
      </Link>
      <div className="fixed end-2 top-4 z-50 flex items-center rounded-lg bg-white px-3 py-1 shadow-theme-xs dark:bg-gray-800">
        <div
          className="group relative flex items-center overflow-hidden"
          onMouseLeave={() => setPaletteOpen(false)}
        >
          <div
            className={`flex items-center overflow-hidden transition-all duration-300 ease-out ${
              paletteOpen
                ? "w-64 opacity-100"
                : "w-0 opacity-0 md:group-hover:w-64 md:group-hover:opacity-100"
            }`}
          >
            {QUICK_COLOR_PRESETS.map((preset) => {
              const active = colorPreset === preset.type;
              return (
                <button
                  key={preset.type}
                  type="button"
                  aria-label={t(`tailPreferences.colors.${preset.type}`)}
                  aria-pressed={active}
                  title={t(`tailPreferences.colors.${preset.type}`)}
                  onClick={() => handleSelectColor(preset.type, preset.color)}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <span
                    style={{ backgroundColor: preset.color }}
                    className="relative flex size-4.5 items-center justify-center rounded-full transition-transform hover:scale-110"
                  >
                    {active && (
                      <svg
                        aria-hidden="true"
                        className="size-3 text-white"
                        viewBox="0 0 15 15"
                      >
                        <path
                          clipRule="evenodd"
                          d="M11.467 3.727c.289.189.37.576.181.865l-4.25 6.5a.625.625 0 0 1-.944.12l-2.75-2.5a.625.625 0 0 1 .841-.925l2.208 2.007l3.849-5.886a.625.625 0 0 1 .865-.181"
                          fill="currentColor"
                          fillRule="evenodd"
                        />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            aria-label={t("authControls.color")}
            aria-expanded={paletteOpen}
            className={controlClass}
            onClick={() => setPaletteOpen((prev) => !prev)}
            title={t("authControls.color")}
            type="button"
          >
            <PaletteIcon aria-hidden="true" className="size-4 text-brand-500" />
          </button>
        </div>
        <details
          className="relative hidden md:block"
          ref={panelMenu}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              event.currentTarget.open = false;
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && panelMenu.current?.open) {
              panelMenu.current.open = false;
              panelMenu.current.querySelector("summary")?.focus();
            }
          }}
        >
          <summary
            aria-label={t("authControls.position")}
            className={`${controlClass} cursor-pointer list-none`}
            role="button"
          >
            <CurrentPanelIcon
              aria-hidden="true"
              className={`size-4 ${position === "end" ? "-scale-x-100" : ""}`}
            />
          </summary>
          <div className="absolute end-0 z-50 mt-2 grid min-w-36 rounded-lg border border-gray-200 bg-white p-1 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
            {panelPositions.map(({ value, label, Icon }) => (
              <button
                aria-pressed={position === value}
                className="flex items-center gap-2 rounded-md px-3 py-2 text-start text-sm text-gray-700 hover:bg-gray-100 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:text-gray-300 dark:hover:bg-gray-800 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-300"
                key={value}
                type="button"
                onClick={() => {
                  setPosition(value);
                  localStorage.setItem("auth-panel-position", value);
                  const layout = positionToAuthLayout(value);
                  writeTailLoginPagePreferences({
                    app: { auth_page_layout: layout },
                  });
                  if (auth.user?.ui_preferences?.tail_pc) {
                    void auth
                      .savePreferences({ app: { auth_page_layout: layout } })
                      .catch(() => {});
                  } else {
                    markAnonymousAuthLayout(sessionStorage, layout);
                  }
                  if (!panelMenu.current) return;
                  panelMenu.current.open = false;
                  panelMenu.current.querySelector("summary")?.focus();
                }}
              >
                <Icon
                  aria-hidden="true"
                  className={`size-4 ${value === "end" ? "-scale-x-100" : ""}`}
                />
                {t(label)}
              </button>
            ))}
          </div>
        </details>
        <LanguageControl className={controlClass} />
        <TimezoneControl className={controlClass} />
        <button
          aria-label={t("authControls.theme")}
          className={controlClass}
          onClick={() => {
            const next = theme === "dark" ? "light" : "dark";
            localStorage.setItem("tail-react:anonymous-theme", next);
            writeTailLoginPagePreferences({ theme: { mode: next } });
            if (auth.user?.ui_preferences?.tail_pc) {
              void auth.savePreferences({ theme: { mode: next } }).catch(() => {});
            } else {
              markAnonymousTheme(sessionStorage, next);
            }
            toggleTheme();
          }}
          title={t("authControls.theme")}
          type="button"
        >
          {theme === "dark" ? (
            <SunIcon aria-hidden="true" className="size-4" />
          ) : (
            <MoonIcon aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>
      <div
        className={`relative flex min-h-screen w-full flex-col justify-center lg:flex-row ${position === "end" ? "lg:flex-row-reverse" : ""} ${position === "center" ? "items-center" : ""}`}
      >
        <div
          className={`relative flex min-w-0 px-1 pt-14 pb-16 sm:px-8 lg:py-16 ${position === "center" ? "w-full md:w-2/3 md:rounded-lg md:shadow-theme-xl lg:w-1/2 xl:w-4/11" : "flex-1 lg:flex-none lg:basis-2/5"}`}
        >
          {children}
          <Copyright className="absolute inset-x-4 bottom-4 text-center text-xs text-gray-600 dark:text-gray-400 [&_a]:text-brand-600 dark:[&_a]:text-brand-400" />
        </div>
        {position !== "center" && (
          <div className="hidden min-w-0 flex-1 items-center overflow-hidden bg-brand-950 lg:grid dark:bg-white/5">
            <div className="relative z-1 flex items-center justify-center px-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
              >
                <GridShape />
              </div>
              <div className="flex max-w-xs flex-col items-center">
                <TintedLogo className="mb-4 size-12" />
                <p className="text-center text-gray-300 dark:text-white/60">
                  {t("app.tagline")}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
