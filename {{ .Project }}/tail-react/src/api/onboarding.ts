import { apiRequest, jsonRequest, type LoginResult } from "./client";
import { ApiError } from "./client";
import type { TailPreferences } from "./preferences";
import { encryptedCredential } from "./auth";
import type { Requirements, Step } from "@/utils/authNavigation";

export interface PublicOptions {
  registration_enabled: boolean;
  ui_preferences?: { tail_pc: TailPreferences };
  default_locale?: string;
  locales?: { tag: string; name: string; enabled: boolean }[];
  email_enabled: boolean;
  totp_enabled: boolean;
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

export const skipStep = (step: Step) => {
  const keys = {
    totp: "totp_enrollment_skipped",
    password: "password_reset_skipped",
    email: "email_binding_skipped",
  };
  return jsonRequest<void>("/info", "PATCH", {
    metadata: { [keys[step]]: true },
  });
};

export const totpRequirements = async () =>
  (
    await apiRequest<{ requirements: { password_required: boolean } }>(
      "/status?purpose=totp_enrollment&f=requirements",
    )
  ).requirements;
export const beginSetup = async (password?: string) =>
  jsonRequest<{ secret: string; uri: string }>(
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
