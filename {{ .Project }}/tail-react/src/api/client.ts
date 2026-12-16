import {
  gatewayMessage,
  notifyRequestFailure,
} from "@/utils/admin/request-error";
import {
  needsSensitivePreflight,
  isVerificationFailure,
} from "./verificationPolicy";
import {
  dismissVerification,
  requestVerification,
  type VerificationMethods,
} from "./verificationPrompt";
import i18n from "@/i18n";

const API_BASE = import.meta.env.VITE_GLOB_AUTH_API_URL || "/api/auth";
const SESSION_KEY = "tail-react-session-id";
const REFRESH_TOKEN_KEY = "tail-react-refresh-token";

let accessToken = "";
let refreshFlight: { token: string; promise: Promise<LoginResult> } | undefined;
let sessionVersion = 0;

export interface LoginResult {
  access_token: string;
  expired_at: number;
  refresh_token: string;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  readonly mfaTicket: string | null;

  constructor(
    status: number,
    data: Record<string, unknown>,
    mfaTicket: string | null = null,
  ) {
    super(
      status === 502
        ? gatewayMessage()
        : String(data.msg || data.message || data.error || `HTTP ${status}`),
    );
    this.mfaTicket = mfaTicket;
    this.status = status;
    this.data = data;
  }
}

export function getAccessToken() {
  return accessToken;
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY) || "";
}

export function sessionIdentity() {
  return localStorage.getItem(SESSION_KEY);
}

export function onBrowserSessionChange(listener: () => void) {
  const changed = (event: StorageEvent) => {
    if (
      event.storageArea !== localStorage ||
      (event.key !== SESSION_KEY && event.key !== null)
    )
      return;
    ++sessionVersion;
    accessToken = "";
    dismissVerification();
    listener();
  };
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

export function acceptSession(result: LoginResult, newSession = true) {
  if (newSession) {
    ++sessionVersion;
    dismissVerification();
  }
  accessToken = result.access_token;
  localStorage.setItem(REFRESH_TOKEN_KEY, result.refresh_token);
  if (newSession) localStorage.setItem(SESSION_KEY, crypto.randomUUID());
}

export function clearSession() {
  ++sessionVersion;
  dismissVerification();
  accessToken = "";
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
}

interface RequestOptions extends RequestInit {
  auth?: boolean;
  retry?: boolean;
  prepareBody?: () => Promise<unknown>;
}

async function readBody(response: Response) {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function apiRequest<T>(
  path: string,
  {
    auth = true,
    retry = true,
    headers,
    body,
    prepareBody,
    ...init
  }: RequestOptions = {},
): Promise<T> {
  const owner = sessionVersion;
  const execute = async (proof: Record<string, string> = {}): Promise<T> => {
    // Ask for one-use credentials after interactive verification, including on a retry.
    const payload = prepareBody ? JSON.stringify(await prepareBody()) : body;
    if (auth && owner !== sessionVersion)
      throw new DOMException("Session changed", "AbortError");
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      body: payload,
      headers: {
        Accept: "application/json",
        "X-Auth-Scope": "admin",
        "Accept-Language": i18n.language.startsWith("zh") ? "zh-CN" : "en-US",
        ...(payload ? { "Content-Type": "application/json" } : {}),
        ...(auth && accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : {}),
        ...headers,
        ...proof,
      },
    });

    const data = await readBody(response);
    if (auth && owner !== sessionVersion)
      throw new DOMException("Session changed", "AbortError");
    if (response.ok) return data as T;
    if (
      response.status === 401 &&
      auth &&
      !isVerificationFailure(data?.error_code) &&
      !Object.keys(proof).length &&
      retry &&
      getRefreshToken()
    ) {
      await refreshSession();
      return apiRequest<T>(path, {
        ...init,
        body,
        prepareBody,
        headers,
        auth,
        retry: false,
      });
    }
    if (
      auth &&
      response.status === 403 &&
      !/^\/(info|status)(?:\?|$)/.test(path) &&
      !response.headers.has("X-Verification-Required")
    ) {
      window.dispatchEvent(new Event("tail-react-permission-denied"));
    }
    if (response.status === 502 && path !== "/pub/login")
      notifyRequestFailure(gatewayMessage());
    throw new ApiError(
      response.status,
      data && typeof data === "object" ? data : { message: String(data || "") },
      path === "/pub/login" ? response.headers.get("X-MFA-Ticket") : null,
    );
  };
  const promptSensitive = (methods: VerificationMethods) =>
    requestVerification(
      methods,
      execute,
      (error) =>
        error instanceof ApiError &&
        isVerificationFailure(error.data.error_code),
    );
  if (auth && accessToken && needsSensitivePreflight(init.method, path, true)) {
    const status = await apiRequest<{
      methods: VerificationMethods;
      grant: { expired_at: number };
      server_time: number;
    }>("/status?purpose=sensitive&f=methods,grant");
    if (owner !== sessionVersion)
      throw new DOMException("Session changed", "AbortError");
    if (
      (status.methods.totp || status.methods.email) &&
      status.grant.expired_at <= status.server_time
    ) {
      return promptSensitive(status.methods);
    }
  }
  try {
    return await execute();
  } catch (error) {
    if (
      auth &&
      accessToken &&
      error instanceof ApiError &&
      error.status === 403 &&
      error.data.error_code === "AUTH_STEP_UP_REQUIRED"
    ) {
      const status = await apiRequest<{
        methods: VerificationMethods;
        grant: { expired_at: number };
        server_time: number;
      }>("/status?purpose=sensitive&f=methods,grant");
      if (owner !== sessionVersion)
        throw new DOMException("Session changed", "AbortError");
      if (status.methods.totp || status.methods.email) {
        return promptSensitive(status.methods);
      }
    }
    throw error;
  }
}

export async function refreshSession() {
  const token = getRefreshToken();
  if (refreshFlight?.token === token) return refreshFlight.promise;
  const owner = sessionVersion;
  const promise = apiRequest<LoginResult>("/pub/refresh", {
    auth: false,
    retry: false,
    method: "POST",
    body: JSON.stringify({ refresh_token: token }),
  })
    .then((result) => {
      if (owner !== sessionVersion || getRefreshToken() !== token)
        throw new DOMException("Session changed", "AbortError");
      acceptSession(result, false);
      return result;
    })
    .catch((error) => {
      if (
        owner === sessionVersion &&
        getRefreshToken() === token &&
        error instanceof ApiError &&
        error.status === 401
      )
        clearSession();
      throw error;
    })
    .finally(() => {
      if (refreshFlight?.promise === promise) refreshFlight = undefined;
    });
  refreshFlight = { token, promise };
  return promise;
}

export function jsonRequest<T>(
  path: string,
  method: string,
  data?: unknown,
  options?: RequestOptions,
) {
  return apiRequest<T>(path, {
    ...options,
    method,
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}
