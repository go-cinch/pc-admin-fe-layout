import { acceptSession, encryptCredential, request, type LoginResult } from './api';
import type { Requirements, Step } from './navigation';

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
