import type { SystemProperties } from '#/api/core/auth';

import { computed, shallowRef } from 'vue';

import { setSupportLanguages } from '@vben/constants';

import { getSystemPropertiesApi } from '#/api/core/auth';

const DEFAULT_MSG_BROADCAST_EXPIRY_DAYS = 90;
const properties = shallowRef<SystemProperties>();
export const emailEnabled = computed(
  () => properties.value?.email_enabled === true,
);
export const totpEnabled = computed(
  () => properties.value?.totp_enabled === true,
);
export const msgBroadcastExpiryDays = computed(
  () =>
    properties.value?.msg_broadcast_expiry_days ??
    DEFAULT_MSG_BROADCAST_EXPIRY_DAYS,
);
let snapshot: Promise<SystemProperties | undefined> | undefined;
let loading = false;

async function refreshProperties() {
  let next: SystemProperties | undefined;
  try {
    const result = await getSystemPropertiesApi();
    if (
      typeof result?.registration_enabled === 'boolean' ||
      typeof result?.email_enabled === 'boolean' ||
      typeof result?.totp_enabled === 'boolean'
    ) {
      const locales = Array.isArray(result.locales)
        ? result.locales.filter(
            (item) =>
              item?.enabled === true &&
              typeof item.tag === 'string' &&
              item.tag &&
              typeof item.name === 'string',
          )
        : [];
      const validLanguages = locales.some(
        (item) => item.tag === result.default_locale,
      );
      if (validLanguages)
        setSupportLanguages(
          locales.map((item) => ({ label: item.name, value: item.tag })),
        );
      const msgBroadcastExpiryDaysValue =
        typeof result.msg_broadcast_expiry_days === 'number' &&
        Number.isInteger(result.msg_broadcast_expiry_days) &&
        result.msg_broadcast_expiry_days > 0
          ? result.msg_broadcast_expiry_days
          : undefined;
      next = {
        ...(result.ui_preferences?.vben_pc
          ? { ui_preferences: result.ui_preferences }
          : {}),
        ...(validLanguages
          ? { locales, default_locale: result.default_locale }
          : {}),
        ...(msgBroadcastExpiryDaysValue === undefined
          ? {}
          : { msg_broadcast_expiry_days: msgBroadcastExpiryDaysValue }),
        registration_enabled: result.registration_enabled === true,
        email_enabled: result.email_enabled === true,
        totp_enabled: result.totp_enabled === true,
      };
    }
  } catch {
    // Keep password login available when the public settings cannot be loaded.
  }
  properties.value = next;
  return properties.value;
}

// Navigation shares a snapshot; completed login revalidates the deployment flags.
export function loadSystemProperties(options: { fresh?: boolean } = {}) {
  if (!snapshot || (options.fresh && !loading)) {
    loading = true;
    snapshot = refreshProperties().finally(() => {
      loading = false;
    });
  }
  return snapshot;
}
