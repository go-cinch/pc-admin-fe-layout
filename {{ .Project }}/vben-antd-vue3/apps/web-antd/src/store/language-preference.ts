import { loadLocaleMessages } from '@vben/locales';
import {
  preferences,
  preferencesManager,
  updatePreferences,
} from '@vben/preferences';

import { updateUserLanguageApi } from '#/api/core/user';
import { resolveCatalogLocale, systemLocale } from '#/locales/catalog';

import {
  createGlobalPreferenceSync,
  pendingSelection,
} from './global-preference';
import {
  getLoginPagePreferences,
  updateLoginPagePreferences,
} from './login-page-preferences';

async function applyLanguage(locale: string) {
  updatePreferences({ app: { locale } });
  await loadLocaleMessages(locale);
}

export function createLanguagePreferenceSync() {
  const sync = createGlobalPreferenceSync({
    fallback: () =>
      systemLocale(preferencesManager.getInitialPreferences().app.locale),
    cached: () => getLoginPagePreferences()?.app?.locale,
    remember: (locale) => updateLoginPagePreferences({ app: { locale } }),
    field: 'language',
    current: () => preferences.app.locale,
    resolve: resolveCatalogLocale,
    save: updateUserLanguageApi,
    apply: applyLanguage,
  });
  return {
    ...sync,
    async applyPendingSelection(acceptedAt: number) {
      const locale =
        pendingSelection('language', acceptedAt)?.value ??
        getLoginPagePreferences()?.app?.locale;
      if (
        locale &&
        locale !== preferences.app.locale &&
        resolveCatalogLocale(locale) === locale
      ) {
        await applyLanguage(locale);
      }
    },
  };
}
