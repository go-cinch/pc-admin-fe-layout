import type { Preferences } from './types';

import {
  convertToHslCssVar,
  ensureReadableAccent,
  ensureSolidButtonPrimary,
  generatorColorVariables,
  mixSurfaceTint,
  pickReadableForeground,
} from '@vben-core/shared/color';
import { updateCSSVariables as executeUpdateCSSVariables } from '@vben-core/shared/utils';

import { BUILT_IN_THEME_PRESETS } from './constants';

let modeSwitchRaf1 = 0;
let modeSwitchRaf2 = 0;

function freezeInstantModeSwitch(root: HTMLElement) {
  if (typeof window === 'undefined' || root.classList.contains('theme-transitioning')) {
    return;
  }
  root.classList.add('theme-mode-switching');
  if (modeSwitchRaf1) window.cancelAnimationFrame(modeSwitchRaf1);
  if (modeSwitchRaf2) window.cancelAnimationFrame(modeSwitchRaf2);
  modeSwitchRaf1 = window.requestAnimationFrame(() => {
    modeSwitchRaf1 = 0;
    modeSwitchRaf2 = window.requestAnimationFrame(() => {
      modeSwitchRaf2 = 0;
      root.classList.remove('theme-mode-switching');
    });
  });
}

/**
 * 更新主题的 CSS 变量以及其他 CSS 变量
 * @param preferences - 当前偏好设置对象，它的主题值将被用来设置文档的主题。
 */
function updateCSSVariables(preferences: Preferences) {
  // 当修改到颜色变量时，更新 css 变量
  const root = document.documentElement;
  if (!root) {
    return;
  }

  const theme = preferences?.theme ?? {};

  const { builtinType, mode, radius } = theme;

  // html 设置 dark 类
  if (Reflect.has(theme, 'mode')) {
    const dark = isDarkTheme(mode);
    const wasDark = root.classList.contains('dark');
    if (wasDark !== dark) {
      freezeInstantModeSwitch(root);
    }
    root.classList.toggle('dark', dark);
  }

  // html 设置 data-theme=[builtinType]
  if (Reflect.has(theme, 'builtinType')) {
    const rootTheme = root.dataset.theme;
    if (rootTheme !== builtinType) {
      root.dataset.theme = builtinType;
    }
  }

  // 获取当前的内置主题
  const currentBuiltType = [...BUILT_IN_THEME_PRESETS].find(
    (item) => item.type === builtinType,
  );

  let builtinTypeColorPrimary: string | undefined = '';

  if (currentBuiltType) {
    const isDark = isDarkTheme(preferences.theme.mode);
    // 设置不同主题的主要颜色
    const color = isDark
      ? currentBuiltType.darkPrimaryColor || currentBuiltType.primaryColor
      : currentBuiltType.primaryColor;
    builtinTypeColorPrimary = color || currentBuiltType.color;
  }

  // 如果内置主题颜色和自定义颜色都不存在，则不更新主题颜色
  if (
    builtinTypeColorPrimary ||
    Reflect.has(theme, 'colorPrimary') ||
    Reflect.has(theme, 'colorDestructive') ||
    Reflect.has(theme, 'colorSuccess') ||
    Reflect.has(theme, 'colorWarning')
  ) {
    updateMainColorVariables(preferences, builtinTypeColorPrimary);
  }

  // 更新圆角
  if (Reflect.has(theme, 'radius')) {
    document.documentElement.style.setProperty('--radius', `${radius}rem`);
  }

  // 更新字体大小
  if (Reflect.has(theme, 'fontSize')) {
    const fontSize = theme.fontSize;
    document.documentElement.style.setProperty(
      '--font-size-base',
      `${fontSize}px`,
    );
    document.documentElement.style.setProperty(
      '--menu-font-size',
      `calc(${fontSize}px * 0.875)`,
    );
  }
}

/**
 * 更新主要的 CSS 变量
 * @param  preference - 当前偏好设置对象，它的颜色值将被转换成 HSL 格式并设置为 CSS 变量。
 */
function updateMainColorVariables(
  preference: Preferences,
  builtinPrimary: string,
) {
  if (!preference.theme) {
    return;
  }
  const { colorDestructive, colorPrimary, colorSuccess, colorWarning } =
    preference.theme;

  const colorVariables = generatorColorVariables([
    { color: builtinPrimary || colorPrimary, name: 'primary' },
    { alias: 'warning', color: colorWarning, name: 'yellow' },
    { alias: 'success', color: colorSuccess, name: 'green' },
    { alias: 'destructive', color: colorDestructive, name: 'red' },
  ]);

  // The custom picker's RGB value must survive conversion to a CSS token.
  if (!builtinPrimary && colorPrimary) {
    colorVariables['--primary-500'] = convertToHslCssVar(colorPrimary, 4);
  }

  // 要设置的 CSS 变量映射
  const colorMappings = {
    '--green-500': '--success',
    '--primary-500': '--primary',
    '--red-500': '--destructive',
    '--yellow-500': '--warning',
  };

  // 统一处理颜色变量的更新
  Object.entries(colorMappings).forEach(([sourceVar, targetVar]) => {
    const colorValue = colorVariables[sourceVar];
    if (colorValue) {
      document.documentElement.style.setProperty(targetVar, colorValue);
    }
  });

  const effectivePrimary = builtinPrimary || colorPrimary;
  if (effectivePrimary) {
    const dark = isDarkTheme(preference.theme.mode);
    // Use both elevated neutral surface and 15%~18% primary-tinted pill surface
    // so --primary-text stays >= 4.65:1 on cards, tabs, segmented pills,
    // sidebar active items, and tinted avatars alike.
    const baseSurface = dark ? '#1d1f23' : '#ffffff';
    const surfaceBg = dark ? '#2e3033' : '#f4f4f5';
    const tintedSurfaceBg = mixSurfaceTint(
      effectivePrimary,
      baseSurface,
      dark ? 22 : 18,
    );
    const ensureOnAll = (minContrast: number) =>
      ensureReadableAccent(
        ensureReadableAccent(
          ensureReadableAccent(effectivePrimary, baseSurface, minContrast),
          surfaceBg,
          minContrast,
        ),
        tintedSurfaceBg,
        minContrast,
      );
    const solidPrimary = ensureSolidButtonPrimary(effectivePrimary, {
      dark: '#18181b',
      light: '#ffffff',
      minContrast: 4.6,
      surface: baseSurface,
    });
    const solidPrimaryForeground = pickReadableForeground(solidPrimary, {
      dark: '#18181b',
      light: '#ffffff',
    });
    const primaryForeground = pickReadableForeground(effectivePrimary, {
      dark: '#18181b',
      light: '#ffffff',
    });
    const primaryText = ensureOnAll(5.0);
    const primaryTextHover = ensureOnAll(dark ? 5.8 : 5.6);
    const primaryTextActive = ensureOnAll(dark ? 5.2 : 6.2);
    document.documentElement.style.setProperty(
      '--primary-foreground',
      convertToHslCssVar(primaryForeground, 2),
    );
    document.documentElement.style.setProperty(
      '--primary-solid',
      convertToHslCssVar(solidPrimary, 2),
    );
    document.documentElement.style.setProperty(
      '--primary-solid-foreground',
      convertToHslCssVar(solidPrimaryForeground, 2),
    );
    document.documentElement.style.setProperty(
      '--primary-text',
      convertToHslCssVar(primaryText, 2),
    );
    document.documentElement.style.setProperty(
      '--primary-text-hover',
      convertToHslCssVar(primaryTextHover, 2),
    );
    document.documentElement.style.setProperty(
      '--primary-text-active',
      convertToHslCssVar(primaryTextActive, 2),
    );
  }

  executeUpdateCSSVariables(colorVariables);
}

function isDarkTheme(theme: string) {
  let dark = theme === 'dark';
  if (theme === 'auto') {
    dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return dark;
}

export { isDarkTheme, updateCSSVariables };
