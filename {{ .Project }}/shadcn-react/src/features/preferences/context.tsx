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
import { client, freshEdits, overlay, type Settings, type Edits } from './model';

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
  const queue = useRef(Promise.resolve());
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
        if (active) setDefaults(options.ui_preferences?.[client] ?? {});
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const effective = user?.ui_preferences?.[client];
  useEffect(() => {
    if (loading) return;
    const edits = readEdits();
    const patch = freshEdits(edits, Date.now());
    const remembered = owner === undefined ? readLoginLayout() : undefined;
    const base =
      effective ??
      (remembered ? overlay(defaults, { app: { auth_page_layout: remembered } }) : defaults);
    const next = overlay(base, patch);
    // oxlint-disable-next-line react/set-state-in-effect -- Restore the selected account’s defaults and browser edits together.
    setSettings(next);
    if (owner !== undefined) writeLoginLayout(next.app?.auth_page_layout);
    if (owner === undefined || !Object.keys(patch).length || !effective) return;
    void save(patch, owner)
      .then(() => {
        if (current.current === owner) localStorage.removeItem(anonymousKey);
      })
      .catch((error) => toast.error(error.message));
  }, [owner, effective, defaults, loading, save]);

  const change = (patch: Settings) => {
    setSettings((previous) => overlay(previous, patch));
    writeLoginLayout(patch.app?.auth_page_layout);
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
  const reset = async () => {
    if (owner !== undefined) await save(null, owner);
    else {
      localStorage.removeItem(anonymousKey);
      localStorage.removeItem(loginLayoutKey);
      setSettings(defaults);
    }
  };
  return <Context.Provider value={{ settings, change, reset }}>{children}</Context.Provider>;
}

export function usePreferences() {
  const value = useContext(Context);
  if (!value) throw new Error('PreferenceProvider missing');
  return value;
}
