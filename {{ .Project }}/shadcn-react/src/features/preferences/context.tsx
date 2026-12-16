'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/auth-context';
import { request } from '@/features/auth/api';
import { loadOptions } from '@/features/auth/public-options';
import {
  clearLoginPageUIPreferences,
  client,
  extractLoginPageUI,
  freshEdits,
  overlay,
  readLoginPagePreferences,
  resolveIncrementalUIPatch,
  writeLoginPagePreferences,
  type Settings,
  type Edits
} from './model';

const anonymousKey = client + ':anonymous-edits';
const loginLayoutKey = client + ':login-layout';
const readEdits = (): Edits => {
  try {
    return JSON.parse(localStorage.getItem(anonymousKey) || '{}') || {};
  } catch {
    return {};
  }
};
const readLoginLayout = (): string | undefined => {
  try {
    const value = localStorage.getItem(loginLayoutKey);
    return value === 'panel-left' || value === 'panel-center' || value === 'panel-right'
      ? value
      : undefined;
  } catch {
    return undefined;
  }
};
const writeLoginLayout = (value: unknown) => {
  try {
    if (value === 'panel-left' || value === 'panel-center' || value === 'panel-right')
      localStorage.setItem(loginLayoutKey, value);
  } catch {
    /* Optional device display cache. */
  }
};

const Context = createContext<
  | {
      settings: Settings;
      change: (patch: Settings) => void;
      applyRemoteUI: (remoteUI: Settings) => void;
      reset: () => Promise<void>;
    }
  | undefined
>(undefined);

export function PreferenceProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const owner = user?.id;
  const current = useRef(owner);
  useLayoutEffect(() => {
    current.current = owner;
  }, [owner]);
  const [settings, setSettings] = useState<Settings>({});
  const [defaults, setDefaults] = useState<Settings>({});
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);
  const queue = useRef(Promise.resolve());
  const rememberResolvedUI = useCallback((resolved: Settings, baseDefaults?: Settings) => {
    const existing = readLoginPagePreferences();
    const ui = extractLoginPageUI(resolved);
    const nextLayout =
      ui.app?.auth_page_layout &&
      (ui.app.auth_page_layout !== baseDefaults?.app?.auth_page_layout ||
        existing.app?.auth_page_layout)
        ? ui.app.auth_page_layout
        : undefined;
    const nextMode =
      ui.theme?.mode &&
      (ui.theme.mode !== baseDefaults?.theme?.mode || existing.theme?.mode)
        ? ui.theme.mode
        : undefined;
    const nextBuiltin =
      ui.theme?.builtin_type &&
      (ui.theme.builtin_type !== baseDefaults?.theme?.builtin_type ||
        existing.theme?.builtin_type)
        ? ui.theme.builtin_type
        : undefined;
    if (nextLayout || nextMode || nextBuiltin) {
      writeLoginPagePreferences({
        ...(nextLayout ? { app: { auth_page_layout: nextLayout } } : {}),
        ...(nextMode || nextBuiltin
          ? {
              theme: {
                ...(nextMode ? { mode: nextMode } : {}),
                ...(nextBuiltin ? { builtin_type: nextBuiltin } : {})
              }
            }
          : {})
      });
    }
  }, []);
  const save = useCallback((patch: Settings | null, id: number) => {
    const write = queue.current.then(async () => {
      if (current.current !== id) return;
      const result = await request<{ ui_preferences: Record<string, Settings> }>('/info', {
        method: 'PATCH',
        body: JSON.stringify({ metadata: { ui_preferences: { [client]: patch } } })
      });
      if (current.current === id && patch === null) {
        setSettings(result.ui_preferences[client]);
        writeLoginLayout(result.ui_preferences[client]?.app?.auth_page_layout);
      }
    });
    queue.current = write.catch(() => {});
    return write;
  }, []);
  useEffect(() => {
    let active = true;
    loadOptions()
      .then((options) => {
        if (active) {
          setDefaults(options.ui_preferences?.[client] ?? {});
          setDefaultsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setDefaultsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const effective = user?.ui_preferences?.[client];
  useEffect(() => {
    if (loading || !defaultsLoaded) return;
    const edits = readEdits();
    const manualPatch = freshEdits(edits, Date.now());
    const cached = readLoginPagePreferences();
    if (owner === undefined) {
      const remembered = cached.app?.auth_page_layout ?? readLoginLayout();
      const cachedSettings: Settings = {
        ...(remembered ? { app: { auth_page_layout: remembered } } : {}),
        ...(cached.theme ? { theme: { ...cached.theme } } : {})
      };
      const base = Object.keys(cachedSettings).length
        ? overlay(defaults, cachedSettings)
        : defaults;
      const next = overlay(base, manualPatch);
      // oxlint-disable-next-line react/set-state-in-effect -- Hydrate login-page defaults and local cache together.
      setSettings(next);
      return;
    }
    const serverBase = effective ?? defaults;
    const incrementalPatch = effective
      ? resolveIncrementalUIPatch(effective, defaults, manualPatch, cached)
      : manualPatch;
    const next = overlay(serverBase, incrementalPatch);
    // oxlint-disable-next-line react/set-state-in-effect -- Reconcile backend preferences with incremental frontend cache.
    setSettings(next);
    writeLoginLayout(next.app?.auth_page_layout);
    rememberResolvedUI(next, defaults);
    if (!effective) return;
    if (Object.keys(incrementalPatch).length > 0) {
      void save(incrementalPatch, owner)
        .then(() => {
          if (current.current === owner) localStorage.removeItem(anonymousKey);
        })
        .catch((error) => toast.error(error.message));
    } else if (Object.keys(edits).length > 0) {
      localStorage.removeItem(anonymousKey);
    }
  }, [owner, effective, defaults, defaultsLoaded, loading, save, rememberResolvedUI]);

  const change = (patch: Settings) => {
    setSettings((previous) => overlay(previous, patch));
    writeLoginLayout(patch.app?.auth_page_layout);
    const loginUI = extractLoginPageUI(patch);
    if (loginUI.app || loginUI.theme) writeLoginPagePreferences(loginUI);
    if (owner !== undefined) {
      void save(patch, owner).catch((error) => toast.error(error.message));
    } else {
      const edits = readEdits();
      for (const [group, fields] of Object.entries(patch)) {
        for (const [field, value] of Object.entries(fields))
          edits[group + '.' + field] = { at: Date.now(), value };
      }
      localStorage.setItem(anonymousKey, JSON.stringify(edits));
    }
  };
  const applyRemoteUI = useCallback((remoteUI: Settings) => {
    const loginUI = extractLoginPageUI(remoteUI);
    const patch: Settings = {
      ...(loginUI.app ? { app: { ...loginUI.app } } : {}),
      ...(loginUI.theme ? { theme: { ...loginUI.theme } } : {})
    };
    if (Object.keys(patch).length === 0) return;
    setSettings((previous) => overlay(previous, patch));
    writeLoginLayout(loginUI.app?.auth_page_layout);
    writeLoginPagePreferences(loginUI);
  }, []);
  const reset = async () => {
    clearLoginPageUIPreferences();
    localStorage.removeItem(loginLayoutKey);
    if (owner !== undefined) await save(null, owner);
    else {
      localStorage.removeItem(anonymousKey);
      setSettings(defaults);
    }
  };
  return (
    <Context.Provider value={{ settings, change, applyRemoteUI, reset }}>
      {children}
    </Context.Provider>
  );
}

export function usePreferences() {
  const value = useContext(Context);
  if (!value) throw new Error('PreferenceProvider missing');
  return value;
}
