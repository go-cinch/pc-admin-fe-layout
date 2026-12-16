import { useSyncExternalStore } from "react";
import { apiRequest } from "@/api/client";
import i18n, { defaultNS, resources } from "./index";

interface Catalog {
  default_locale: string;
  locales: { tag: string; name: string; enabled: boolean }[];
  group_order?: string[];
  messages: Record<string, { frontend?: Record<string, unknown> }>;
}

type CatalogResponse = Omit<Catalog, "messages"> & {
  messages?: Catalog["messages"];
  frontend_messages?: Record<string, Record<string, unknown>>;
};

const listeners = new Set<() => void>();
const bundledResources = structuredClone(resources);
let catalog: Catalog | undefined;
let pending: Promise<Catalog> | undefined;
let lastSnapshot = "";

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePublicCatalog() {
  return useSyncExternalStore(subscribe, () => catalog);
}

export function catalogLanguages() {
  return catalog?.locales ?? [];
}

export function catalogDefaultLocale() {
  return catalog?.default_locale || "zh-CN";
}

export function loadCatalogMessages() {
  return catalog ? Promise.resolve(catalog) : fetchCatalog();
}

export function refreshCatalogMessages() {
  // The response after a committed write must come from a request started after it.
  return pending ? pending.then(fetchCatalog, fetchCatalog) : fetchCatalog();
}

function fetchCatalog() {
  pending ??= apiRequest<CatalogResponse>(
    "/pub/i18n?f=default_locale,locales,group_order,frontend_messages",
    { auth: false },
  )
    .then(({ frontend_messages, messages, ...metadata }) => {
      const next = {
        ...metadata,
        messages: messages ?? Object.fromEntries(
          Object.entries(frontend_messages ?? {}).map(([tag, frontend]) => [tag, { frontend }]),
        ),
      };
      const snapshot = JSON.stringify(next);
      if (catalog && lastSnapshot === snapshot) return catalog;

      for (const [code, locale] of [["en", "en-US"], ["zh", "zh-CN"]] as const) {
        const frontend = next.messages[locale]?.frontend;
        if (JSON.stringify(frontend) === JSON.stringify(catalog?.messages[locale]?.frontend)) continue;
        // Rebuild from bundled translations so cleared and renamed catalog keys are removed.
        i18n.removeResourceBundle(code, defaultNS);
        i18n.addResourceBundle(code, defaultNS, bundledResources[code].common);
        if (frontend) i18n.addResourceBundle(code, defaultNS, frontend, true, true);
      }
      catalog = next;
      lastSnapshot = snapshot;
      for (const listener of listeners) listener();
      return next;
    })
    .finally(() => { pending = undefined; });
  return pending;
}
