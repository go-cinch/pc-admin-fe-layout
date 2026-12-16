import { sensitiveTarget, sendSensitiveRequest } from './sensitive';
import {
  isAuthenticatedCredentialPurpose,
  sealChallengeCredential,
  type CredentialChallenge,
  type CredentialPurpose
} from './jwe';
import type { Settings } from '@/features/preferences/model';
import { gatewayMessage, notifyRequestFailure } from '@/features/admin/request-error';
import { clearLegacyLoginCredentials, recordLoginAccount } from './account-history';

export const API_BASE = process.env.NEXT_PUBLIC_AUTH_API_URL || '/api/auth';
const REFRESH_KEY = 'go-cinch-refresh-token';

let accessToken = '';
let sessionEpoch = 0;
let refreshing: Promise<LoginResult> | null = null;
let recentUserInfo: {
  at: number;
  emailEnabled: boolean;
  epoch: number;
  preferences: boolean;
  value: UserInfo;
} | null = null;

export interface LoginResult {
  access_token: string;
  refresh_token: string;
  expired_at: number;
  password_reset_required: boolean;
}

export interface PermissionNavigation {
  resource_key: string;
  menu_key?: string;
  menu_path?: string;
  children?: PermissionNavigation[];
}
export interface UserInfo {
  id: number;
  code: string;
  username: string;
  role?: { id: number; name: string; word: string };
  scope: string;
  email_verified_at?: number;
  email_binding_required?: boolean;
  securityFrozenUntil?: number;
  ui_preferences?: Record<string, Settings>;
  email?: string | null;
  metadata?: {
    email_binding_skipped?: boolean;
    language?: string;
    security_frozen_until?: number;
    timezone?: string;
  };
  permission: {
    profile_actions?: string[];
    btns: string[];
    menus: string[];
    words: string[];
    permission_scope?: '*';
    navigation?: PermissionNavigation[];
    entries: { menu_key: string; menu_path: string; parent_menu_key?: string; btns: string[] }[];
  };
}

export interface CaptchaPoint {
  x: number;
  y: number;
}
export interface PointCaptcha {
  captcha_id: string;
  captcha_image: string;
  expired_at: number;
  height: number;
  hint_text: string;
  target_count: number;
  width: number;
}

export async function encryptCredential(
  purpose: CredentialPurpose,
  payload: Record<string, unknown>
) {
  const authenticated = isAuthenticatedCredentialPurpose(purpose);
  const challenge = await request<CredentialChallenge>(
    authenticated ? '/challenge' : '/pub/challenge',
    {
      method: 'POST',
      body: JSON.stringify({ purpose })
    },
    authenticated
  );
  return sealChallengeCredential(challenge, purpose, payload);
}

async function parseError(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (response.status === 502) notifyRequestFailure(gatewayMessage());
  const error = new Error(
    response.status === 502
      ? gatewayMessage()
      : data.msg || data.message || `HTTP ${response.status}`
  ) as Error & {
    status: number;
    data: Record<string, unknown>;
    mfaTicket: string | null;
  };
  error.status = response.status;
  error.data = data;
  error.mfaTicket = response.headers.get('X-MFA-Ticket');
  return error;
}

function emitAuthEvent(
  name:
    | 'go-cinch-password-reset-required'
    | 'go-cinch-session-expired'
    | 'go-cinch-session-unavailable'
) {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(name));
}

function sendAuthRequest(path: string, init: RequestInit, authenticated: boolean) {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Auth-Scope', 'admin');
  headers.set('Accept-Language', localStorage.getItem('go-cinch-locale') || 'en-US');
  if (authenticated && accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(10000)
  });
}

async function refreshSession() {
  const owner = sessionEpoch;
  const token = localStorage.getItem(REFRESH_KEY);
  if (!token) throw new Error('No session');
  const response = await sendAuthRequest(
    '/pub/refresh',
    {
      method: 'POST',
      body: JSON.stringify({ refresh_token: token })
    },
    false
  );
  if (!response.ok) {
    if (
      response.status === 401 &&
      owner === sessionEpoch &&
      localStorage.getItem(REFRESH_KEY) === token
    )
      clearSession();
    throw await parseError(response);
  }
  const result = (await response.json()) as LoginResult;
  if (owner !== sessionEpoch || localStorage.getItem(REFRESH_KEY) !== token)
    throw new Error('Session changed');
  acceptSession(result, false);
  return result;
}

export interface AuthRequestInit extends RequestInit {
  prepareBody?: () => Promise<unknown>;
}

export async function request<T>(
  path: string,
  init: AuthRequestInit = {},
  authenticated = true,
  retry = true
): Promise<T> {
  const { prepareBody, ...fetchInit } = init;
  const owner = sessionEpoch;
  const method = (fetchInit.method ?? 'GET').toUpperCase();
  const sensitive = authenticated && sensitiveTarget(method, path);
  const send = async (proof: Record<string, string>) => {
    if (owner !== sessionEpoch) throw new Error('Session changed');
    const body = prepareBody ? JSON.stringify(await prepareBody()) : fetchInit.body;
    if (owner !== sessionEpoch) throw new Error('Session changed');
    const headers = new Headers(fetchInit.headers);
    for (const [key, value] of Object.entries(proof)) headers.set(key, value);
    const res = await sendAuthRequest(path, { ...fetchInit, body, headers }, authenticated);
    if (
      authenticated &&
      res.ok &&
      /^\/(?:email\/(?:bind|change)|totp\/(?:confirm|recovery\/confirm)|reset\/pwd)$/.test(
        path.split('?')[0]
      )
    ) {
      const payload = await res
        .clone()
        .json()
        .catch(() => null);
      const data = payload?.data ?? payload;
      if (data?.access_token && data?.refresh_token) acceptSession(data, false);
    }
    return res;
  };
  const authorized = (force = false) =>
    sensitive || force ? sendSensitiveRequest(send, force) : send({});
  let response = await authorized();
  if (authenticated && response.status === 403) {
    const detail = await response
      .clone()
      .json()
      .catch(() => ({}));
    if (detail.error_code === 'AUTH_STEP_UP_REQUIRED') response = await authorized(true);
  }
  if (response.status === 401 && authenticated && retry && localStorage.getItem(REFRESH_KEY)) {
    refreshing ??= refreshSession().finally(() => {
      refreshing = null;
    });
    try {
      await refreshing;
    } catch (error) {
      if ((error as { status?: number }).status === 401) {
        if (owner === sessionEpoch) clearSession();
        if (!localStorage.getItem(REFRESH_KEY)) emitAuthEvent('go-cinch-session-expired');
      } else if (owner === sessionEpoch) emitAuthEvent('go-cinch-session-unavailable');
      throw error;
    }
    if (owner !== sessionEpoch) throw new Error('Session changed');
    return request<T>(path, init, authenticated, false);
  }
  if (!response.ok) {
    const error = await parseError(response);
    if (error.data.error_code === 'AUTH_PASSWORD_RESET_REQUIRED')
      emitAuthEvent('go-cinch-password-reset-required');
    throw error;
  }
  if (method !== 'GET' && method !== 'HEAD' && /^\/info(?:\?|$)/.test(path)) {
    recentUserInfo = null;
  }
  const text = await response.text();
  if (!text) return undefined as T;
  if (response.headers.get('content-type')?.includes('text/csv')) return text as T;
  return JSON.parse(text) as T;
}

export function acceptSession(result: LoginResult, replace = true) {
  if (replace) {
    sessionEpoch++;
    recentUserInfo = null;
    sessionStorage.removeItem('shadcn_pc:email-login');
  }
  accessToken = result.access_token;
  localStorage.setItem(REFRESH_KEY, result.refresh_token);
}

export async function restoreSession() {
  refreshing ??= refreshSession().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function login(data: {
  username: string;
  password?: string;
  method?: 'password' | 'email_code';
  browser_uuid?: string;
  verification_id?: string;
  verification_code?: string;
  slider_proof?: string;
  captcha_id?: string;
  captcha_points?: CaptchaPoint[];
}) {
  clearLegacyLoginCredentials();
  const encrypted = await encryptCredential('login', { ...data, remember_me: false });
  const result = await request<LoginResult>(
    '/pub/login',
    { method: 'POST', body: JSON.stringify(encrypted) },
    false
  );
  acceptSession(result);
  recordLoginAccount(data.username);
  return result;
}

export async function register(data: { username: string; password: string; slider_proof: string }) {
  clearLegacyLoginCredentials();
  const encrypted = await encryptCredential('register', data);
  await request('/pub/register', { method: 'POST', body: JSON.stringify(encrypted) }, false);
}

export async function logout() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (refreshToken)
    await request(
      '/pub/logout',
      { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) },
      false
    ).catch(() => undefined);
  accessToken = '';
  recentUserInfo = null;
  localStorage.removeItem(REFRESH_KEY);
}

export function clearUserInfoCache() {
  recentUserInfo = null;
}

export const getUserInfo = async (
  emailEnabled = false,
  preferences = false,
  fresh = false
): Promise<UserInfo> => {
  const now = Date.now();
  const epoch = sessionEpoch;
  if (
    !fresh &&
    recentUserInfo &&
    recentUserInfo.epoch === epoch &&
    recentUserInfo.emailEnabled === emailEnabled &&
    (!preferences || recentUserInfo.preferences) &&
    now - recentUserInfo.at < 1000
  ) {
    return recentUserInfo.value;
  }
  const user = await request<
    Omit<UserInfo, 'permission' | 'securityFrozenUntil'> & {
      permission: {
        profile_actions?: string[];
        menus?: {
          menu_key: string;
          menu_path: string;
          parent_menu_key?: string;
          btns?: string[];
        }[];
        words?: string[];
        permission_scope?: '*';
        navigation?: PermissionNavigation[];
      };
    }
  >(
    '/info?f=id,username,code,role,scope,permission,metadata' +
      (emailEnabled ? ',email,email_verified_at,email_binding_required' : '') +
      (preferences ? ',ui_preferences&ui=shadcn_pc' : '')
  );
  if (user.scope !== 'admin') throw new Error('Invalid permission scope');
  const entries = (user.permission?.menus ?? [])
    .filter(
      (menu) =>
        menu.menu_key?.startsWith('admin:menu:') &&
        menu.menu_path?.startsWith('/') &&
        !menu.menu_path.startsWith('//')
    )
    .map((menu) => ({
      ...menu,
      btns: (menu.btns ?? []).filter((key) =>
        key.startsWith(`${menu.menu_key.replace(':menu:', ':btn:')}:`)
      )
    }));
  const sanitizeNavigation = (nodes: PermissionNavigation[]): PermissionNavigation[] =>
    nodes.flatMap((node): PermissionNavigation[] => {
      if (!node.resource_key?.startsWith('admin:')) return [];
      if (node.menu_path || node.menu_key)
        return entries.some(
          (entry) => entry.menu_key === node.menu_key && entry.menu_path === node.menu_path
        )
          ? [
              {
                resource_key: node.resource_key,
                menu_key: node.menu_key,
                menu_path: node.menu_path
              }
            ]
          : [];
      const children = sanitizeNavigation(node.children ?? []);
      return children.length ? [{ resource_key: node.resource_key, children }] : [];
    });
  const btns = entries.flatMap((menu) => menu.btns);
  // Compatibility names are derived from validated page-scoped controls, never words.
  const aliases = btns.map((key) => key.replace(/^admin:btn:/, '').replaceAll(':', '.'));
  const frozenUntil = user.metadata?.security_frozen_until;
  const result: UserInfo = {
    ...user,
    securityFrozenUntil:
      typeof frozenUntil === 'number' && frozenUntil > 0 ? frozenUntil : undefined,
    permission: {
      ...user.permission,
      words: user.permission.words ?? [],
      navigation: sanitizeNavigation(user.permission.navigation ?? []),
      entries,
      menus: [...new Set(entries.map((menu) => menu.menu_path))],
      btns: [...new Set([...btns, ...aliases])]
    }
  };
  if (epoch === sessionEpoch) {
    recentUserInfo = {
      at: Date.now(),
      emailEnabled,
      epoch,
      preferences,
      value: result
    };
  }
  return result;
};

export async function createPasswordCredential(password: string) {
  return encryptCredential('register', { password });
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
  captcha?: { id: string; points: CaptchaPoint[] }
) {
  return request('/change/pwd', {
    method: 'PATCH',
    prepareBody: () =>
      encryptCredential('password_change', {
        old_password: oldPassword,
        new_password: newPassword,
        captcha_id: captcha?.id,
        captcha_points: captcha?.points
      })
  });
}

export async function resetRequiredPassword(newPassword: string) {
  clearLegacyLoginCredentials();
  const encrypted = await encryptCredential('password_reset', { new_password: newPassword });
  const result = await request<LoginResult>(
    '/reset/pwd',
    { method: 'PATCH', body: JSON.stringify(encrypted) },
    true,
    false
  );
  acceptSession(result);
  return result;
}

export function clearSession() {
  sessionEpoch++;
  recentUserInfo = null;
  accessToken = '';
  localStorage.removeItem(REFRESH_KEY);
}
