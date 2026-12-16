import { TinyColor } from '@ctrl/tinycolor';

const ANGLE_UNITS_RE = /deg|grad|rad|turn/g;

function normalizeColorInput(color: string): string {
  return color.trim().replaceAll(ANGLE_UNITS_RE, '');
}

function parseColor(color: string): TinyColor {
  return new TinyColor(normalizeColorInput(color));
}

function flattenOverBackground(
  foreground: TinyColor,
  background: TinyColor,
): TinyColor {
  const fg = foreground.toRgb();
  if (fg.a >= 1) {
    return foreground;
  }
  const bg = background.toRgb();
  const alpha = Math.max(0, Math.min(1, fg.a));
  return new TinyColor({
    b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
    g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
    r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
  });
}

function contrastBetween(first: TinyColor, second: TinyColor): number {
  const l1 = first.getLuminance();
  const l2 = second.getLuminance();
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Compute the WCAG 2.1 contrast ratio between foreground and background colors.
 */
function getContrastRatio(foreground: string, background: string): number {
  const bg = parseColor(background);
  const fg = parseColor(foreground);
  if (!bg.isValid || !fg.isValid) {
    return 1;
  }
  return contrastBetween(flattenOverBackground(fg, bg), bg);
}

interface ReadableForegroundOptions {
  dark?: string;
  light?: string;
  minLightContrast?: number;
}

/**
 * Pick a readable foreground color (light or dark) for text/icons placed directly
 * on top of a solid background color.
 */
function pickReadableForeground(
  background: string,
  options: ReadableForegroundOptions = {},
): string {
  const {
    dark = '#18181b',
    light = '#ffffff',
    minLightContrast = 4.5,
  } = options;
  const bg = parseColor(background);
  if (!bg.isValid) {
    return light;
  }
  const lightColor = parseColor(light);
  const darkColor = parseColor(dark);
  const lightContrast = contrastBetween(lightColor, bg);
  const darkContrast = contrastBetween(darkColor, bg);
  if (lightContrast >= minLightContrast || lightContrast >= darkContrast) {
    return light;
  }
  return dark;
}

/**
 * Adjust a color's lightness while keeping its hue and saturation so it achieves
 * at least `minContrast` against `background`.
 */
function ensureReadableAccent(
  color: string,
  background: string,
  minContrast = 4.5,
): string {
  const accent = parseColor(color);
  const bg = parseColor(background);
  if (!accent.isValid || !bg.isValid) {
    return color;
  }
  if (contrastBetween(flattenOverBackground(accent, bg), bg) >= minContrast) {
    return accent.toHexString();
  }

  const { h, l, s } = accent.toHsl();
  const lighten = bg.isDark();
  let low = lighten ? l : 0;
  let high = lighten ? 1 : l;
  let best = new TinyColor({ h, l: lighten ? 1 : 0, s });

  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    const candidate = new TinyColor({ h, l: mid, s });
    if (contrastBetween(candidate, bg) >= minContrast) {
      best = candidate;
      if (lighten) {
        high = mid;
      } else {
        low = mid;
      }
    } else if (lighten) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return best.toHexString();
}

/**
 * Ensure a solid button/control fill color can achieve at least `minContrast`
 * against either a light or dark foreground (avoids the mid-luminance dead zone
 * such as light violet/sky-blue where neither white nor charcoal reaches 4.5:1),
 * and stays clearly distinct from `surface` when provided (prevents dark custom
 * primaries like #111827 blending into dark cards or pure white on light cards).
 */
function ensureSolidButtonPrimary(
  color: string,
  options: ReadableForegroundOptions & {
    minContrast?: number;
    minSurfaceContrast?: number;
    surface?: string;
  } = {},
): string {
  const {
    dark = '#18181b',
    light = '#ffffff',
    minContrast = 4.6,
    minSurfaceContrast = 1.55,
    surface,
  } = options;
  let base = parseColor(color);
  if (!base.isValid) {
    return color;
  }
  if (surface) {
    const surfaceColor = parseColor(surface);
    if (
      surfaceColor.isValid &&
      contrastBetween(base, surfaceColor) < minSurfaceContrast
    ) {
      // Lift dark primaries on dark cards or deepen near-white primaries on light cards
      // so solid buttons never blend invisibly into their container.
      base = parseColor(
        ensureReadableAccent(base.toHexString(), surface, 3.2),
      );
    }
  }
  const lightColor = parseColor(light);
  const darkColor = parseColor(dark);
  const lightContrast = contrastBetween(lightColor, base);
  const darkContrast = contrastBetween(darkColor, base);
  if (Math.max(lightContrast, darkContrast) >= minContrast) {
    return base.toHexString();
  }
  // Nudge lightness toward white-text readability when white is closer/preferred,
  // unless `surface` would be made indistinguishable by moving that direction.
  let targetBg = lightContrast >= darkContrast ? light : dark;
  let candidate = parseColor(
    ensureReadableAccent(base.toHexString(), targetBg, minContrast),
  );
  if (surface) {
    const surfaceColor = parseColor(surface);
    if (
      surfaceColor.isValid &&
      contrastBetween(candidate, surfaceColor) < minSurfaceContrast
    ) {
      targetBg = targetBg === light ? dark : light;
      candidate = parseColor(
        ensureReadableAccent(base.toHexString(), targetBg, minContrast),
      );
    }
  }
  return candidate.toHexString();
}

/**
 * Mix an accent color into a surface color for soft tinted containers (alerts,
 * active list options, selected rows, and borders). Falls back to a readable
 * accent when the raw accent is nearly indistinguishable from the surface.
 */
function mixSurfaceTint(
  accent: string,
  surface: string,
  ratio: number,
): string {
  const surfaceColor = parseColor(surface);
  const rawAccent = parseColor(accent);
  if (!surfaceColor.isValid || !rawAccent.isValid) {
    return surface;
  }
  const effectiveAccent =
    contrastBetween(rawAccent, surfaceColor) < 1.35
      ? parseColor(ensureReadableAccent(accent, surface, 4.5))
      : rawAccent;
  const clampedRatio = Math.max(0, Math.min(100, ratio));
  return surfaceColor.mix(effectiveAccent, clampedRatio).toHexString();
}

/**
 * Derive hover and active states for solid primary controls while preserving
 * foreground contrast.
 */
function deriveSolidPrimaryStates(
  primary: string,
  foreground: string,
  isDark: boolean,
): { active: string; hover: string } {
  const base = parseColor(primary);
  const fg = parseColor(foreground);
  if (!base.isValid) {
    return { active: primary, hover: primary };
  }
  const { h, l, s } = base.toHsl();
  const baseContrast = fg.isValid ? contrastBetween(fg, base) : 4.5;
  const minStateContrast = Math.min(baseContrast, 4.5);

  const shiftLightness = (delta: number): string => {
    const targetL = Math.max(0.04, Math.min(0.96, l + delta));
    const candidate = new TinyColor({ h, l: targetL, s });
    if (!fg.isValid || contrastBetween(fg, candidate) >= minStateContrast) {
      return candidate.toHexString();
    }
    const oppositeL = Math.max(0.04, Math.min(0.96, l - delta));
    return new TinyColor({ h, l: oppositeL, s }).toHexString();
  };

  if (l <= 0.2) {
    return {
      active: shiftLightness(0.14),
      hover: shiftLightness(0.08),
    };
  }
  if (l >= 0.82) {
    return {
      active: shiftLightness(-0.18),
      hover: shiftLightness(-0.1),
    };
  }
  const darkForeground = fg.isValid && fg.isDark();
  if (darkForeground) {
    return {
      active: shiftLightness(-0.12),
      hover: shiftLightness(-0.06),
    };
  }
  return {
    active: shiftLightness(isDark ? -0.08 : -0.07),
    hover: shiftLightness(isDark ? 0.07 : 0.06),
  };
}

export {
  deriveSolidPrimaryStates,
  ensureReadableAccent,
  ensureSolidButtonPrimary,
  getContrastRatio,
  mixSurfaceTint,
  pickReadableForeground,
};
