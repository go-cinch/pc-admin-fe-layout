'use client';

import * as React from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { request } from '@/features/auth/api';
import { usePublicOptions } from '@/features/auth/public-options';
import {
  readLoginPagePreferences,
  resolveAccountGlobalPreference,
  resolveBrowserLocaleTag,
  writeLoginPagePreferences
} from '@/features/preferences/model';
import { toast } from 'sonner';

export type Locale = 'zh-CN' | 'en-US';
const bundledLanguages = [
  { tag: 'en-US', name: 'English', enabled: true },
  { tag: 'zh-CN', name: '简体中文', enabled: true }
] as const;

function isLocale(value: string | undefined): value is Locale {
  return value === 'en-US' || value === 'zh-CN';
}

const messages = {
  'zh-CN': {
    developer: '开发者工作台',
    audit: '审计',
    auditLogin: '登录日志',
    auditOperation: '操作日志',
    dashboard: '仪表盘',
    mailTemplate: '邮件模板',
    inbox: '收件箱',
    overview: '概览',
    workspace: '工作台',
    system: '系统',
    users: '用户',
    roles: '角色',
    groups: '用户组',
    actions: '权限',
    dictionaries: '数据字典',
    whitelist: '白名单',
    messages: '消息',
    profile: '个人中心',
    logout: '退出登录',
    search: '搜索',
    create: '新建',
    edit: '编辑',
    delete: '删除',
    cancel: '取消',
    save: '保存',
    refresh: '刷新',
    previous: '上一页',
    next: '下一页',
    total: '共 {count} 条',
    language: '语言'
  },
  'en-US': {
    developer: 'Developer workspace',
    audit: 'Audit',
    auditLogin: 'Login logs',
    auditOperation: 'Operation logs',
    dashboard: 'Dashboard',
    mailTemplate: 'Mail templates',
    inbox: 'Inbox',
    overview: 'Overview',
    workspace: 'Workspace',
    system: 'System',
    users: 'Users',
    roles: 'Roles',
    groups: 'User Groups',
    actions: 'Actions',
    dictionaries: 'Dictionary',
    whitelist: 'Whitelist',
    messages: 'Messages',
    profile: 'Profile',
    logout: 'Sign out',
    search: 'Search',
    create: 'Create',
    edit: 'Edit',
    delete: 'Delete',
    cancel: 'Cancel',
    save: 'Save',
    refresh: 'Refresh',
    previous: 'Previous',
    next: 'Next',
    total: '{count} records',
    language: 'Language'
  }
} as const;

interface LocaleValue {
  locale: Locale;
  languageOptions: ReadonlyArray<{ tag: Locale; name: string }>;
  setLocale: (locale: Locale) => void;
  applyRemoteLocale: (tag: string) => void;
  timezone: string;
  setTimezone: (timezone: string) => void;
  pick: (english: string, chinese: string) => string;
  t: (key: keyof (typeof messages)['en-US'], params?: Record<string, string | number>) => string;
}

const LocaleContext = React.createContext<LocaleValue | null>(null);
const manualKey = (field: string) => 'shadcn_pc:pending-' + field;

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const options = usePublicOptions();
  const languageOptions = React.useMemo(
    () =>
      (options?.locales ?? bundledLanguages).flatMap(({ enabled, tag, name }) =>
        enabled && isLocale(tag) ? [{ tag, name }] : []
      ),
    [options?.locales]
  );
  const defaultLocale =
    languageOptions.find(({ tag }) => tag === options?.default_locale)?.tag ??
    (languageOptions.some(({ tag }) => tag === 'en-US')
      ? 'en-US'
      : (languageOptions[0]?.tag ?? 'en-US'));
  const enabledTags = React.useMemo(
    () => languageOptions.map(({ tag }) => tag),
    [languageOptions]
  );
  const optionsLoaded = options !== undefined;
  const [locale, setLocaleState] = React.useState<Locale>('en-US');
  const [timezone, setTimezoneState] = React.useState('UTC');
  const owner = React.useRef(user?.id);
  React.useLayoutEffect(() => {
    owner.current = user?.id;
  }, [user?.id]);
  const queue = React.useRef(Promise.resolve());
  const initialized = React.useRef<number | null>(null);
  const apply = React.useCallback((field: 'language' | 'timezone', value: string) => {
    if (field === 'language' && isLocale(value)) {
      document.documentElement.lang = value;
      localStorage.setItem('go-cinch-locale', value);
      setLocaleState(value);
    } else if (field === 'timezone') {
      setTimezoneState(value);
    }
  }, []);
  const save = React.useCallback((id: number, field: 'language' | 'timezone', value: string) => {
    const write = queue.current.then(async () => {
      if (owner.current !== id) return;
      await request('/info', {
        method: 'PATCH',
        body: JSON.stringify({ metadata: { [field]: value } })
      });
    });
    queue.current = write.catch(() => {});
    return write;
  }, []);
  const select = React.useCallback(
    (field: 'language' | 'timezone', value: string) => {
      apply(field, value);
      writeLoginPagePreferences({ [field]: value });
      if (owner.current === undefined)
        localStorage.setItem(manualKey(field), JSON.stringify({ at: Date.now(), value }));
      else void save(owner.current, field, value).catch((error) => toast.error(error.message));
    },
    [apply, save]
  );
  React.useLayoutEffect(() => {
    if (user && (!optionsLoaded || initialized.current === user.id)) return;
    initialized.current = user?.id ?? null;
    const cached = readLoginPagePreferences();
    const isValidTimezone = (value: string) => {
      if (!value || value === 'Local') return false;
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
        return true;
      } catch {
        return false;
      }
    };
    for (const field of ['language', 'timezone'] as const) {
      const raw = localStorage.getItem(manualKey(field));
      let pending: { at: number; value: string } | undefined;
      try {
        pending = raw ? JSON.parse(raw) : undefined;
      } catch {
        /* Discard malformed entries. */
      }
      if (
        !pending ||
        typeof pending.value !== 'string' ||
        !pending.value ||
        !Number.isFinite(pending.at) ||
        pending.at > Date.now() ||
        Date.now() - pending.at > 86_400_000
      ) {
        pending = undefined;
        localStorage.removeItem(manualKey(field));
      }
      const systemValue =
        field === 'language'
          ? resolveBrowserLocaleTag(enabledTags, defaultLocale)
          : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const validate =
        field === 'language'
          ? (value: string) => languageOptions.some(({ tag }) => tag === value)
          : isValidTimezone;
      const result = resolveAccountGlobalPreference({
        backend: user?.metadata?.[field],
        manual: pending?.value,
        cached: cached[field],
        system: systemValue,
        validate
      });
      // oxlint-disable-next-line react/set-state-in-effect -- Hydrate from local cache or newly authenticated account.
      apply(field, result.value);
      if (user) {
        writeLoginPagePreferences({ [field]: result.value });
        if (result.shouldSave) {
          void save(user.id, field, result.value)
            .then(() => {
              if (owner.current === user.id && raw && localStorage.getItem(manualKey(field)) === raw)
                localStorage.removeItem(manualKey(field));
            })
            .catch((error) => toast.error(error.message));
        } else if (raw) {
          localStorage.removeItem(manualKey(field));
        }
      }
    }
  }, [user, apply, save, defaultLocale, enabledTags, languageOptions, optionsLoaded]);
  const setLocale = React.useCallback((next: Locale) => select('language', next), [select]);
  const applyRemoteLocale = React.useCallback(
    (tag: string) => {
      const normalized = tag.trim().toLowerCase();
      const matched =
        languageOptions.find((item) => item.tag.toLowerCase() === normalized)?.tag ??
        languageOptions.find((item) => item.tag.toLowerCase().split('-')[0] === normalized.split('-')[0])
          ?.tag;
      if (!matched) return;
      apply('language', matched);
      writeLoginPagePreferences({ language: matched });
    },
    [apply, languageOptions]
  );
  const setTimezone = React.useCallback(
    (next: string) =>
      select(
        'timezone',
        next === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : next
      ),
    [select]
  );
  const t = React.useCallback<LocaleValue['t']>(
    (key, params) => {
      let value: string = messages[locale][key];
      for (const [name, replacement] of Object.entries(params ?? {})) {
        value = value.replace(`{${name}}`, String(replacement));
      }
      return value;
    },
    [locale]
  );
  const pick = React.useCallback(
    (english: string, chinese: string) => (locale === 'zh-CN' ? chinese : english),
    [locale]
  );
  return (
    <LocaleContext.Provider
      value={{
        locale,
        languageOptions,
        setLocale,
        applyRemoteLocale,
        timezone,
        setTimezone,
        pick,
        t
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const value = React.useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside LocaleProvider');
  return value;
}
