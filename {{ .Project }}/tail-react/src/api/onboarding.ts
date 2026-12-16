import { apiRequest, jsonRequest, type LoginResult } from "./client";
import { ApiError } from "./client";
import type { TailPreferences } from "./preferences";
import { clearUserInfoCache, encryptedCredential } from "./auth";
import type { Requirements, Step } from "@/utils/authNavigation";

export interface PublicOptions {
  registration_enabled: boolean;
  ui_preferences?: { tail_pc: TailPreferences };
  default_locale?: string;
  locales?: { tag: string; name: string; enabled: boolean }[];
  email_enabled: boolean;
  totp_enabled: boolean;
  msg_broadcast_expiry_days?: number;
}
export function resolveMsgBroadcastExpiryDays(
  options?: Pick<PublicOptions, "msg_broadcast_expiry_days"> | null,
) {
  const raw = options?.msg_broadcast_expiry_days;
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : 90;
}
export async function publicOptions() {
  try {
    return await apiRequest<PublicOptions>("/pub/opt?ui=tail_pc", {
      auth: false,
    });
  } catch (err) {
    if (!(
      err instanceof ApiError &&
      err.status === 400 &&
      err.data.error_code === "HTTP_INVALID_QUERY"
    ))
      throw err;
    return apiRequest<PublicOptions>("/pub/opt", { auth: false });
  }
}
export const readRequirements = async () =>
  (
    await apiRequest<{ requirements: Requirements }>(
      "/status?purpose=onboarding&f=requirements",
    )
  ).requirements;

export const skipStep = async (step: Step) => {
  const keys = {
    totp: "totp_enrollment_skipped",
    password: "password_reset_skipped",
    email: "email_binding_skipped",
  };
  await jsonRequest<void>("/info", "PATCH", {
    metadata: { [keys[step]]: true },
  });
  clearUserInfoCache();
};

export const totpRequirements = async () =>
  (
    await apiRequest<{ requirements: { password_required: boolean } }>(
      "/status?purpose=totp_enrollment&f=requirements",
    )
  ).requirements;
export const beginSetup = async (password?: string) =>
  jsonRequest<{ secret: string; uri: string; expired_at?: number }>(
    "/totp/setup",
    "POST",
    {},
    {
      prepareBody:
        password === undefined
          ? undefined
          : () => encryptedCredential("totp_setup", { password }),
    },
  );
export const confirmSetup = (verification_code: string) =>
  jsonRequest<LoginResult & { recovery_codes: string[] }>(
    "/totp/confirm",
    "POST",
    { verification_code },
  );

export function browserID() {
  const key = "tail-react-browser-uuid";
  const id = localStorage.getItem(key) || crypto.randomUUID();
  localStorage.setItem(key, id);
  return id;
}

export interface EmailTicket {
  verification_id?: string;
  server_time: number;
  retry_at?: number;
  expired_at?: number;
  completed?: boolean;
}
export async function readEmailCode(
  purpose: "bind" | "login",
  address?: string,
) {
  const params = new URLSearchParams({
    purpose: purpose === "bind" ? "email_bind" : "login",
    f: "email_code",
    browser_uuid: browserID(),
  });
  if (address?.trim())
    params.set(purpose === "bind" ? "email" : "username", address.trim());
  const result = await apiRequest<{
    server_time: number;
    email_code: Omit<EmailTicket, "server_time">;
  }>((purpose === "bind" ? "/status?" : "/pub/status?") + params, {
    auth: purpose === "bind",
  });
  return { ...result.email_code, server_time: result.server_time };
}
export const sendEmailCode = (
  purpose: "bind" | "login",
  data: Record<string, unknown>,
) =>
  jsonRequest<EmailTicket>(
    purpose === "bind" ? "/email/code" : "/pub/login/email-code",
    "POST",
    { ...data, browser_uuid: browserID() },
    { auth: purpose === "bind" },
  );
export const bindEmail = async (
  email: string,
  verification_id: string,
  verification_code: string,
) =>
  jsonRequest<LoginResult>("/email/bind", "POST", undefined, {
    prepareBody: () =>
      encryptedCredential("email_bind", {
        email,
        verification_id,
        verification_code,
        browser_uuid: browserID(),
      }),
  });

export interface EmailChangeStatus {
  address: string;
  email: boolean;
  email_code: EmailTicket;
  fallback: "password" | "totp";
  grant_expired_at: number;
  server_time: number;
  totp: boolean;
}

export type EmailChangeVerifyProof =
  | {
      mode: "email";
      verification_code: string;
      verification_id: string;
    }
  | { mode: "grant" }
  | { mode: "password"; password: string }
  | { mode: "totp"; verification_code: string };

export async function getEmailChangeStatus(): Promise<EmailChangeStatus> {
  const params = new URLSearchParams({
    purpose: "email_change",
    f: "methods,grant,email_code",
    browser_uuid: browserID(),
  });
  const result = await apiRequest<{
    server_time: number;
    methods?: {
      address?: string;
      email?: boolean;
      fallback?: "password" | "totp";
      totp?: boolean;
    };
    grant?: { expired_at?: number };
    email_code?: Omit<EmailTicket, "server_time">;
  }>(`/status?${params}`);
  return {
    address: result.methods?.address ?? "",
    email: Boolean(result.methods?.email),
    email_code: {
      ...(result.email_code ?? {}),
      server_time: result.server_time,
    },
    fallback:
      result.methods?.fallback === "totp" || result.methods?.totp
        ? "totp"
        : "password",
    grant_expired_at: result.grant?.expired_at ?? 0,
    server_time: result.server_time,
    totp: Boolean(result.methods?.totp),
  };
}

export async function readSensitiveEmailCode(): Promise<EmailTicket> {
  const params = new URLSearchParams({
    purpose: "sensitive",
    f: "email_code",
    browser_uuid: browserID(),
  });
  const result = await apiRequest<{
    server_time: number;
    email_code: Omit<EmailTicket, "server_time">;
  }>(`/status?${params}`);
  return { ...result.email_code, server_time: result.server_time };
}

export const sendSensitiveEmailCode = () =>
  jsonRequest<EmailTicket>("/email/sensitive-code", "POST", {
    browser_uuid: browserID(),
  });

export async function verifyEmailChange(proof: EmailChangeVerifyProof) {
  if (proof.mode === "grant") {
    return jsonRequest<{ change_token: string; expired_at: number }>(
      "/email/change/verify",
      "POST",
      {},
    );
  }
  if (proof.mode === "totp") {
    return jsonRequest<{ change_token: string; expired_at: number }>(
      "/email/change/verify",
      "POST",
      {},
      { headers: { "X-TOTP-Code": proof.verification_code } },
    );
  }
  if (proof.mode === "email") {
    const encrypted = await encryptedCredential("sensitive", {
      method: "email",
      browser_uuid: browserID(),
      verification_id: proof.verification_id,
      verification_code: proof.verification_code,
    });
    return jsonRequest<{ change_token: string; expired_at: number }>(
      "/email/change/verify",
      "POST",
      {},
      {
        headers: {
          "X-Step-Up-Challenge": encrypted.challenge_id,
          "X-Step-Up-Credential": encrypted.credential,
        },
      },
    );
  }
  const encrypted = await encryptedCredential("email_change_verify", {
    password: proof.password,
  });
  return jsonRequest<{ change_token: string; expired_at: number }>(
    "/email/change/verify",
    "POST",
    encrypted,
  );
}

export const sendChangeEmailCode = (change_token: string, email: string) =>
  jsonRequest<EmailTicket>("/email/change/code", "POST", {
    browser_uuid: browserID(),
    change_token,
    email,
  });

export async function changeEmail(data: {
  change_token: string;
  email: string;
  verification_code: string;
  verification_id: string;
}) {
  const encrypted = await encryptedCredential("email_change", {
    browser_uuid: browserID(),
    ...data,
  });
  return jsonRequest<LoginResult>("/email/change", "POST", encrypted);
}

export interface EmailUnlinkInspectResult {
  status: "active" | "expired" | "invalid" | "used";
  account?: string;
  email?: string;
  expired_at?: number;
  language?: string;
  ui_preferences?: { tail_pc?: TailPreferences };
}

export const inspectEmailUnlinkApi = (token: string) =>
  jsonRequest<EmailUnlinkInspectResult>(
    "/pub/email/unbind/inspect?ui=tail_pc",
    "POST",
    { token },
    { auth: false },
  );

export const confirmEmailUnlinkApi = (token: string) =>
  jsonRequest<{ already_confirmed: boolean }>(
    "/pub/email/unbind",
    "POST",
    { token },
    { auth: false },
  );

export interface EmailRecoveryInspectResult {
  status: "active" | "expired" | "invalid" | "invalidated" | "reverted";
  action?: "change" | "unbind";
  account?: string;
  restore_email?: string;
  current_email?: string;
  occurred_at?: number;
  expired_at?: number;
  freeze_duration_ms?: number;
  language?: string;
  ui_preferences?: { tail_pc?: TailPreferences };
}

export interface EmailRecoveryConfirmResult {
  account: string;
  restored_email: string;
  frozen_until: number;
  totp_reset: boolean;
}

export const inspectEmailRecoveryApi = (token: string) =>
  jsonRequest<EmailRecoveryInspectResult>(
    "/pub/email/recovery/inspect?ui=tail_pc",
    "POST",
    { token },
    { auth: false },
  );

export async function confirmEmailRecoveryApi(data: {
  new_password: string;
  token: string;
}) {
  const encrypted = await encryptedCredential("email_recovery", data);
  return jsonRequest<EmailRecoveryConfirmResult>(
    "/pub/email/recovery/confirm",
    "POST",
    encrypted,
    { auth: false },
  );
}
