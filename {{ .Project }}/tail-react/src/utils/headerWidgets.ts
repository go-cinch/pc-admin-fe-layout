import type { TailPreferences } from "../api/preferences";
export const widgetFields = {
  globalSearch: "global_search_button_position",
  preferences: "preferences_button_position",
  themeToggle: "theme_toggle_button_position",
  languageToggle: "language_toggle_button_position",
  timezone: "timezone_button_position",
  fullscreen: "fullscreen_button_position",
  refresh: "refresh_button_position",
  notification: "notification_button_position",
  lockScreenBtn: "lock_screen_button_position",
  logoutBtn: "logout_button_position",
} as const;
export type Widget = keyof typeof widgetFields;
export const widgetLabels: Record<Widget, string> = {
  globalSearch: "header.search",
  preferences: "tailPreferences.title",
  themeToggle: "authControls.theme",
  languageToggle: "header.language",
  timezone: "header.chooseTimezone",
  fullscreen: "header.fullscreen",
  refresh: "common.refresh",
  notification: "msg.inbox",
  lockScreenBtn: "header.lock",
  logoutBtn: "auth.logout",
};
export function widgetOrder(prefs?: TailPreferences): Widget[] {
  const known = Object.keys(widgetFields) as Widget[];
  const result = [...new Set([...(prefs?.widget.order ?? []), ...known])];
  return result.filter((key): key is Widget =>
    Object.hasOwn(widgetFields, key),
  );
}
export function widgetPosition(
  prefs: TailPreferences | undefined,
  id: Widget,
): string {
  if (id === "preferences")
    return prefs?.app.preferences_button_position ?? "auto";
  const value = prefs?.widget[widgetFields[id]];
  return typeof value === "string"
    ? value
    : id === "refresh"
      ? "none"
      : id === "logoutBtn"
        ? "user-dropdown"
        : "header";
}
