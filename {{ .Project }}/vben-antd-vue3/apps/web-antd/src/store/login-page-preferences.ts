import type { DeepPartial } from '@vben/types';
import type { Preferences } from '@vben/preferences';

import { preferences } from '@vben/preferences';
import { userCache } from '@vben/utils/cache';

export interface LoginPagePreferences {
  app?: Partial<
    Pick<Preferences['app'], 'authPageLayout' | 'locale' | 'timezone'>
  >;
  theme?: Partial<
    Pick<Preferences['theme'], 'builtinType' | 'colorPrimary' | 'mode'>
  >;
}

const cacheKey = 'login-page-preferences';

function cleanSection<T extends Record<string, unknown>>(
  section?: T,
): Partial<T> | undefined {
  if (!section) return undefined;
  const entries = Object.entries(section).filter(
    ([, value]) => typeof value === 'string' && value.length > 0,
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as Partial<T>) : undefined;
}

export function getLoginPagePreferences() {
  return userCache.anonymous().get<LoginPagePreferences>(cacheKey);
}

export function updateLoginPagePreferences(updates: LoginPagePreferences) {
  const previous = getLoginPagePreferences() ?? {};
  const app = cleanSection({ ...previous.app, ...updates.app });
  const theme = cleanSection({ ...previous.theme, ...updates.theme });
  if (!app && !theme) {
    userCache.anonymous().removeItem(cacheKey);
    return;
  }
  userCache.anonymous().set<LoginPagePreferences>(cacheKey, {
    ...(app ? { app } : {}),
    ...(theme ? { theme } : {}),
  });
}

export function clearLoginPageUIPreferences() {
  const previous = getLoginPagePreferences();
  if (!previous) return;
  const { authPageLayout: _layout, ...restApp } = previous.app ?? {};
  const app = cleanSection(restApp);
  if (!app) {
    userCache.anonymous().removeItem(cacheKey);
    return;
  }
  userCache.anonymous().set<LoginPagePreferences>(cacheKey, { app });
}

export function extractLoginPageUIPreferences(
  input?: DeepPartial<Preferences>,
): LoginPagePreferences | undefined {
  if (!input) return undefined;
  const app = cleanSection<NonNullable<LoginPagePreferences['app']>>({
    authPageLayout: input.app?.authPageLayout,
  });
  const theme = cleanSection<NonNullable<LoginPagePreferences['theme']>>({
    builtinType:
      typeof input.theme?.builtinType === 'string'
        ? (input.theme.builtinType as NonNullable<
            LoginPagePreferences['theme']
          >['builtinType'])
        : undefined,
    colorPrimary: input.theme?.colorPrimary,
    mode: input.theme?.mode,
  });
  if (!app && !theme) return undefined;
  return {
    ...(app ? { app } : {}),
    ...(theme ? { theme } : {}),
  };
}

export function rememberLoginPagePreferences() {
  const { authPageLayout, locale, timezone } = preferences.app;
  const { builtinType, colorPrimary, mode } = preferences.theme;
  userCache.anonymous().set<LoginPagePreferences>(cacheKey, {
    app: { authPageLayout, locale, timezone },
    theme: { builtinType, colorPrimary, mode },
  });
}
