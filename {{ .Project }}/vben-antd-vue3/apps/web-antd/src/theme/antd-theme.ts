import {
  deriveSolidPrimaryStates,
  ensureReadableAccent,
  ensureSolidButtonPrimary,
  mixSurfaceTint,
  pickReadableForeground,
} from '@vben/utils';

import { theme } from 'ant-design-vue';

export interface AntdDesignTokens {
  borderRadius?: number;
  borderRadiusLG?: number;
  borderRadiusOuter?: number;
  borderRadiusSM?: number;
  borderRadiusXS?: number;
  colorBgBase?: string;
  colorBgContainer?: string;
  colorBgElevated?: string;
  colorBgLayout?: string;
  colorBgMask?: string;
  colorBorder?: string;
  colorBorderSecondary?: string;
  colorError?: string;
  colorInfo?: string;
  colorPrimary?: string;
  colorSuccess?: string;
  colorTextBase?: string;
  colorWarning?: string;
  controlHeight?: number;
  controlHeightLG?: number;
  controlHeightSM?: number;
  zIndexPopupBase?: number;
}

export interface BuildAntdThemeOptions {
  compact: boolean;
  isDark: boolean;
  tokens: AntdDesignTokens;
}

function ensureReadableOnSurfaces(
  color: string,
  surfaces: string[],
  minContrast = 4.5,
): string {
  let result = color;
  for (const surface of surfaces) {
    result = ensureReadableAccent(result, surface, minContrast);
  }
  return result;
}

export function buildAntdThemeConfig({
  compact,
  isDark,
  tokens,
}: BuildAntdThemeOptions) {
  const algorithm = isDark ? [theme.darkAlgorithm] : [theme.defaultAlgorithm];
  if (compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  const surfaceBg = tokens.colorBgContainer || (isDark ? '#1d1f23' : '#ffffff');
  const elevatedSurfaceBg = isDark ? '#2e3033' : '#f4f4f5';
  const segmentedTrackBg = isDark ? '#14161a' : '#f1f3f6';
  const segmentedSelectedBg = isDark ? '#2e333d' : '#ffffff';
  const rawPrimary = tokens.colorPrimary || '#006be6';
  // Keep seed primary out of the mid-luminance dead zone AND distinct from the card
  // surface so solid buttons always reach >= 4.5:1 text contrast without blending into
  // dark/light cards (e.g. custom #111827 in dark mode or #ffffff in light mode).
  const seedPrimary = ensureSolidButtonPrimary(rawPrimary, {
    dark: '#18181b',
    light: '#ffffff',
    minContrast: 4.6,
    surface: surfaceBg,
  });

  // Resolve Ant Design's actual solid primary color after darkAlgorithm darkening
  // (e.g. dark pink #c8425f and dark deep-green #0e8183) before choosing foreground.
  const baseAlgorithm = algorithm[0] ?? theme.defaultAlgorithm;
  const resolvedPrimaryRaw =
    baseAlgorithm({
      ...theme.defaultSeed,
      colorPrimary: seedPrimary,
    }).colorPrimary || seedPrimary;
  const resolvedPrimary = ensureSolidButtonPrimary(resolvedPrimaryRaw, {
    dark: '#18181b',
    light: '#ffffff',
    minContrast: 4.6,
    surface: surfaceBg,
  });

  const primaryForeground = pickReadableForeground(resolvedPrimary, {
    dark: '#18181b',
    light: '#ffffff',
  });
  const primaryStates = deriveSolidPrimaryStates(
    resolvedPrimary,
    primaryForeground,
    isDark,
  );
  const primary = seedPrimary;

  // Distinct interactive border for unchecked Checkbox / Radio controls (>= 3:1 on cards/tables).
  const controlBorder = isDark ? '#71717a' : '#808896';
  const segmentedItemColor = isDark ? '#cbd5e1' : '#4b5563';
  const segmentedItemHoverColor = isDark ? '#f8fafc' : '#111827';

  // Soft tinted backgrounds and borders derived directly from surface + primary.
  // Avoids Ant Design's HSV palette generator turning near-black/monochrome
  // primaries (e.g. neutral/zinc/slate/gray) into dark #56575c alert/active fills.
  const tintBg = mixSurfaceTint(primary, surfaceBg, isDark ? 16 : 8);
  const tintBgHover = mixSurfaceTint(primary, surfaceBg, isDark ? 22 : 13);
  const tintBorder = mixSurfaceTint(primary, surfaceBg, isDark ? 36 : 24);
  const tintBorderHover = mixSurfaceTint(primary, surfaceBg, isDark ? 48 : 36);

  // Ensure accents stay >= 4.5:1 across cards, elevated tabs/segments, selected rows,
  // and tinted alerts (5.0 target leaves headroom for nested tinted avatars/badges).
  const accentSurfaces = [
    surfaceBg,
    elevatedSurfaceBg,
    segmentedSelectedBg,
    tintBg,
    tintBgHover,
  ];
  const readableAccent = ensureReadableOnSurfaces(primary, accentSurfaces, 5.0);
  const readableAccentHover = ensureReadableOnSurfaces(
    primary,
    accentSurfaces,
    isDark ? 5.8 : 5.6,
  );
  const readableAccentActive = ensureReadableOnSurfaces(
    primary,
    accentSurfaces,
    isDark ? 5.2 : 6.2,
  );
  const infoAccent = ensureReadableOnSurfaces(primary, [tintBg, surfaceBg], 4.8);

  // Ensure semantic success, warning, and error tokens remain clearly readable on
  // light/dark cards, tinted tag surfaces, alert banners, and required form asterisks.
  const rawSuccess = tokens.colorSuccess || '#52c41a';
  const successTintBg = mixSurfaceTint(rawSuccess, surfaceBg, isDark ? 14 : 8);
  const successTintBorder = mixSurfaceTint(
    rawSuccess,
    surfaceBg,
    isDark ? 34 : 28,
  );
  const readableSuccess = ensureReadableOnSurfaces(
    rawSuccess,
    [surfaceBg, successTintBg, isDark ? '#162312' : '#f0fff3'],
    isDark ? 6.8 : 4.6,
  );

  const rawWarning = tokens.colorWarning || '#faad14';
  const warningTintBg = isDark
    ? mixSurfaceTint(rawWarning, surfaceBg, 14)
    : '#fffbeb';
  const warningTintBorder = isDark
    ? mixSurfaceTint(rawWarning, surfaceBg, 38)
    : '#f59e0b';
  const readableWarning = ensureReadableOnSurfaces(
    rawWarning,
    [surfaceBg, warningTintBg, isDark ? '#2b2111' : '#fffdf0'],
    isDark ? 6.8 : 4.6,
  );

  const rawError = tokens.colorError || '#ff4d4f';
  const readableError = ensureReadableOnSurfaces(
    rawError,
    [surfaceBg, isDark ? '#2a1215' : '#f7f7f7'],
    isDark ? 6.8 : 4.8,
  );

  return {
    algorithm,
    components: {
      Alert: {
        colorInfo: infoAccent,
        colorWarning: readableWarning,
        colorWarningBg: warningTintBg,
        colorWarningBorder: warningTintBorder,
      },
      Button: {
        colorError: readableError,
        colorErrorText: readableError,
        colorLink: readableAccent,
        colorLinkActive: readableAccentActive,
        colorLinkHover: readableAccentHover,
        colorPrimary: resolvedPrimary,
        colorPrimaryActive: primaryStates.active,
        colorPrimaryHover: primaryStates.hover,
        colorTextLightSolid: primaryForeground,
      },
      Checkbox: {
        colorBorder: controlBorder,
        colorPrimary: resolvedPrimary,
        colorPrimaryHover: primaryStates.hover,
        colorWhite: primaryForeground,
      },
      DatePicker: {
        colorTextLightSolid: primaryForeground,
      },
      FloatButton: {
        colorTextLightSolid: primaryForeground,
      },
      Pagination: {
        colorPrimary: readableAccent,
        colorPrimaryHover: readableAccentHover,
      },
      Radio: {
        colorBorder: controlBorder,
        colorPrimary: readableAccent,
        colorPrimaryActive: readableAccentActive,
        colorPrimaryHover: readableAccentHover,
        colorTextLightSolid: primaryForeground,
      },
      Segmented: {
        itemColor: segmentedItemColor,
        itemHoverColor: segmentedItemHoverColor,
        itemSelectedBg: segmentedSelectedBg,
        itemSelectedColor: readableAccent,
        trackBg: segmentedTrackBg,
      },
      Select: {
        colorPrimary: readableAccent,
      },
      Steps: {
        colorTextLightSolid: primaryForeground,
      },
      Switch: {
        colorTextLightSolid: primaryForeground,
      },
      Table: {
        colorPrimary: readableAccent,
      },
      Tabs: {
        colorPrimary: readableAccent,
        colorPrimaryActive: readableAccentActive,
        colorPrimaryHover: readableAccentHover,
        inkBarColor: readableAccent,
        itemActiveColor: readableAccentActive,
        itemHoverColor: readableAccentHover,
        itemSelectedColor: readableAccent,
      },
    },
    token: {
      ...tokens,
      colorPrimary: seedPrimary,
      colorError: readableError,
      colorErrorText: readableError,
      colorIcon: isDark ? '#a1a7b3' : '#52525b',
      colorIconHover: isDark ? '#f8fafc' : '#18181b',
      colorInfo: infoAccent,
      colorInfoActive: readableAccentActive,
      colorInfoBg: tintBg,
      colorInfoBgHover: tintBgHover,
      colorInfoBorder: tintBorder,
      colorInfoBorderHover: tintBorderHover,
      colorInfoHover: readableAccentHover,
      colorInfoText: infoAccent,
      colorInfoTextActive: readableAccentActive,
      colorInfoTextHover: readableAccentHover,
      colorLink: readableAccent,
      colorLinkActive: readableAccentActive,
      colorLinkHover: readableAccentHover,
      colorPrimaryActive: primaryStates.active,
      colorPrimaryBg: tintBg,
      colorPrimaryBgHover: tintBgHover,
      colorPrimaryBorder: tintBorder,
      colorPrimaryBorderHover: tintBorderHover,
      colorPrimaryHover: primaryStates.hover,
      colorPrimaryText: readableAccent,
      colorPrimaryTextActive: readableAccentActive,
      colorPrimaryTextHover: readableAccentHover,
      colorSuccess: readableSuccess,
      colorSuccessBg: successTintBg,
      colorSuccessBorder: successTintBorder,
      colorSuccessText: readableSuccess,
      colorTextDescription: isDark ? '#a1a7b3' : '#52525b',
      colorTextDisabled: isDark ? '#9aa3b2' : '#575b63',
      colorTextPlaceholder: isDark ? '#8b92a1' : '#6b7280',
      colorTextQuaternary: isDark ? '#8b92a1' : '#6b7280',
      colorWarning: readableWarning,
      colorWarningBg: warningTintBg,
      colorWarningBorder: warningTintBorder,
      colorWarningText: readableWarning,
      controlItemBgActive: tintBg,
      controlItemBgActiveHover: tintBgHover,
    },
  };
}
