// @vitest-environment node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { viteInjectAppLoadingPlugin } from './index';

const pluginDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(pluginDir, '../../../../..');

function normalizeCssValue(value: string) {
  return value.replaceAll(/\s+/g, ' ').replaceAll(/\s*,\s*/g, ', ').trim();
}

function readDesignTokenFontFamily() {
  const defaultTokensPath = resolve(
    workspaceRoot,
    'packages/@core/base/design/src/design-tokens/default.css',
  );
  const content = readFileSync(defaultTokensPath, 'utf8');
  const match = content.match(/--font-family:\s*([\s\S]*?);/);
  if (!match?.[1]) {
    throw new Error('Could not find --font-family in design-tokens/default.css');
  }
  return normalizeCssValue(match[1]);
}

describe('viteInjectAppLoadingPlugin', () => {
  it.each(['default-loading.html', 'default-loading-antd.html'])(
    'matches design-token font-family and root typography rules in %s',
    (templateName) => {
      const expectedFontFamily = readDesignTokenFontFamily();
      const html = readFileSync(resolve(pluginDir, templateName), 'utf8');
      const htmlRuleMatch = html.match(/html\s*\{([\s\S]*?)\}/);
      expect(htmlRuleMatch?.[1]).toBeTruthy();

      const htmlRule = htmlRuleMatch?.[1] ?? '';
      const fontFamilyMatch = htmlRule.match(
        /font-family:\s*var\(\s*--font-family\s*,\s*([\s\S]*?)\)\s*;/,
      );
      expect(fontFamilyMatch?.[1]).toBeTruthy();
      expect(normalizeCssValue(fontFamilyMatch?.[1] ?? '')).toBe(
        expectedFontFamily,
      );
      expect(htmlRule).toContain('font-variation-settings: normal;');
      expect(htmlRule).toContain('font-synthesis-weight: none;');
      expect(htmlRule).toContain('line-height: 1.15;');
      expect(htmlRule).toContain('text-rendering: optimizelegibility;');
    },
  );

  it('injects the loading style with the app font stack into body', async () => {
    const plugin = await viteInjectAppLoadingPlugin(
      true,
      {},
      '__nonexistent_loading__.html',
    );
    expect(plugin).toBeDefined();
    if (!plugin || typeof plugin !== 'object' || !('transformIndexHtml' in plugin)) {
      throw new TypeError('Expected Vite plugin with transformIndexHtml');
    }

    const transform = plugin.transformIndexHtml;
    const handler = typeof transform === 'function' ? transform : transform?.handler;
    if (typeof handler !== 'function') {
      throw new TypeError('Expected transformIndexHtml handler');
    }

    const result = await handler.call(
      undefined as never,
      '<!doctype html><html><body><div id="app"></div></body></html>',
      {} as never,
    );

    expect(typeof result).toBe('string');
    expect(result).toContain('data-app-loading="inject-css"');
    expect(result).toContain('font-family: var(');
    expect(result).toContain('--font-family');
    expect(result).toContain('id="__app-loading__"');
  });
});
