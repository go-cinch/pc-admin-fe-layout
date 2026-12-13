import { userCache } from '@vben/utils/cache';

import { acknowledgeDraft, readDraft, writeDraft } from './preference-drafts';

type PreferenceField = 'language' | 'timezone';
const day = 86_400_000;

export function pendingSelection(
  field: PreferenceField,
  acceptedAt = Date.now(),
) {
  const entry = readDraft(field);
  if (!entry) return;
  if (
    typeof entry.value === 'string' &&
    entry.value &&
    Number.isFinite(entry.changed_at) &&
    entry.changed_at <= Date.now() &&
    acceptedAt - entry.changed_at <= day
  ) {
    return {
      value: entry.value,
      changed_at: entry.changed_at,
      ...(entry.authenticated ? { authenticated: true as const } : {}),
    };
  }
  acknowledgeDraft(field, entry);
}

interface Options {
  fallback: () => string;
  cached?: () => string | undefined;
  remember?: (value: string) => void;
  field: PreferenceField;
  current: () => string;
  resolve: (value: string) => string;
  apply: (value: string) => Promise<void> | void;
  save: (value: string) => Promise<void>;
}

/** Language and timezone share backend-first incremental merge, ordered writes and stale-session protection. */
export function createGlobalPreferenceSync(options: Options) {
  let revision = 0;
  let confirmedManual: undefined | { value: string; isCurrent: () => boolean };
  let writes = Promise.resolve();
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = writes.then(work);
    writes = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  function select(
    value: string,
    authenticated: boolean,
    isCurrent: () => boolean,
  ) {
    const selectionRevision = ++revision;
    if (value && options.resolve(value) === value) {
      options.remember?.(value);
    }
    if (!authenticated) {
      writeDraft(options.field, { value, changed_at: Date.now() });
      return Promise.resolve();
    }
    confirmedManual = undefined;
    if (userCache.account) {
      writeDraft(options.field, {
        value,
        changed_at: Date.now(),
        authenticated: true,
      });
    }
    const pending = pendingSelection(options.field);
    return enqueue(async () => {
      if (!isCurrent()) return;
      await options.save(value);
      if (isCurrent() && revision === selectionRevision)
        confirmedManual = { value, isCurrent };
      if (isCurrent() && pending) acknowledgeDraft(options.field, pending);
    });
  }
  function sync(
    saved: string | undefined,
    isCurrent: () => boolean,
    acceptedAt = Date.now(),
  ) {
    const started = revision;
    return enqueue(async () => {
      if (!isCurrent() || started !== revision) return false;
      const pending = pendingSelection(options.field, acceptedAt);
      const selected =
        pending && options.resolve(pending.value) === pending.value
          ? pending
          : undefined;
      if (pending && !selected) acknowledgeDraft(options.field, pending);
      const authenticatedRetry = selected?.authenticated ? selected : undefined;
      const guestSelected =
        selected && !selected.authenticated ? selected : undefined;
      // /info may have started before a just-completed manual write. Its older
      // snapshot cannot undo a confirmed selection belonging to this session.
      const manual =
        !authenticatedRetry && confirmedManual?.isCurrent()
          ? confirmedManual.value
          : undefined;
      const savedValid =
        saved && options.resolve(saved) === saved ? saved : undefined;
      const rawCached = options.cached?.();
      const cachedValid =
        rawCached && options.resolve(rawCached) === rawCached
          ? rawCached
          : undefined;
      const value = options.resolve(
        manual ||
          authenticatedRetry?.value ||
          savedValid ||
          guestSelected?.value ||
          cachedValid ||
          options.fallback(),
      );
      if (!manual) {
        if (authenticatedRetry) {
          await options.save(value);
          if (!isCurrent()) return false;
          acknowledgeDraft(options.field, authenticatedRetry);
        } else if (savedValid) {
          if (guestSelected) acknowledgeDraft(options.field, guestSelected);
        } else {
          await options.save(value);
          if (!isCurrent()) return false;
          if (guestSelected) acknowledgeDraft(options.field, guestSelected);
        }
      }
      if (started !== revision || !isCurrent()) return false;
      if (options.current() !== value) await options.apply(value);
      options.remember?.(value);
      return isCurrent() && started === revision;
    });
  }
  return { select, sync };
}
