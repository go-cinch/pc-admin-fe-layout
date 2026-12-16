import { acceptSession, encryptCredential, request, type LoginResult } from './api';
import type { Requirements, Step } from './navigation';
import type { Settings } from '@/features/preferences/model';

export const readRequirements = async () =>
  (await request<{ requirements: Requirements }>('/status?purpose=onboarding&f=requirements'))
    .requirements;

export const skipStep = (step: Step) =>
  request<void>('/info', {
    method: 'PATCH',
    body: JSON.stringify({
      metadata: {
        [{
          totp: 'totp_enrollment_skipped',
          password: 'password_reset_skipped',
          email: 'email_binding_skipped'
        }[step]]: true
      }
    })
  });

export async function finishMfa(
  ticket: string,
  code: string,
  recover: boolean,
  passwordLogin?: { username: string; password: string }
) {
  const body = passwordLogin
    ? await encryptCredential('login', { ...passwordLogin, method: 'password' })
    : {};
  const result = await request<LoginResult>(
    '/pub/login',
    {
      method: 'POST',
      headers: { 'X-MFA-Ticket': ticket, [recover ? 'X-Recovery-Code' : 'X-TOTP-Code']: code },
      body: JSON.stringify(body)
    },
    false
  );
  acceptSession(result);
}

export function browserID() {
  const key = 'go-cinch-browser-uuid';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const value = crypto.randomUUID();
  localStorage.setItem(key, value);
  return value;
}

export interface EmailTicket {
  verification_id?: string;
  expired_at?: number;
  retry_at?: number;
  server_time: number;
}

export async function emailStatus(kind: 'login' | 'bind', identifier: string) {
  const params = new URLSearchParams({
    purpose: kind === 'bind' ? 'email_bind' : 'login',
    f: 'email_code',
    browser_uuid: browserID()
  });
  if (identifier) params.set(kind === 'bind' ? 'email' : 'username', identifier);
  const status = await request<{
    email_code: Omit<EmailTicket, 'server_time'>;
    server_time: number;
  }>((kind === 'bind' ? '/status?' : '/pub/status?') + params, {}, kind === 'bind');
  return { ...status.email_code, server_time: status.server_time };
}

export function sendCode(
  kind: 'login' | 'bind',
  identifier: string,
  proof?: Record<string, unknown>
) {
  return request<EmailTicket>(
    kind === 'bind' ? '/email/code' : '/pub/login/email-code',
    {
      method: 'POST',
      body: JSON.stringify({
        browser_uuid: browserID(),
        [kind === 'bind' ? 'email' : 'username']: identifier,
        ...proof
      })
    },
    kind === 'bind'
  );
}

export interface EmailChangeStatus {
  address: string;
  email: boolean;
  email_code: EmailTicket;
  fallback: 'password' | 'totp';
  grant_expired_at: number;
  server_time: number;
  totp: boolean;
}

export type EmailChangeVerifyProof =
  | { mode: 'email'; verification_code: string; verification_id: string }
  | { mode: 'grant' }
  | { mode: 'password'; password: string }
  | { mode: 'totp'; verification_code: string };

export async function getEmailChangeStatus(): Promise<EmailChangeStatus> {
  const params = new URLSearchParams({
    purpose: 'email_change',
    f: 'methods,grant,email_code',
    browser_uuid: browserID()
  });
  const result = await request<{
    server_time: number;
    methods?: {
      address?: string;
      email?: boolean;
      fallback?: 'password' | 'totp';
      totp?: boolean;
    };
    grant?: { expired_at?: number };
    email_code?: Omit<EmailTicket, 'server_time'>;
  }>('/status?' + params);
  return {
    address: result.methods?.address ?? '',
    email: Boolean(result.methods?.email),
    email_code: {
      ...(result.email_code ?? {}),
      server_time: result.server_time
    },
    fallback: result.methods?.fallback === 'totp' || result.methods?.totp ? 'totp' : 'password',
    grant_expired_at: result.grant?.expired_at ?? 0,
    server_time: result.server_time,
    totp: Boolean(result.methods?.totp)
  };
}

export async function verifyEmailChange(proof: EmailChangeVerifyProof) {
  if (proof.mode === 'grant') {
    return request<{ change_token: string; expired_at: number }>('/email/change/verify', {
      method: 'POST',
      body: '{}'
    });
  }
  if (proof.mode === 'totp') {
    return request<{ change_token: string; expired_at: number }>('/email/change/verify', {
      method: 'POST',
      headers: { 'X-TOTP-Code': proof.verification_code },
      body: '{}'
    });
  }
  if (proof.mode === 'email') {
    const encrypted = await encryptCredential('sensitive', {
      method: 'email',
      browser_uuid: browserID(),
      verification_id: proof.verification_id,
      verification_code: proof.verification_code
    });
    return request<{ change_token: string; expired_at: number }>('/email/change/verify', {
      method: 'POST',
      headers: {
        'X-Step-Up-Challenge': encrypted.challenge_id,
        'X-Step-Up-Credential': encrypted.credential
      },
      body: '{}'
    });
  }
  const encrypted = await encryptCredential('email_change_verify', {
    password: proof.password
  });
  return request<{ change_token: string; expired_at: number }>('/email/change/verify', {
    method: 'POST',
    body: JSON.stringify(encrypted)
  });
}

export function sendChangeEmailCode(change_token: string, email: string) {
  return request<EmailTicket>('/email/change/code', {
    method: 'POST',
    body: JSON.stringify({
      browser_uuid: browserID(),
      change_token,
      email
    })
  });
}

export async function changeEmail(data: {
  change_token: string;
  email: string;
  verification_code: string;
  verification_id: string;
}) {
  const encrypted = await encryptCredential('email_change', {
    browser_uuid: browserID(),
    ...data
  });
  return request<LoginResult>('/email/change', {
    method: 'POST',
    body: JSON.stringify(encrypted)
  });
}

export interface EmailUnlinkInspectResult {
  account?: string;
  email?: string;
  expired_at?: number;
  language?: string;
  status: 'active' | 'expired' | 'invalid' | 'used';
  ui_preferences?: Record<string, Settings>;
}

export function inspectEmailUnlinkApi(token: string) {
  return request<EmailUnlinkInspectResult>(
    '/pub/email/unbind/inspect?ui=shadcn_pc',
    {
      method: 'POST',
      body: JSON.stringify({ token })
    },
    false
  );
}

export function confirmEmailUnlinkApi(token: string) {
  return request<{ already_confirmed: boolean }>(
    '/pub/email/unbind',
    {
      method: 'POST',
      body: JSON.stringify({ token })
    },
    false
  );
}

export interface EmailRecoveryInspectResult {
  account?: string;
  action?: 'change' | 'unbind';
  current_email?: string;
  expired_at?: number;
  freeze_duration_ms?: number;
  language?: string;
  occurred_at?: number;
  restore_email?: string;
  status: 'active' | 'expired' | 'invalid' | 'invalidated' | 'reverted';
  ui_preferences?: Record<string, Settings>;
}

export interface EmailRecoveryConfirmResult {
  account: string;
  frozen_until: number;
  restored_email: string;
  totp_reset: boolean;
}

export function inspectEmailRecoveryApi(token: string) {
  return request<EmailRecoveryInspectResult>(
    '/pub/email/recovery/inspect?ui=shadcn_pc',
    {
      method: 'POST',
      body: JSON.stringify({ token })
    },
    false
  );
}

export async function confirmEmailRecoveryApi(params: { new_password: string; token: string }) {
  const encrypted = await encryptCredential('email_recovery', {
    new_password: params.new_password,
    token: params.token
  });
  return request<EmailRecoveryConfirmResult>(
    '/pub/email/recovery/confirm',
    {
      method: 'POST',
      body: JSON.stringify(encrypted)
    },
    false
  );
}
