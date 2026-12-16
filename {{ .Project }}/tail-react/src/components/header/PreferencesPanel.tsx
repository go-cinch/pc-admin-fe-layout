import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  widgetFields,
  widgetOrder,
  widgetPosition,
  widgetLabels,
  type Widget,
} from "@/utils/headerWidgets";
import LanguageControl from "@/components/common/LanguageControl";
import TimezoneControl from "@/components/common/TimezoneControl";
import type { PreferencePatch } from "@/api/preferences";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { TAIL_THEME_PRESETS } from "@/utils/themeColors";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Switch from "@/components/form/switch/Switch";
import { AdminDrawer } from "@/pages/System/admin-ui";
import SimpleSelect from "@/pages/System/SimpleSelect";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, InfoIcon, MoonStarIcon, PaletteIcon, PinIcon, PinOffIcon, RotateCwIcon, SunIcon, SunMoonIcon } from "@/icons";
import { layoutModes } from "@/layout/layoutModes";
import LayoutPreview from "./LayoutPreview";

type Tab = "appearance" | "layout" | "shortcuts" | "general" | "business";
const tabs: Tab[] = ["appearance", "layout", "shortcuts", "general", "business"];
const themeModes = [
  { mode: "light", Icon: SunIcon },
  { mode: "dark", Icon: MoonStarIcon },
  { mode: "auto", Icon: SunMoonIcon },
];
const toolbarButton = "grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800";

function preferenceOverrides(current: object, defaults?: object) {
  const defaultSections = defaults as Record<string, Record<string, unknown>> | undefined;
  return Object.fromEntries(Object.entries(current).flatMap(([section, values]) => {
    const properties = Object.entries(values).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(defaultSections?.[section]?.[key]),
    );
    return properties.length ? [[section, Object.fromEntries(properties)]] : [];
  }));
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-b border-gray-200 py-4 last:border-b-0 dark:border-gray-700">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}
function Field({
  label,
  value,
  commit,
  type = "text",
  disabled,
}: {
  label: string;
  value: string | number;
  commit: (next: string) => void;
  type?: "text" | "number";
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <label className="grid grid-cols-2 items-center gap-3 text-sm">
      <span>{label}</span>
      <Input
        aria-label={label}
        type={type}
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          if (draft !== String(value)) commit(draft);
        }}
      />
    </label>
  );
}
function Choice({
  value,
  active,
  select,
  preview,
}: {
  value: string;
  active: boolean;
  select: () => void;
  preview?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-state={active ? "on" : "off"}
      onClick={select}
      className="grid justify-items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 dark:border-gray-700 dark:aria-pressed:bg-brand-500/15 dark:aria-pressed:text-brand-300"
    >
      {preview}
      {value}
    </button>
  );
}
export default function PreferencesPanel({
  open,
  close,
}: {
  open: boolean;
  close: () => void;
}) {
  const auth = useAuth(),
    { colorPreset, colorPrimary, setThemeColor } = useTheme(),
    navigate = useNavigate(),
    { t } = useTranslation();
  const pref = auth.user?.ui_preferences?.tail_pc;
  const customColorRef = useRef<HTMLInputElement>(null);
  const colorSaveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(colorSaveTimer.current), []);
  const [tab, setTab] = useState<Tab>("appearance");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const stickyTabs = pref?.app.enable_sticky_preferences_navigation_bar !== false;
  const copyEnabled = pref?.app.enable_copy_preferences !== false;
  const overrides = pref ? preferenceOverrides(pref, auth.options?.ui_preferences?.tail_pc) : undefined;
  const hasOverrides = !!overrides && Object.keys(overrides).length > 0;
  const fullContent = pref?.app.layout === "full-content";
  const sidebarUnavailable = fullContent || pref?.app.layout === "header-nav";
  const horizontalNavigation = ["header-nav", "mixed-nav", "header-mixed-nav"].includes(pref?.app.layout ?? "");
  const shortcutStates = pref?.shortcut_keys;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  useEffect(() => {
    if (!open) {
      setCopied(false);
      setManualCopy(false);
    }
  }, [open]);
  const save = async (patch: PreferencePatch) => {
    setBusy(true);
    setError("");
    try {
      await auth.savePreferences(patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setBusy(false);
    }
  };
  const put = (
    section: string,
    key: string,
    value: boolean | string | number,
  ) => void save({ [section]: { [key]: value } });
  const toggle = (
    label: string,
    checked: boolean,
    change: (next: boolean) => void,
    disabled = false,
  ) => (
    <Switch
      label={label}
      labelPlacement="before"
      ariaLabel={label}
      checked={checked}
      onChange={change}
      disabled={disabled}
    />
  );
  return (
    <AdminDrawer
      compact
      open={open}
      title={t("tailPreferences.title")}
      onClose={close}
      headerActions={
        <>
          <button
            type="button"
            className={`relative ${toolbarButton}`}
            aria-label={t("tailPreferences.reset")}
            title={t("tailPreferences.reset")}
            disabled={busy || !pref}
            onClick={() => void save(null)}
          >
            {hasOverrides && <span aria-hidden="true" className="absolute end-0.5 top-0.5 size-2 rounded-sm bg-brand-500" />}
            <RotateCwIcon aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            className={toolbarButton}
            aria-pressed={stickyTabs}
            aria-label={t("tailPreferences.pinTabs")}
            title={t("tailPreferences.pinTabs")}
            disabled={busy || !pref}
            onClick={() => put("app", "enable_sticky_preferences_navigation_bar", !stickyTabs)}
          >
            {stickyTabs ? <PinOffIcon aria-hidden="true" className="size-4" /> : <PinIcon aria-hidden="true" className="size-4" />}
          </button>
        </>
      }
      footer={
        <div className="grid w-full grid-cols-2 gap-2">
          {copyEnabled && (
            <Button
              type="button"
              size="sm"
              aria-label={t("tailPreferences.copy")}
              className="!rounded-md !px-2 !py-2"
              startIcon={<CopyIcon aria-hidden="true" className="size-3" />}
              disabled={busy || !hasOverrides}
              onClick={async () => {
                setCopied(false);
                try {
                  await navigator.clipboard.writeText(JSON.stringify(overrides, null, 2));
                  setManualCopy(false);
                  setCopied(true);
                } catch {
                  setManualCopy(true);
                }
              }}
            >
              <span role={copied ? "status" : undefined}>{t(copied ? "tailPreferences.copied" : "tailPreferences.copy")}</span>
            </Button>
          )}
          <button
            type="button"
            className="rounded-md px-2 py-2 text-sm font-medium hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800"
            disabled={busy}
            onClick={async () => {
              if (auth.user)
                sessionStorage.removeItem("tail-react:tabs:" + auth.user.id);
              try {
                await auth.logout();
              } finally {
                navigate("/auth/login", { replace: true });
              }
            }}
          >
            {t("tailPreferences.clearLogout")}
          </button>
        </div>
      }
    >
      <div
        className={
          stickyTabs
            ? "sticky top-0 z-20 -mx-5 -mt-5 mb-2 bg-white px-5 pt-5 pb-3 dark:bg-gray-900"
            : "mb-2"
        }
      >
        <div
          role="tablist"
          aria-label={t("tailPreferences.title")}
          className="no-scrollbar flex gap-1 overflow-x-auto rounded-lg bg-gray-100 p-1 dark:bg-gray-800"
        >
          {tabs.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={k === tab}
              onClick={() => setTab(k)}
              className="shrink-0 rounded-md px-2 py-1.5 text-xs whitespace-nowrap aria-selected:bg-brand-50 aria-selected:text-brand-600 dark:aria-selected:bg-brand-500/15 dark:aria-selected:text-brand-300"
            >
              {t("tailPreferences." + k)}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="my-3 text-sm text-error-600">
          {error}
        </p>
      )}
      {!pref ? (
        <p className="py-4 text-gray-500">{t("tailPreferences.unavailable")}</p>
      ) : (
        <div role="tabpanel" aria-busy={busy}>
          {tab === "appearance" && (
            <>
              <Section title={t("tailPreferences.theme")}>
                <div className="grid grid-cols-3 gap-2">
                  {themeModes.map(({ mode, Icon }) => (
                    <Choice
                      key={mode}
                      value={t("tailPreferences." + mode)}
                      active={pref.theme.mode === mode}
                      select={() => put("theme", "mode", mode)}
                      preview={<Icon aria-hidden="true" className="my-1 size-5" />}
                    />
                  ))}
                </div>
              </Section>
              <Section title={t("tailPreferences.themeColor")}>
                <div className="grid grid-cols-3 gap-2">
                  {TAIL_THEME_PRESETS.map((preset) => {
                    const active = colorPreset === preset.type;
                    return (
                      <button
                        key={preset.type}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setThemeColor(preset.type, preset.color);
                          void save({
                            theme: {
                              builtin_type: preset.type,
                              color_primary: preset.color,
                            },
                          });
                        }}
                        className={`flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2.5 text-xs transition-colors ${
                          active
                            ? "border-brand-500 bg-brand-50 font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                            : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        }`}
                      >
                        <span
                          style={{ backgroundColor: preset.color }}
                          className="flex size-5 items-center justify-center rounded-md shadow-xs"
                        >
                          {active && (
                            <svg
                              aria-hidden="true"
                              className="size-3.5 text-white"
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
                        <span className="truncate">
                          {t(`tailPreferences.colors.${preset.type}`)}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={colorPreset === "custom"}
                    onClick={() => customColorRef.current?.click()}
                    className={`relative flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2.5 text-xs transition-colors ${
                      colorPreset === "custom"
                        ? "border-brand-500 bg-brand-50 font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    }`}
                  >
                    <span className="relative flex size-5 items-center justify-center rounded-md">
                      {colorPreset === "custom" ? (
                        <span
                          style={{ backgroundColor: colorPrimary }}
                          className="size-5 rounded-md shadow-xs"
                        />
                      ) : (
                        <PaletteIcon aria-hidden="true" className="size-5 opacity-75" />
                      )}
                      <input
                        ref={customColorRef}
                        type="color"
                        aria-label={t("tailPreferences.colors.custom")}
                        value={colorPrimary}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const nextHex = e.target.value;
                          setThemeColor("custom", nextHex);
                          window.clearTimeout(colorSaveTimer.current);
                          colorSaveTimer.current = window.setTimeout(() => {
                            void save({
                              theme: {
                                builtin_type: "custom",
                                color_primary: nextHex,
                              },
                            });
                          }, 300);
                        }}
                        className="sr-only"
                      />
                    </span>
                    <span className="truncate">
                      {t("tailPreferences.colors.custom")}
                    </span>
                  </button>
                </div>
              </Section>
              <Section title={t("tailPreferences.radius")}>
                <div className="flex flex-wrap gap-2">
                  {["0", "0.25", "0.5", "0.75", "1"].map((r) => (
                    <Choice
                      key={r}
                      value={r}
                      active={pref.theme.radius === r}
                      select={() => put("theme", "radius", r)}
                    />
                  ))}
                </div>
              </Section>
              <Section title={t("tailPreferences.typography")}>
                <Field
                  type="number"
                  label={t("tailPreferences.fontSize")}
                  value={pref.theme.font_size}
                  commit={(s) => put("theme", "font_size", Number(s))}
                />
              </Section>
              <Section title={t("tailPreferences.colorMode")}>
                {toggle(
                  t("tailPreferences.colorWeakMode"),
                  Boolean(pref.app.color_weak_mode),
                  (v) => put("app", "color_weak_mode", v),
                )}
                {toggle(
                  t("tailPreferences.colorGrayMode"),
                  Boolean(pref.app.color_gray_mode),
                  (v) => put("app", "color_gray_mode", v),
                )}
              </Section>
            </>
          )}
          {tab === "layout" && (
            <>
              <Section title={t("tailPreferences.layout")}>
                <div className="grid grid-cols-3 gap-3">
                  {layoutModes.map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      data-layout-choice={mode}
                      title={t(`tailPreferences.layoutTips.${mode}`)}
                      aria-pressed={pref.app.layout === mode}
                      className="grid min-w-0 content-start justify-items-center gap-1.5 rounded-md border border-transparent p-1 text-center text-xs aria-pressed:border-brand-500 aria-pressed:text-brand-700 hover:bg-gray-100 dark:aria-pressed:text-brand-300 dark:hover:bg-gray-800"
                      onClick={() => {
                        if (pref.app.layout !== mode) put("app", "layout", mode);
                      }}
                    >
                      <LayoutPreview mode={mode} />
                      <span className="inline-flex items-center justify-center gap-1">
                        {t(`tailPreferences.${mode}`)}
                        <InfoIcon aria-hidden="true" className="size-3 shrink-0" />
                      </span>
                    </button>
                  ))}
                </div>
              </Section>
              <Section title={t("tailPreferences.sidebar")}>
                {toggle(t("tailPreferences.showSidebar"), pref.sidebar.enable, (v) => put("sidebar", "enable", v), sidebarUnavailable)}
                <Field
                  type="number"
                  label={t("tailPreferences.sidebarWidth")}
                  value={pref.sidebar.width}
                  commit={(value) => put("sidebar", "width", Number(value))}
                  disabled={sidebarUnavailable}
                />
                {toggle(t("tailPreferences.autoActivateChild"), pref.sidebar.auto_activate_child === true, (v) => put("sidebar", "auto_activate_child", v), sidebarUnavailable)}
                {toggle(t("tailPreferences.collapseControl"), pref.sidebar.collapsed_button !== false, (v) => put("sidebar", "collapsed_button", v), sidebarUnavailable)}
                {toggle(t("tailPreferences.pinControl"), pref.sidebar.fixed_button !== false, (v) => put("sidebar", "fixed_button", v), sidebarUnavailable)}
              </Section>
              <Section title={t("tailPreferences.header")}>
                {toggle(t("tailPreferences.showHeader"), pref.header.enable, (v) => put("header", "enable", v), fullContent)}
                {horizontalNavigation && (
                  <div className="grid grid-cols-2 items-center gap-3 text-sm">
                    <span>{t("tailPreferences.menuAlignment")}</span>
                    <SimpleSelect
                      compact
                      ariaLabel={t("tailPreferences.menuAlignment")}
                      value={pref.header.menu_align ?? "start"}
                      onChange={(value) => put("header", "menu_align", String(value))}
                      options={[
                        { value: "start", label: t("authControls.alignStart") },
                        { value: "center", label: t("authControls.alignCenter") },
                        { value: "end", label: t("authControls.alignEnd") },
                      ]}
                    />
                  </div>
                )}
                {pref.app.layout === "mixed-nav" && toggle(t("tailPreferences.splitNavigation"), pref.navigation?.split !== false, (v) => put("navigation", "split", v))}
              </Section>
              <Section title={t("tailPreferences.tabs")}>
                {toggle(t("tailPreferences.showTabs"), pref.tabbar.enable, (v) => put("tabbar", "enable", v))}
                {toggle(t("tailPreferences.tabIcons"), pref.tabbar.show_icon !== false, (v) => put("tabbar", "show_icon", v))}
                {toggle(t("tailPreferences.tabMore"), pref.tabbar.show_more !== false, (v) => put("tabbar", "show_more", v))}
                {toggle(t("tailPreferences.tabMaximize"), pref.tabbar.show_maximize !== false, (v) => put("tabbar", "show_maximize", v))}
                {toggle(
                  t("tailPreferences.persistTabs"),
                  pref.tabbar.persist,
                  (v) => put("tabbar", "persist", v),
                )}
              </Section>
              <Section title={t("tailPreferences.footer")}>
                {toggle(
                  t("tailPreferences.showFooter"),
                  pref.footer.enable,
                  (v) => put("footer", "enable", v),
                )}
                {toggle(t("tailPreferences.fixedFooter"), pref.footer.fixed, (v) => put("footer", "fixed", v), !pref.footer.enable)}
              </Section>
              <Section title={t("settings.copyright")}>
                {toggle(
                  t("tailPreferences.enableCopyright"),
                  pref.copyright.enable,
                  (v) => put("copyright", "enable", v),
                )}
                {(
                  [
                    "company_name",
                    "company_site_link",
                    "date",
                    "icp",
                    "icp_link",
                  ] as const
                ).map((key) => (
                  <Field
                    key={key}
                    label={t("tailPreferences." + key)}
                    value={pref.copyright[key]}
                    commit={(s) => put("copyright", key, s)}
                  />
                ))}
              </Section>
            </>
          )}
          {tab === "shortcuts" && (
            <Section title={t("tailPreferences.globalShortcuts")}>
              {toggle(t("tailPreferences.shortcuts"), shortcutStates?.enable !== false, (value) => put("shortcut_keys", "enable", value))}
              {([
                ["global_search", "header.search", isMac ? "⌘ K" : "Ctrl K"],
                ["global_lock_screen", "header.lock", isMac ? "⌥ L" : "Alt L"],
                ["global_logout", "auth.logout", isMac ? "⌥ Q" : "Alt Q"],
              ] as const).map(([key, label, shortcut]) => (
                <div key={key} className="flex items-center gap-2">
                  <kbd className="min-w-11 text-xs whitespace-nowrap text-gray-500 dark:text-gray-400">{shortcut}</kbd>
                  <div className="flex-1">
                    {toggle(t(label), shortcutStates?.[key] !== false, (value) => put("shortcut_keys", key, value), shortcutStates?.enable === false)}
                  </div>
                </div>
              ))}
            </Section>
          )}
          {tab === "general" && (
            <>
              <Section title={t("tailPreferences.general")}>
                <div className="grid gap-2.5">
                  <LanguageControl
                    authenticated
                    caption
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800/70"
                  />
                  <TimezoneControl authenticated settingsEntry />
                </div>
              </Section>
              <Section title={t("tailPreferences.widgets")}>
                {widgetOrder(pref).map((id, index, order) => {
                  const positions =
                    id === "preferences"
                      ? ["auto", "header", "user-dropdown", "fixed", "none"]
                      : ["header", "user-dropdown", "none"];
                  const position = widgetPosition(pref, id);
                  function move(direction: number) {
                    const next: Widget[] = [...order],
                      target = index + direction;
                    if (target < 0 || target >= order.length) return;
                    [next[index], next[target]] = [next[target], next[index]];
                    void save({ widget: { order: next } });
                  }
                  const name = t(widgetLabels[id]);
                  return (
                    <div
                      key={id}
                      data-widget-setting={id}
                      className="flex flex-wrap items-center gap-2 text-sm"
                    >
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                        <span className="truncate">{name}</span>
                        <SimpleSelect
                          compact
                          className="w-36 shrink-0"
                          ariaLabel={name}
                          value={position}
                          onChange={(value) =>
                            put(
                              id === "preferences" ? "app" : "widget",
                              widgetFields[id],
                              String(value),
                            )
                          }
                          options={positions.map((value) => ({
                            value,
                            label: t("tailPreferences." + value),
                          }))}
                        />
                      </div>
                      <button
                        type="button"
                        className="px-2 py-1 disabled:opacity-40"
                        disabled={busy || index === 0}
                        aria-label={t("tailPreferences.moveUp", { name })}
                        onClick={() => move(-1)}
                      >
                        <ArrowUpIcon aria-hidden="true" className="size-4" />
                      </button>
                      <button
                        type="button"
                        className="px-2 py-1 disabled:opacity-40"
                        disabled={busy || index === order.length - 1}
                        aria-label={t("tailPreferences.moveDown", { name })}
                        onClick={() => move(1)}
                      >
                        <ArrowDownIcon aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </Section>
            </>
          )}
          {tab === "business" && (
            <Section title={t("tailPreferences.business")}>
              <Field
                type="number"
                label={t("settings.defaultTableSize")}
                value={pref.custom.default_table_size}
                commit={(v) => put("custom", "default_table_size", Number(v))}
              />
              {toggle(
                t("tailPreferences.formFullscreen"),
                pref.custom.enable_form_fullscreen,
                (v) => put("custom", "enable_form_fullscreen", v),
              )}
            </Section>
          )}
        </div>
      )}
      {manualCopy && copyEnabled && (
        <textarea aria-label={t("tailPreferences.copy")} readOnly rows={5} className="mt-3 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-xs text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90" value={JSON.stringify(overrides, null, 2)} />
      )}
    </AdminDrawer>
  );
}
