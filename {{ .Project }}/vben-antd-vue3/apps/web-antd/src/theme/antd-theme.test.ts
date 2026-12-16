import { BUILT_IN_THEME_PRESETS } from '@vben/preferences';
import { getContrastRatio } from '@vben/utils';

import { theme } from 'ant-design-vue';
import formatToken from 'ant-design-vue/es/theme/util/alias';
import { describe, expect, it } from 'vitest';

import { buildAntdThemeConfig } from './antd-theme';

const CUSTOM_PRIMARIES = [
  '#000000',
  '#ffffff',
  '#facc15',
  '#f59e0b',
  '#06b6d4',
  '#38bdf8',
  '#1e1b4b',
  '#10b981',
];

function resolveFormattedToken(config: ReturnType<typeof buildAntdThemeConfig>) {
  const seed = {
    ...theme.defaultSeed,
    ...config.token,
  };
  const algorithm = config.algorithm[0] ?? theme.defaultAlgorithm;
  const derivative = algorithm(seed);
  return formatToken({
    ...derivative,
    override: config.token,
  });
}

describe('buildAntdThemeConfig contrast guarantees', () => {
  it('ensures readable alerts, buttons, links, tabs, and active items across all presets and custom colors', () => {
    const cases: Array<{
      darkPrimary: string;
      lightPrimary: string;
      name: string;
    }> = [
      ...BUILT_IN_THEME_PRESETS.filter((preset) => preset.type !== 'custom').map(
        (preset) => ({
          darkPrimary:
            preset.darkPrimaryColor || preset.primaryColor || preset.color,
          lightPrimary: preset.primaryColor || preset.color,
          name: preset.type,
        }),
      ),
      ...CUSTOM_PRIMARIES.map((color) => ({
        darkPrimary: color,
        lightPrimary: color,
        name: `custom(${color})`,
      })),
    ];

    for (const isDark of [false, true]) {
      const mode = isDark ? 'dark' : 'light';
      const colorBgContainer = isDark ? '#1d1f23' : '#ffffff';
      const colorBgBase = isDark ? '#1d1f23' : '#ffffff';
      const colorTextBase = isDark ? '#f2f2f2' : '#0a0a0a';

      for (const item of cases) {
        const colorPrimary = isDark ? item.darkPrimary : item.lightPrimary;
        const label = `${item.name} [${mode}]`;
        const config = buildAntdThemeConfig({
          compact: false,
          isDark,
          tokens: {
            colorBgBase,
            colorBgContainer,
            colorInfo: colorPrimary,
            colorPrimary,
            colorTextBase,
          },
        });
        const formatted = resolveFormattedToken(config);

        // Info Alert & tinted active backgrounds must never become dark-on-dark
        expect(
          getContrastRatio(formatted.colorText, formatted.colorInfoBg),
          `${label} Alert text on colorInfoBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(config.components.Alert.colorInfo, formatted.colorInfoBg),
          `${label} Alert icon on colorInfoBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorText, formatted.colorPrimaryBg),
          `${label} Text on colorPrimaryBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorText, formatted.controlItemBgActive),
          `${label} Text on controlItemBgActive`,
        ).toBeGreaterThanOrEqual(4.5);

        // Primary solid button text must meet WCAG AA (>= 4.5:1) on resolved primary, hover, and active fills
        const buttonFg = config.components.Button.colorTextLightSolid;
        const buttonBg = config.components.Button.colorPrimary;
        const buttonHoverBg = config.components.Button.colorPrimaryHover;
        const buttonActiveBg = config.components.Button.colorPrimaryActive;
        expect(
          getContrastRatio(buttonFg, buttonBg),
          `${label} Primary button text on Button colorPrimary`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(buttonFg, buttonHoverBg),
          `${label} Primary button hover text`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(buttonFg, buttonActiveBg),
          `${label} Primary button active text`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(buttonBg, colorBgContainer),
          `${label} Primary button separation from card surface`,
        ).toBeGreaterThanOrEqual(1.55);
        expect(
          getContrastRatio(config.components.Checkbox.colorBorder, colorBgContainer),
          `${label} Unchecked checkbox border contrast`,
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          getContrastRatio(
            config.components.Segmented.itemColor,
            config.components.Segmented.trackBg,
          ),
          `${label} Unselected Segmented item contrast`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(
            config.components.Segmented.itemSelectedColor,
            config.components.Segmented.itemSelectedBg,
          ),
          `${label} Selected Segmented item text contrast`,
        ).toBeGreaterThanOrEqual(4.5);
        if (isDark) {
          expect(
            getContrastRatio(
              config.components.Segmented.itemSelectedBg,
              config.components.Segmented.trackBg,
            ),
            `${label} Dark Segmented active pill vs track contrast`,
          ).toBeGreaterThanOrEqual(1.3);
        }

        // Default/dashed hover text token and Warning Alert / Icon contrast
        expect(
          getContrastRatio(formatted.colorPrimaryTextHover, colorBgContainer),
          `${label} Default button hover accent text`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(config.components.Alert.colorWarning, config.components.Alert.colorWarningBg),
          `${label} Warning Alert icon on colorWarningBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorIcon, colorBgContainer),
          `${label} Input icon contrast (eye-invisible)`,
        ).toBeGreaterThanOrEqual(3.0);

        // Links, primary text, active tabs, and Radio buttons must meet WCAG AA
        // on card, elevated segmented/tab, and tinted alert surfaces
        const elevatedBg = isDark ? '#2e3033' : '#f4f4f5';
        expect(
          getContrastRatio(formatted.colorLink, colorBgContainer),
          `${label} colorLink`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorLink, formatted.colorInfoBg),
          `${label} colorLink on colorInfoBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorPrimaryText, elevatedBg),
          `${label} colorPrimaryText on elevated surface`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(config.components.Tabs.itemSelectedColor, elevatedBg),
          `${label} Tabs itemSelectedColor`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(config.components.Radio.colorPrimary, colorBgContainer),
          `${label} Radio colorPrimary`,
        ).toBeGreaterThanOrEqual(4.5);

        // Semantic success tags, danger links, placeholders, and descriptions must stay readable
        expect(
          getContrastRatio(formatted.colorSuccess, formatted.colorSuccessBg),
          `${label} colorSuccess on colorSuccessBg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorError, colorBgContainer),
          `${label} colorError on card`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorTextPlaceholder, colorBgContainer),
          `${label} colorTextPlaceholder`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(formatted.colorTextDescription, colorBgContainer),
          `${label} colorTextDescription`,
        ).toBeGreaterThanOrEqual(4.5);

        // Global colorTextLightSolid must remain white so dark Tooltips and red Badges stay readable
        expect(formatted.colorTextLightSolid).toBe('#fff');
      }
    }
  });
});
