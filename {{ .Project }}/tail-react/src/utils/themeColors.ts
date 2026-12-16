import { syncBrandFavicon } from "@/utils/tintedLogo";

export type TailThemePresetType =
  | "default"
  | "violet"
  | "sky-blue"
  | "deep-green"
  | "green"
  | "yellow"
  | "orange"
  | "rose"
  | "slate"
  | "custom";

export type BrandScale = {
  25: string;
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
};

export interface TailThemePreset {
  type: Exclude<TailThemePresetType, "custom">;
  color: string;
  scale: BrandScale;
}

const STORAGE_KEY = "tail-react:theme-color";
const LEGACY_ACCENT_KEY = "color-accent";

export const TAIL_THEME_PRESETS: readonly TailThemePreset[] = [
  {
    type: "default",
    color: "#465fff",
    scale: {
      25: "#f2f7ff",
      50: "#ecf3ff",
      100: "#dde9ff",
      200: "#c2d6ff",
      300: "#9cb9ff",
      400: "#7592ff",
      500: "#465fff",
      600: "#3641f5",
      700: "#2a31d8",
      800: "#252dae",
      900: "#262e89",
      950: "#161950",
    },
  },
  {
    type: "violet",
    color: "#7a5af8",
    scale: {
      25: "#fafaff",
      50: "#f4f3ff",
      100: "#ebe9fe",
      200: "#d9d6fe",
      300: "#bdb4fe",
      400: "#9b8afb",
      500: "#7a5af8",
      600: "#6938ef",
      700: "#5925dc",
      800: "#4a1fb8",
      900: "#3e1c96",
      950: "#27115f",
    },
  },
  {
    type: "sky-blue",
    color: "#0284c7",
    scale: {
      25: "#f5fbff",
      50: "#f0f9ff",
      100: "#e0f2fe",
      200: "#bae6fd",
      300: "#7dd3fc",
      400: "#38bdf8",
      500: "#0284c7",
      600: "#0369a1",
      700: "#075985",
      800: "#0c4a6e",
      900: "#0f3c5c",
      950: "#082f49",
    },
  },
  {
    type: "deep-green",
    color: "#0d9488",
    scale: {
      25: "#f4fefa",
      50: "#f0fdfa",
      100: "#ccfbf1",
      200: "#99f6e4",
      300: "#5eead4",
      400: "#2dd4bf",
      500: "#0d9488",
      600: "#0f766e",
      700: "#115e59",
      800: "#134e4a",
      900: "#13423f",
      950: "#042f2e",
    },
  },
  {
    type: "green",
    color: "#10b981",
    scale: {
      25: "#f5fef9",
      50: "#ecfdf5",
      100: "#d1fae5",
      200: "#a7f3d0",
      300: "#6ee7b7",
      400: "#34d399",
      500: "#10b981",
      600: "#059669",
      700: "#047857",
      800: "#065f46",
      900: "#064e3b",
      950: "#022c22",
    },
  },
  {
    type: "yellow",
    color: "#d97706",
    scale: {
      25: "#fffdf5",
      50: "#fffbeb",
      100: "#fef3c7",
      200: "#fde68a",
      300: "#fcd34d",
      400: "#fbbf24",
      500: "#d97706",
      600: "#b45309",
      700: "#92400e",
      800: "#78350f",
      900: "#612a0c",
      950: "#451a03",
    },
  },
  {
    type: "orange",
    color: "#ea580c",
    scale: {
      25: "#fffaf5",
      50: "#fff7ed",
      100: "#ffedd5",
      200: "#fed7aa",
      300: "#fdba74",
      400: "#fb923c",
      500: "#ea580c",
      600: "#c2410c",
      700: "#9a3412",
      800: "#7c2d12",
      900: "#63240f",
      950: "#431407",
    },
  },
  {
    type: "rose",
    color: "#e11d48",
    scale: {
      25: "#fff5f7",
      50: "#fff1f2",
      100: "#ffe4e6",
      200: "#fecdd3",
      300: "#fda4af",
      400: "#fb7185",
      500: "#e11d48",
      600: "#be123c",
      700: "#9f1239",
      800: "#881337",
      900: "#70112e",
      950: "#4c0519",
    },
  },
  {
    type: "slate",
    color: "#475569",
    scale: {
      25: "#f8fafc",
      50: "#f1f5f9",
      100: "#e2e8f0",
      200: "#cbd5e1",
      300: "#94a3b8",
      400: "#64748b",
      500: "#475569",
      600: "#334155",
      700: "#1e293b",
      800: "#172033",
      900: "#0f172a",
      950: "#090f1d",
    },
  },
];

export const QUICK_COLOR_PRESETS = TAIL_THEME_PRESETS;

const PRESET_MAP = new Map<string, TailThemePreset>(
  TAIL_THEME_PRESETS.map((preset) => [preset.type, preset]),
);

const TYPE_ALIASES: Record<string, TailThemePresetType> = {
  blue: "default",
  "deep-blue": "default",
  purple: "violet",
  sky: "sky-blue",
  teal: "deep-green",
  amber: "yellow",
  pink: "rose",
  red: "rose",
  zinc: "slate",
  gray: "slate",
  neutral: "slate",
  stone: "slate",
};

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHexColor(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!HEX_RE.test(trimmed)) return undefined;
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (normalizeHexColor(hex) ?? "#465fff").slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

export function rgbToHsl(
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function pickReadableForeground(
  bgHex: string,
  light = "#ffffff",
  dark = "#0f172a",
  minLightContrast = 4.5,
): string {
  const lightC = getContrastRatio(light, bgHex);
  const darkC = getContrastRatio(dark, bgHex);
  if (lightC >= minLightContrast || lightC >= darkC) return light;
  return dark;
}

export function ensureReadableAccent(
  hex: string,
  bgHex: string,
  minContrast = 4.6,
): string {
  const base = normalizeHexColor(hex) ?? "#465fff";
  if (getContrastRatio(base, bgHex) >= minContrast) return base;
  const [r, g, b] = hexToRgb(base);
  const [h, s, l] = rgbToHsl(r, g, b);
  const lighten = relativeLuminance(bgHex) < 0.25;
  let low = lighten ? l : 0;
  let high = lighten ? 1 : l;
  let best = hslToHex(h, s, lighten ? 0.96 : 0.08);
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    const candidate = hslToHex(h, s, mid);
    if (getContrastRatio(candidate, bgHex) >= minContrast) {
      best = candidate;
      if (lighten) high = mid;
      else low = mid;
    } else if (lighten) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return best;
}

export function ensureSolidPrimary(
  hex: string,
  surfaceHex: string,
  minFgContrast = 4.6,
  minSurfaceContrast = 1.65,
): { bg: string; hover: string; fg: string } {
  let base = normalizeHexColor(hex) ?? "#465fff";
  const [br, bgC, bb] = hexToRgb(base);
  const [, bs, bl] = rgbToHsl(br, bgC, bb);
  const darkSurface = relativeLuminance(surfaceHex) < 0.25;
  // For ultra-dark neutral primaries on dark surfaces (e.g. #18181b on #101828),
  // invert cleanly to crisp light slate (#e2e8f0) instead of muddy disabled-looking gray.
  if (darkSurface && bs < 0.16 && bl < 0.28) {
    return { bg: "#e2e8f0", hover: "#f1f5f9", fg: "#0f172a" };
  }
  // Lift ultra-dark primaries on dark surfaces (e.g. #18181b on #101828)
  // or deepen ultra-light primaries on white surfaces so solid buttons never blend in.
  if (getContrastRatio(base, surfaceHex) < minSurfaceContrast) {
    base = ensureReadableAccent(base, surfaceHex, 4.2);
  }
  const lightC = getContrastRatio("#ffffff", base);
  const darkC = getContrastRatio("#0f172a", base);
  if (Math.max(lightC, darkC) < minFgContrast) {
    const target = lightC >= darkC ? "#ffffff" : "#0f172a";
    let candidate = ensureReadableAccent(base, target, minFgContrast);
    if (getContrastRatio(candidate, surfaceHex) < minSurfaceContrast) {
      const altTarget = target === "#ffffff" ? "#0f172a" : "#ffffff";
      candidate = ensureReadableAccent(base, altTarget, minFgContrast);
    }
    base = candidate;
  }
  const fg = pickReadableForeground(base, "#ffffff", "#0f172a", minFgContrast);
  const [r, g, b] = hexToRgb(base);
  const [h, s, l] = rgbToHsl(r, g, b);
  const delta = fg === "#ffffff" ? (l > 0.25 ? -0.06 : 0.08) : -0.07;
  let hover = hslToHex(h, s, Math.max(0.06, Math.min(0.94, l + delta)));
  if (getContrastRatio(fg, hover) < 4.5) {
    hover = hslToHex(h, s, Math.max(0.06, Math.min(0.94, l - delta)));
  }
  return { bg: base, hover, fg };
}

/**
 * Pick a secondary chart accent that stays visually distinct from the primary
 * brand hue (prevents green-on-green or amber-on-amber series collisions).
 */
export function deriveDistinctChartAccents(
  primaryHex: string,
  isDark: boolean,
): { secondary: string; tertiary: string } {
  const [r, g, b] = hexToRgb(primaryHex);
  const [h, s] = rgbToHsl(r, g, b);
  const isNeutral = s < 0.14;
  // Default green (#10b981, h~160) & amber (#f59e0b, h~38)
  const hueDist = (a: number, bHue: number) => {
    const d = Math.abs(((a - bHue + 540) % 360) - 180);
    return d;
  };
  let secondary = isDark ? "#34d399" : "#10b981"; // emerald
  if (!isNeutral && hueDist(h, 160) < 42) {
    // Primary is green/teal -> switch secondary to vibrant sky/indigo
    secondary = isDark ? "#60a5fa" : "#3b82f6";
  }
  let tertiary = isDark ? "#fbbf24" : "#f59e0b"; // amber
  if (!isNeutral && hueDist(h, 38) < 42) {
    // Primary is yellow/orange -> switch tertiary to violet
    tertiary = isDark ? "#a78bfa" : "#8b5cf6";
  }
  return { secondary, tertiary };
}

function mixHex(base: string, target: string, weight: number): string {
  const [r1, g1, b1] = hexToRgb(base);
  const [r2, g2, b2] = hexToRgb(target);
  return rgbToHex(
    r1 + (r2 - r1) * weight,
    g1 + (g2 - g1) * weight,
    b1 + (b2 - b1) * weight,
  );
}

export function generateBrandScale(hex: string): BrandScale {
  const base = normalizeHexColor(hex) ?? TAIL_THEME_PRESETS[0].color;
  return {
    25: mixHex(base, "#ffffff", 0.96),
    50: mixHex(base, "#ffffff", 0.92),
    100: mixHex(base, "#ffffff", 0.84),
    200: mixHex(base, "#ffffff", 0.68),
    300: mixHex(base, "#ffffff", 0.48),
    400: mixHex(base, "#ffffff", 0.24),
    500: base,
    600: mixHex(base, "#000000", 0.14),
    700: mixHex(base, "#000000", 0.28),
    800: mixHex(base, "#000000", 0.42),
    900: mixHex(base, "#000000", 0.54),
    950: mixHex(base, "#000000", 0.72),
  };
}

export function resolveThemeColor(
  builtinType?: string | null,
  colorPrimary?: string | null,
): {
  preset: TailThemePresetType;
  color: string;
  scale: BrandScale;
} {
  const rawType = builtinType?.trim().toLowerCase() ?? "";
  const normalizedHex = normalizeHexColor(colorPrimary);

  if (rawType === "custom" && normalizedHex) {
    return {
      preset: "custom",
      color: normalizedHex,
      scale: generateBrandScale(normalizedHex),
    };
  }

  const mapped = (TYPE_ALIASES[rawType] ?? rawType) as TailThemePresetType;
  const matchedPreset = PRESET_MAP.get(mapped);
  if (matchedPreset) {
    return {
      preset: matchedPreset.type,
      color: matchedPreset.color,
      scale: matchedPreset.scale,
    };
  }

  if (normalizedHex) {
    const byColor = TAIL_THEME_PRESETS.find((p) => p.color === normalizedHex);
    if (byColor) {
      return { preset: byColor.type, color: byColor.color, scale: byColor.scale };
    }
    return {
      preset: "custom",
      color: normalizedHex,
      scale: generateBrandScale(normalizedHex),
    };
  }

  const fallback = TAIL_THEME_PRESETS[0];
  return { preset: fallback.type, color: fallback.color, scale: fallback.scale };
}

export function readStoredThemeColor(): {
  preset: TailThemePresetType;
  color: string;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        preset?: string;
        color?: string;
      };
      const resolved = resolveThemeColor(parsed.preset, parsed.color);
      return { preset: resolved.preset, color: resolved.color };
    }
  } catch {
    /* ignore corrupt storage */
  }
  const legacy = localStorage.getItem(LEGACY_ACCENT_KEY);
  const resolved = resolveThemeColor(legacy);
  return { preset: resolved.preset, color: resolved.color };
}

export function applyTailThemeColor(
  builtinType?: string | null,
  colorPrimary?: string | null,
  darkMode?: boolean,
): { preset: TailThemePresetType; color: string } {
  const { preset, color, scale } = resolveThemeColor(builtinType, colorPrimary);
  const root = document.documentElement;
  const isDark =
    darkMode ??
    (root.classList.contains("dark") ||
      root.getAttribute("data-color-scheme") === "dark");

  for (const [stop, value] of Object.entries(scale)) {
    root.style.setProperty(`--color-brand-${stop}`, value);
  }

  // Semantic WCAG-verified tokens for buttons, links, active surfaces & charts
  const lightSolid = ensureSolidPrimary(color, "#ffffff", 4.6, 1.65);
  const darkSolid = ensureSolidPrimary(color, "#101828", 4.6, 1.75);
  const lightText = ensureReadableAccent(color, "#ebe8df", 5.2);
  const darkText = ensureReadableAccent(color, "#283044", 5.2);
  const lightChart = ensureReadableAccent(color, "#ffffff", 3.4);
  const darkChart = ensureReadableAccent(color, "#101828", 4.6);

  const solid = isDark ? darkSolid : lightSolid;
  const readableText = isDark ? darkText : lightText;
  const chartColor = isDark ? darkChart : lightChart;
  const chartFg = pickReadableForeground(chartColor, "#ffffff", "#0f172a", 3.8);
  // Safe chart accent for success/activity vs red failure charts:
  // avoid red/orange brand hues colliding with error-red failure series (PC-050).
  const [cr, cg, cb] = hexToRgb(chartColor);
  const [ch, cs] = rgbToHsl(cr, cg, cb);
  const collidesWithRed = cs >= 0.25 && (ch <= 32 || ch >= 325);
  const chartSafe = collidesWithRed
    ? isDark
      ? "#4f7cff"
      : "#2563eb"
    : chartColor;
  const chartSafeFg = pickReadableForeground(
    chartSafe,
    "#ffffff",
    "#0f172a",
    3.8,
  );
  const chartSoft = isDark
    ? mixHex(chartColor, "#101828", 0.45)
    : mixHex(chartColor, "#ffffff", 0.55);
  const tintBg = isDark
    ? mixHex(darkText, "#101828", 0.82)
    : mixHex(lightText, "#ffffff", 0.9);
  const tintBorder = isDark
    ? mixHex(darkText, "#101828", 0.55)
    : mixHex(lightText, "#ffffff", 0.65);
  const { secondary, tertiary } = deriveDistinctChartAccents(chartColor, isDark);

  root.style.setProperty("--color-brand-solid", solid.bg);
  root.style.setProperty("--color-brand-solid-hover", solid.hover);
  root.style.setProperty("--color-brand-fg", solid.fg);
  root.style.setProperty("--color-brand-text", readableText);
  root.style.setProperty("--color-brand-text-light", lightText);
  root.style.setProperty("--color-brand-text-dark", darkText);
  root.style.setProperty("--color-brand-tint-bg", tintBg);
  root.style.setProperty("--color-brand-tint-border", tintBorder);
  root.style.setProperty("--color-brand-chart", chartColor);
  root.style.setProperty("--color-brand-chart-soft", chartSoft);
  root.style.setProperty("--color-brand-chart-fg", chartFg);
  root.style.setProperty("--color-brand-chart-safe", chartSafe);
  root.style.setProperty("--color-brand-chart-safe-fg", chartSafeFg);
  root.style.setProperty("--color-brand-chart-secondary", secondary);
  root.style.setProperty("--color-brand-chart-tertiary", tertiary);

  root.dataset.accent = preset;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ preset, color, scale }));
    localStorage.setItem(LEGACY_ACCENT_KEY, preset);
  } catch {
    /* ignore storage failures */
  }
  void syncBrandFavicon();
  return { preset, color };
}
