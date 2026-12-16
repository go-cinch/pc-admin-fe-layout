import { describe, expect, it } from 'vitest';

import {
  deriveSolidPrimaryStates,
  ensureReadableAccent,
  ensureSolidButtonPrimary,
  getContrastRatio,
  mixSurfaceTint,
  pickReadableForeground,
} from '../contrast';

describe('color contrast utilities', () => {
  it('picks dark foreground for bright primaries and white foreground for dark/saturated primaries', () => {
    expect(pickReadableForeground('#fafafa')).toBe('#18181b');
    expect(pickReadableForeground('#efbd48')).toBe('#18181b');
    expect(pickReadableForeground('#0bd092')).toBe('#18181b');
    expect(pickReadableForeground('#0d9496')).toBe('#18181b');
    expect(pickReadableForeground('#e84a6c')).toBe('#18181b');
    expect(pickReadableForeground('#18181b')).toBe('#ffffff');
    expect(pickReadableForeground('#006be6')).toBe('#ffffff');
    expect(pickReadableForeground('#bb1b1b')).toBe('#ffffff');
  });

  it('adjusts low-contrast accents to meet WCAG AA in both light and dark surfaces', () => {
    const lightYellow = ensureReadableAccent('hsl(42 84% 61%)', '#ffffff', 4.5);
    expect(getContrastRatio(lightYellow, '#ffffff')).toBeGreaterThanOrEqual(
      4.5,
    );

    const lightGreen = ensureReadableAccent('hsl(161 90% 43%)', '#ffffff', 4.5);
    expect(getContrastRatio(lightGreen, '#ffffff')).toBeGreaterThanOrEqual(4.5);

    const darkBlue = ensureReadableAccent('hsl(212 100% 45%)', '#1d1f23', 4.5);
    expect(getContrastRatio(darkBlue, '#1d1f23')).toBeGreaterThanOrEqual(4.5);

    const darkRose = ensureReadableAccent('hsl(0 75% 42%)', '#0a0a0a', 4.5);
    expect(getContrastRatio(darkRose, '#0a0a0a')).toBeGreaterThanOrEqual(4.5);
  });

  it('produces readable soft surface tints even for near-black and near-white primaries', () => {
    const neutralLightTint = mixSurfaceTint('hsl(240 5.9% 10%)', '#ffffff', 8);
    expect(getContrastRatio('#0a0a0a', neutralLightTint)).toBeGreaterThan(14);

    const neutralDarkTint = mixSurfaceTint('hsl(0 0% 98%)', '#0a0a0a', 16);
    expect(getContrastRatio('#fafafa', neutralDarkTint)).toBeGreaterThan(10);

    const whiteOnWhiteTint = mixSurfaceTint('#ffffff', '#ffffff', 8);
    expect(whiteOnWhiteTint).not.toBe('#ffffff');
  });

  it('keeps solid primary hover/active states readable with the chosen foreground', () => {
    for (const [primary, isDark] of [
      ['hsl(240 5.9% 10%)', false],
      ['hsl(0 0% 98%)', true],
      ['hsl(42 84% 61%)', false],
      ['hsl(161 90% 43%)', false],
      ['hsl(212 100% 45%)', true],
    ] as const) {
      const fg = pickReadableForeground(primary);
      const states = deriveSolidPrimaryStates(primary, fg, isDark);
      expect(getContrastRatio(fg, states.hover)).toBeGreaterThanOrEqual(3.5);
      expect(getContrastRatio(fg, states.active)).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('lifts dark custom primaries on dark surfaces and deepens near-white primaries on light surfaces', () => {
    const liftedDark = ensureSolidButtonPrimary('#111827', {
      surface: '#1d1f23',
    });
    expect(getContrastRatio(liftedDark, '#1d1f23')).toBeGreaterThanOrEqual(
      1.55,
    );
    const fgDark = pickReadableForeground(liftedDark);
    expect(getContrastRatio(fgDark, liftedDark)).toBeGreaterThanOrEqual(4.5);

    const deepenedWhite = ensureSolidButtonPrimary('#ffffff', {
      surface: '#ffffff',
    });
    expect(getContrastRatio(deepenedWhite, '#ffffff')).toBeGreaterThanOrEqual(
      1.55,
    );
    const fgLight = pickReadableForeground(deepenedWhite);
    expect(getContrastRatio(fgLight, deepenedWhite)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});
