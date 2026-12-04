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
const readEdits = (): Edits => {
  try {
    return JSON.parse(localStorage.getItem(anonymousKey) || '{}') || {};
  } catch {
    return {};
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
      if (current.current === id && patch === null) setSettings(result.ui_preferences[client]);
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
    // oxlint-disable-next-line react/set-state-in-effect -- Restore the selected account’s defaults and browser edits together.
    setSettings(overlay(effective ?? defaults, patch));
    if (owner === undefined || !Object.keys(patch).length || !effective) return;
    void save(patch, owner)
      .then(() => {
        if (current.current === owner) localStorage.removeItem(anonymousKey);
      })
      .catch((error) => toast.error(error.message));
  }, [owner, effective, defaults, loading, save]);

  const change = (patch: Settings) => {
    setSettings((previous) => overlay(previous, patch));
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
