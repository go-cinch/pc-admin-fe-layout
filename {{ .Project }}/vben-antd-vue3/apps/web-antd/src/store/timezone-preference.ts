import { preferences, updatePreferences } from '@vben/preferences';
import { setCurrentTimezone } from '@vben/utils';

import { updateUserTimezoneApi } from '#/api/core/user';

import {
  createGlobalPreferenceSync,
  pendingSelection,
} from './global-preference';
import {
  getLoginPagePreferences,
  updateLoginPagePreferences,
} from './login-page-preferences';

export function isValidTimezone(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value === 'Local' ||
    !/^[A-Za-z][\w+./-]*$/.test(value)
  )
    return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function systemTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
function resolveTimezone(value: string) {
  return isValidTimezone(value) ? value : systemTimezone();
}
function applyTimezone(timezone: string) {
  // Update date formatting immediately; the store watcher also updates the selector.
  setCurrentTimezone(timezone);
  updatePreferences({ app: { timezone } });
}

export function initializeTimezonePreference() {
  const pending = pendingSelection('timezone');
  const inherited = getLoginPagePreferences()?.app?.timezone;
  const timezone =
    pending && isValidTimezone(pending.value) ? pending.value : inherited;
  applyTimezone(resolveTimezone(timezone ?? ''));
}

export function createTimezonePreferenceSync() {
  const sync = createGlobalPreferenceSync({
    fallback: systemTimezone,
    cached: () => getLoginPagePreferences()?.app?.timezone,
    remember: (timezone) => {
      if (isValidTimezone(timezone))
        updateLoginPagePreferences({ app: { timezone } });
    },
    field: 'timezone',
    current: () => preferences.app.timezone,
    resolve: resolveTimezone,
    save: updateUserTimezoneApi,
    apply: applyTimezone,
  });
  return {
    ...sync,
    applyPendingSelection(acceptedAt: number) {
      const timezone =
        pendingSelection('timezone', acceptedAt)?.value ??
        getLoginPagePreferences()?.app?.timezone;
      if (
        timezone &&
        timezone !== preferences.app.timezone &&
        isValidTimezone(timezone)
      ) {
        applyTimezone(timezone);
      }
    },
  };
}
