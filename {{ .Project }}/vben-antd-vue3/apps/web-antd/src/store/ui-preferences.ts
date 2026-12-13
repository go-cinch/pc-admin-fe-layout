import type { UserPreferenceChange } from '@vben/preferences';

import type { LoginPagePreferences } from './login-page-preferences';
import type { PreferenceDraft } from './preference-drafts';
import type { PreferenceValue, UIPreferences } from './ui-preferences-contract';

import { userCache } from '@vben/utils/cache';

import { updateUIPreferencesApi } from '#/api/core/user';

import {
  clearLoginPageUIPreferences,
  extractLoginPageUIPreferences,
  getLoginPagePreferences,
  updateLoginPagePreferences,
} from './login-page-preferences';
import { acknowledgeDraft, readDraft, writeDraft } from './preference-drafts';
import {
  applyUIPreferences,
  bundledUIDefaults,
  expandPreferences,
  flattenPreferences,
  overlayPreferences,
  setUIDefaults,
  userPreferencePatch,
} from './ui-preferences-contract';

const day = 86_400_000;
type PendingValues = Record<string, PreferenceDraft>;
let defaults: UIPreferences | undefined;

function samePreferenceValue(
  left: null | PreferenceValue | undefined,
  right: null | PreferenceValue | undefined,
) {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => item === right[index])
    );
  }
  return false;
}

function rememberResolvedLoginPageUI(
  resolved: UIPreferences,
  defaultsValue: UIPreferences,
) {
  const existing = getLoginPagePreferences();
  const flatResolved = flattenPreferences(resolved);
  const flatDefaults = flattenPreferences(defaultsValue);
  const nextApp: LoginPagePreferences['app'] = {};
  const nextTheme: LoginPagePreferences['theme'] = {};
  const authPageLayout = flatResolved['app.auth_page_layout'];
  if (
    typeof authPageLayout === 'string' &&
    authPageLayout &&
    (!samePreferenceValue(authPageLayout, flatDefaults['app.auth_page_layout']) ||
      existing?.app?.authPageLayout)
  ) {
    nextApp.authPageLayout = authPageLayout as NonNullable<
      LoginPagePreferences['app']
    >['authPageLayout'];
  }
  const mode = flatResolved['theme.mode'];
  if (
    typeof mode === 'string' &&
    mode &&
    (!samePreferenceValue(mode, flatDefaults['theme.mode']) ||
      existing?.theme?.mode)
  ) {
    nextTheme.mode = mode as NonNullable<LoginPagePreferences['theme']>['mode'];
  }
  const builtinType = flatResolved['theme.builtin_type'];
  const colorPrimary = flatResolved['theme.color_primary'];
  const colorDiffers =
    !samePreferenceValue(builtinType, flatDefaults['theme.builtin_type']) ||
    !samePreferenceValue(colorPrimary, flatDefaults['theme.color_primary']);
  if (
    typeof builtinType === 'string' &&
    builtinType &&
    (colorDiffers || existing?.theme?.builtinType)
  ) {
    nextTheme.builtinType = builtinType as NonNullable<
      LoginPagePreferences['theme']
    >['builtinType'];
  }
  if (
    typeof colorPrimary === 'string' &&
    colorPrimary &&
    (colorDiffers || existing?.theme?.colorPrimary)
  ) {
    nextTheme.colorPrimary = colorPrimary;
  }
  if (Object.keys(nextApp).length > 0 || Object.keys(nextTheme).length > 0) {
    updateLoginPagePreferences({
      ...(Object.keys(nextApp).length > 0 ? { app: nextApp } : {}),
      ...(Object.keys(nextTheme).length > 0 ? { theme: nextTheme } : {}),
    });
  }
}

function readPending(acceptedAt = Date.now()): PendingValues {
  const allowed = flattenPreferences(currentDefaults());
  const valid: PendingValues = {};
  for (const [key, fallback] of Object.entries(allowed)) {
    const entry = readDraft(key);
    if (!entry) continue;
    if (
      Number.isFinite(entry.changed_at) &&
      entry.changed_at <= Date.now() &&
      acceptedAt - entry.changed_at <= day &&
      (entry.value === null || typeof entry.value === typeof fallback) &&
      (typeof entry.value !== 'object' ||
        entry.value === null ||
        (Array.isArray(entry.value) &&
          entry.value.every((item) => typeof item === 'string')))
    )
      valid[key] = entry;
    else acknowledgeDraft(key, entry);
  }
  return valid;
}
function currentDefaults() {
  return defaults ?? bundledUIDefaults();
}
function configureDefaults(value?: UIPreferences) {
  if (value) {
    defaults = structuredClone(value);
    setUIDefaults(value);
  }
}
function valuesOf(entries: PendingValues) {
  return Object.fromEntries(
    Object.entries(entries).map(([key, entry]) => [key, entry.value]),
  );
}

export function initializeUIPreferences(value?: UIPreferences) {
  configureDefaults(value);
  const base = currentDefaults();
  const inherited = userPreferencePatch({
    preferences: getLoginPagePreferences(),
  });
  const pending = readPending();
  applyUIPreferences(
    overlayPreferences(
      overlayPreferences(base, inherited, base),
      expandPreferences(valuesOf(pending)),
      base,
    ),
  );
}

/** Local user actions are immediate; only their sparse patches enter this serialized writer. */
export function createUIPreferenceSync() {
  let pending: Record<string, null | PreferenceValue> = {};
  let anonymous: PendingValues = {};
  let resetPending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flight: Promise<void> | undefined;
  let generation = 0;
  let isCurrent = () => false;
  let latestSaved: UIPreferences | undefined;
  let inFlightValues: Record<string, null | PreferenceValue> = {};
  let inFlightReset = false;

  function applyServer(value: UIPreferences) {
    const base = resetPending || inFlightReset ? currentDefaults() : value;
    const changes = resetPending ? pending : { ...inFlightValues, ...pending };
    applyUIPreferences(
      overlayPreferences(base, expandPreferences(changes), currentDefaults()),
    );
  }

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (flight) {
      await flight;
      return flush();
    }
    if ((!resetPending && Object.keys(pending).length === 0) || !isCurrent())
      return;
    const revision = generation;
    const current = isCurrent;
    const changes = pending;
    const acknowledgements = anonymous;
    let needsReset = resetPending;
    inFlightValues = changes;
    inFlightReset = needsReset;
    pending = {};
    anonymous = {};
    resetPending = false;
    const request = (async () => {
      let result: undefined | { ui_preferences: { vben_pc: UIPreferences } };
      try {
        if (needsReset) {
          result = await updateUIPreferencesApi(null);
          needsReset = false;
          if (revision !== generation || !current()) return;
        }
        if (Object.keys(changes).length > 0)
          result = await updateUIPreferencesApi(expandPreferences(changes));
        if (revision !== generation || !current()) return;
        inFlightValues = {};
        inFlightReset = false;
        for (const [key, entry] of Object.entries(acknowledgements))
          acknowledgeDraft(key, entry);
        if (result) {
          latestSaved = result.ui_preferences.vben_pc;
          applyServer(latestSaved);
          rememberResolvedLoginPageUI(latestSaved, currentDefaults());
        }
      } catch (error) {
        if (revision === generation && current() && !resetPending) {
          pending = { ...changes, ...pending };
          anonymous = { ...acknowledgements, ...anonymous };
          resetPending = needsReset;
        }
        throw error;
      }
    })();
    flight = request;
    try {
      await request;
    } finally {
      if (flight === request) flight = undefined;
      if (revision === generation) {
        inFlightValues = {};
        inFlightReset = false;
      }
    }
  }

  function select(
    change: UserPreferenceChange,
    authenticated: boolean,
    current: () => boolean,
  ) {
    const patch = change.reset
      ? Object.fromEntries(
          Object.keys(flattenPreferences(currentDefaults())).map((key) => [
            key,
            null,
          ]),
        )
      : flattenPreferences(userPreferencePatch(change));
    if (!change.reset && Object.keys(patch).length === 0) return;
    if (change.reset) {
      clearLoginPageUIPreferences();
    } else {
      const loginUI = extractLoginPageUIPreferences(change.preferences);
      if (loginUI) updateLoginPagePreferences(loginUI);
    }
    if (!authenticated) {
      for (const [key, value] of Object.entries(patch))
        writeDraft(key, { value, changed_at: Date.now() });
      return;
    }
    isCurrent = current;
    if (userCache.account) {
      for (const [key, value] of Object.entries(patch)) {
        const draft: PreferenceDraft = {
          value,
          changed_at: Date.now(),
          authenticated: true,
        };
        writeDraft(key, draft);
        anonymous[key] = draft;
      }
    }
    if (change.reset) {
      pending = {};
      anonymous = readPending();
      resetPending = true;
    } else pending = { ...pending, ...patch };
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void flush().catch(() => {
        /* Request client reports failures; retain edits for retry. */
      });
    }, 250);
  }

  async function sync(
    effective: UIPreferences | undefined,
    current: () => boolean,
    acceptedAt: number,
    base?: UIPreferences,
  ) {
    if (!current()) return;
    configureDefaults(base);
    isCurrent = current;
    const defaultsValue = currentDefaults();
    const saved = latestSaved ?? effective ?? defaultsValue;
    const hasActiveEdit = (key: string) =>
      resetPending ||
      inFlightReset ||
      Object.hasOwn(pending, key) ||
      Object.hasOwn(inFlightValues, key);

    const recent = readPending(acceptedAt);
    for (const [key, entry] of Object.entries(recent)) {
      if (hasActiveEdit(key)) continue;
      pending[key] = entry.value;
      anonymous[key] = entry;
    }

    applyServer(saved);
    await flush();
    if (current()) {
      const resolved =
        latestSaved ??
        overlayPreferences(saved, expandPreferences(pending), defaultsValue);
      rememberResolvedLoginPageUI(resolved, defaultsValue);
    }
  }

  function applyPendingSelection(acceptedAt = Date.now()) {
    const base = currentDefaults();
    const inherited = flattenPreferences(
      userPreferencePatch({ preferences: getLoginPagePreferences() }),
    );
    const recent = readPending(acceptedAt);
    const merged: Record<string, null | PreferenceValue> = { ...inherited };
    for (const [path, entry] of Object.entries(recent)) {
      merged[path] = entry.value;
    }
    const patch: UIPreferences = {};
    for (const [path, value] of Object.entries(merged)) {
      const [group, key] = path.split('.') as [string, string];
      const next = value ?? base[group]?.[key];
      if (next !== undefined) (patch[group] ??= {})[key] = next;
    }
    if (Object.keys(patch).length > 0) applyUIPreferences(patch);
  }

  function reset() {
    generation++;
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = {};
    anonymous = {};
    resetPending = false;
    latestSaved = undefined;
    inFlightValues = {};
    inFlightReset = false;
    isCurrent = () => false;
  }
  return { applyPendingSelection, select, sync, flush, reset };
}
