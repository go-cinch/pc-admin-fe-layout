"use client";

import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { syncBrandFavicon } from "@/utils/tintedLogo";
import {
  applyTailThemeColor,
  readStoredThemeColor,
  type TailThemePresetType,
} from "@/utils/themeColors";

type Theme = "light" | "dark";

type ThemeContextType = {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (mode: Theme) => void;
  colorPreset: TailThemePresetType;
  colorPrimary: string;
  setThemeColor: (preset?: string | null, primary?: string | null) => void;
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "light";
    return localStorage.getItem("theme") === "dark" ? "dark" : "light";
  });
  const [colorState, setColorState] = useState<{
    preset: TailThemePresetType;
    color: string;
  }>(() => readStoredThemeColor());

  useEffect(() => {
    const stored = readStoredThemeColor();
    const applied = applyTailThemeColor(stored.preset, stored.color);
    setColorState((prev) =>
      prev.preset === applied.preset && prev.color === applied.color
        ? prev
        : applied,
    );
  }, []);

  useEffect(() => {
    localStorage.setItem("theme", theme);
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.setAttribute("data-color-scheme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      document.documentElement.setAttribute("data-color-scheme", "light");
    }
    applyTailThemeColor(colorState.preset, colorState.color, theme === "dark");
    void syncBrandFavicon();
  }, [theme, colorState.preset, colorState.color]);

  const toggleTheme = useCallback(() => {
    setTheme((prevTheme) => (prevTheme === "light" ? "dark" : "light"));
  }, []);

  const setThemeColor = useCallback(
    (preset?: string | null, primary?: string | null) => {
      const applied = applyTailThemeColor(preset, primary);
      setColorState((prev) =>
        prev.preset === applied.preset && prev.color === applied.color
          ? prev
          : applied,
      );
    },
    [],
  );

  const value = useMemo(
    () => ({
      theme,
      toggleTheme,
      setTheme,
      colorPreset: colorState.preset,
      colorPrimary: colorState.color,
      setThemeColor,
    }),
    [theme, toggleTheme, colorState.preset, colorState.color, setThemeColor],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
