import {
  acceptSession,
  apiRequest,
  clearSession,
  getRefreshToken,
  sessionIdentity,
  jsonRequest,
  type LoginResult,
} from "./client";
import type { TailPreferences } from "./preferences";
import {
  isAuthenticatedCredentialPurpose,
  sealChallengeCredential,
  type CredentialChallenge,
  type CredentialPurpose,
} from "./jwe";
import {
  clearLegacyLoginCredentials,
  recordLoginAccount,
} from "@/utils/loginAccountHistory";

export interface CaptchaPoint {
  x: number;
  y: number;
}

export interface PointCaptchaChallenge {
  captcha_id: string;
  captcha_image: string;
  expired_at: number;
  height: number;
  hint_text: string;
  target_count: number;
  width: number;
}

export interface PermissionNavigation {
  resource_key: string;
  menu_key?: string;
  menu_path?: string;
  children?: PermissionNavigation[];
}

export interface UserInfo {
  ui_preferences?: { tail_pc: TailPreferences };
  code: string;
  id: number;
  scope?: string;
  email?: string;
  email_verified_at?: number;
  email_binding_required?: boolean;
  metadata?: {
    email_binding_skipped?: boolean;
    language?: string;
    timezone?: string;
    security_frozen_until?: number;
  };
  securityFrozenUntil?: number;
  permission: {
    profile_actions?: string[];
    btns: string[];
    menus: string[];
    permission_scope?: "*";
    words?: string[];
    navigation?: PermissionNavigation[];
  };
  role?: { id: number; name: string; word: string };
  username: string;
}

export async function encryptedCredential(
  purpose: CredentialPurpose,
  payload: Record<string, unknown>,
) {
  const authenticated = isAuthenticatedCredentialPurpose(purpose);
  const challenge = await jsonRequest<CredentialChallenge>(
    authenticated ? "/challenge" : "/pub/challenge",
    "POST",
    { purpose },
    { auth: authenticated },
  );
  return sealChallengeCredential(challenge, purpose, payload);
}

export async function login(data: {
  captcha_id?: string;
  captcha_points?: CaptchaPoint[];
  method?: "password" | "email_code";
  browser_uuid?: string;
  verification_id?: string;
  verification_code?: string;
  password?: string;
  slider_proof?: string;
  username: string;
}) {
  clearLegacyLoginCredentials();
  const credential = await encryptedCredential("login", {
    ...data,
    remember_me: false,
  });
  const result = await jsonRequest<LoginResult>(
    "/pub/login",
    "POST",
    credential,
    { auth: false },
  );
  acceptSession(result);
  recordLoginAccount(data.username);
  return result;
}

export async function register(
  username: string,
  password: string,
  sliderProof: string,
) {
  clearLegacyLoginCredentials();
  const credential = await encryptedCredential("register", {
    username,
    password,
    slider_proof: sliderProof,
  });
  return jsonRequest("/pub/register", "POST", credential, { auth: false });
}

export const usernameAvailability = (username: string) =>
  apiRequest<{ available: boolean }>(
    `/pub/register/username?username=${encodeURIComponent(username)}`,
    { auth: false },
  );

export async function loginVerification(username: string) {
  const params = new URLSearchParams({
    purpose: "login",
    f: "requirements",
    username,
  });
  const status = await apiRequest<{
    requirements: { captcha_required: boolean };
  }>(`/pub/status?${params}`, { auth: false });
  if (!status.requirements.captcha_required)
    return { captcha_required: false, captcha: undefined };
  return jsonRequest<{
    captcha_required: boolean;
    captcha?: PointCaptchaChallenge;
  }>("/pub/captcha", "POST", { username }, { auth: false });
}

export const refreshLoginCaptcha = (captchaId: string) =>
  jsonRequest<PointCaptchaChallenge>(
    "/pub/captcha",
    "POST",
    { captcha_id: captchaId },
    { auth: false },
  );

export const verifyLoginCaptcha = (
  username: string,
  captchaId: string,
  points: CaptchaPoint[],
) =>
  jsonRequest<{ captcha?: PointCaptchaChallenge; verified: boolean }>(
    "/pub/captcha/verify",
    "POST",
    { username, captcha_id: captchaId, captcha_points: points },
    { auth: false },
  );

export const createSliderChallenge = (
  purpose: "login" | "register" | "email_login",
  username: string,
) =>
  jsonRequest<{ captcha_id: string; expired_at: number }>(
    "/pub/slider/challenge",
    "POST",
    { purpose, username },
    { auth: false },
  );

export const verifySlider = (data: Record<string, unknown>) =>
  jsonRequest<{ proof: string }>("/pub/slider/verify", "POST", data, {
    auth: false,
  });

let recentUserInfo:
  | { at: number; key: string; value: UserInfo }
  | undefined;

export function clearUserInfoCache() {
  recentUserInfo = undefined;
}

export async function getUserInfo(
  emailEnabled = false,
  preferences = false,
  options?: { fresh?: boolean },
) {
  const cacheKey = `${sessionIdentity() ?? ""}|${emailEnabled ? 1 : 0}|${preferences ? 1 : 0}`;
  if (
    !options?.fresh &&
    recentUserInfo &&
    recentUserInfo.key === cacheKey &&
    Date.now() - recentUserInfo.at < 1000
  ) {
    return recentUserInfo.value;
  }
  interface Menu {
    menu_key: string;
    menu_path: string;
    btns: string[];
  }
  const raw = await apiRequest<
    Omit<UserInfo, "permission"> & {
      permission: Omit<UserInfo["permission"], "menus"> & { menus: Menu[] };
    }
  >(
    `/info?f=id,username,code,role,scope,permission,metadata${preferences ? ",ui_preferences" : ""}${emailEnabled ? ",email,email_verified_at,email_binding_required" : ""}${preferences ? "&ui=tail_pc" : ""}`,
  );
  if (raw.scope !== "admin") throw new Error("Invalid permission scope");
  const menus = (raw.permission?.menus ?? []).filter(
    (menu) =>
      menu.menu_key?.startsWith("admin:menu:") &&
      menu.menu_path?.startsWith("/") &&
      !menu.menu_path.startsWith("//"),
  );
  const allowed = new Map(menus.map((menu) => [menu.menu_key, menu.menu_path]));
  const sanitize = (nodes: PermissionNavigation[]): PermissionNavigation[] =>
    nodes.flatMap<PermissionNavigation>((node) => {
      if (!node?.resource_key?.startsWith("admin:")) return [];
      if (node.menu_key || node.menu_path)
        return node.menu_key && allowed.get(node.menu_key) === node.menu_path
          ? [
              {
                resource_key: node.resource_key,
                menu_key: node.menu_key,
                menu_path: node.menu_path,
              },
            ]
          : [];
      const children = sanitize(
        Array.isArray(node.children) ? node.children : [],
      );
      return children.length
        ? [{ resource_key: node.resource_key, children }]
        : [];
    });
  const frozenUntil =
    typeof raw.metadata?.security_frozen_until === "number" &&
    raw.metadata.security_frozen_until > 0
      ? raw.metadata.security_frozen_until
      : undefined;
  const result = {
    ...raw,
    securityFrozenUntil: frozenUntil,
    permission: {
      ...(Array.isArray(raw.permission?.profile_actions)
        ? { profile_actions: raw.permission.profile_actions }
        : {}),
      ...(raw.permission?.permission_scope === "*"
        ? { permission_scope: "*" as const }
        : {}),
      ...(Array.isArray(raw.permission?.words)
        ? { words: raw.permission.words }
        : {}),
      navigation: Array.isArray(raw.permission.navigation)
        ? sanitize(raw.permission.navigation)
        : undefined,
      menus: [
        ...new Set(
          menus
            .map((menu) => menu.menu_path)
            .flatMap((path) =>
              path === "/system/group" ? [path, "/system/user-group"] : [path],
            ),
        ),
      ],
      btns: [
        ...new Set(
          menus.flatMap((menu) =>
            (menu.btns ?? []).filter((key) =>
              key.startsWith(`${menu.menu_key.replace(":menu:", ":btn:")}:`),
            ),
          ),
        ),
      ],
    },
  } as UserInfo;
  recentUserInfo = { at: Date.now(), key: cacheKey, value: result };
  return result;
}

export async function logout() {
  const refreshToken = getRefreshToken();
  const owner = sessionIdentity();
  try {
    if (refreshToken) {
      await jsonRequest(
        "/pub/logout",
        "POST",
        { refresh_token: refreshToken },
        { auth: false },
      );
    }
  } finally {
    if (sessionIdentity() === owner) clearSession();
  }
}

export async function resetPassword(newPassword: string) {
  clearLegacyLoginCredentials();
  const credential = await encryptedCredential("password_reset", {
    new_password: newPassword,
  });
  const result = await jsonRequest<LoginResult>(
    "/reset/pwd",
    "PATCH",
    credential,
    { retry: false },
  );
  acceptSession(result);
  return result;
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
  captcha?: { id: string; points: CaptchaPoint[] },
) {
  return jsonRequest("/change/pwd", "PATCH", undefined, {
    prepareBody: () =>
      encryptedCredential("password_change", {
        old_password: oldPassword,
        new_password: newPassword,
        captcha_id: captcha?.id,
        captcha_points: captcha?.points,
      }),
  });
}

export const refreshPasswordCaptcha = (captchaId: string) =>
  jsonRequest<PointCaptchaChallenge>("/captcha", "POST", {
    captcha_id: captchaId,
  });

export const verifyPasswordCaptcha = (
  captchaId: string,
  points: CaptchaPoint[],
) =>
  jsonRequest<{ captcha?: PointCaptchaChallenge; verified: boolean }>(
    "/captcha/verify",
    "POST",
    { captcha_id: captchaId, captcha_points: points },
  );

export async function userPasswordCredential(password: string) {
  return encryptedCredential("register", { password });
}
