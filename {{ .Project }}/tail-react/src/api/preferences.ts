import { clearUserInfoCache } from "./auth";
import { jsonRequest } from "./client";

export const preferenceClient = "tail_pc";
export type ThemeMode = "auto" | "dark" | "light";
export type PreferenceValue = string | boolean | number | string[];
export type PreferencePatch = Record<
  string,
  Record<string, PreferenceValue | null> | null
> | null;
export interface TailPreferences {
  app: {
    layout: string;
    auth_page_layout: string;
    preferences_button_position: string;
    content_compact: string;
    color_gray_mode: boolean;
    color_weak_mode: boolean;
    watermark: boolean;
    watermark_content: string;
    enable_sticky_preferences_navigation_bar?: boolean;
    enable_copy_preferences?: boolean;
  };
  theme: {
    mode: ThemeMode;
    radius: string;
    font_size: number;
    builtin_type: string;
    color_primary: string;
  };
  custom: { enable_form_fullscreen: boolean; default_table_size: number };
  footer: { enable: boolean; fixed: boolean };
  header: { enable: boolean; mode: string; menu_align?: string };
  copyright: {
    enable: boolean;
    date: string;
    company_name: string;
    company_site_link: string;
    icp: string;
    icp_link: string;
  };
  sidebar: {
    enable: boolean;
    hidden: boolean;
    width: number;
    collapsed: boolean;
    collapse_width?: number;
    collapsed_button?: boolean;
    expand_on_hover?: boolean;
    fixed_button?: boolean;
    auto_activate_child?: boolean;
    extra_collapse?: boolean;
  };
  navigation?: { split?: boolean };
  tabbar: {
    enable: boolean;
    persist: boolean;
    max_count: number;
    show_icon?: boolean;
    show_more?: boolean;
    show_refresh?: boolean;
    show_maximize?: boolean;
  };
  widget: Record<string, string | string[]> & { order: string[] };
  shortcut_keys?: {
    enable: boolean;
    global_search: boolean;
    global_lock_screen: boolean;
    global_logout: boolean;
  };
}
export interface PreferenceResponse {
  ui_preferences: { tail_pc: TailPreferences };
}
export async function patchPreferences(patch: PreferencePatch) {
  const response = await jsonRequest<PreferenceResponse>("/info", "PATCH", {
    metadata: { ui_preferences: { [preferenceClient]: patch } },
  });
  clearUserInfoCache();
  return response;
}
