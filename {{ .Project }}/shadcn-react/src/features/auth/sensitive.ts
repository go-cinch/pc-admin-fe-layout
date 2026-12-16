import { request, encryptCredential } from './api';
import { browserID, type EmailTicket } from './verification';

export function sensitiveTarget(method: string, path: string) {
  const route = path.split('?')[0];
  if (method === 'DELETE') return true;
  if (method === 'PATCH' && route === '/change/pwd') return true;
  if (method === 'POST' && /^\/(?:totp\/(?:setup|confirm|reset\/\d+)|email\/bind)$/.test(route))
    return true;
  if (!['PATCH', 'PUT', 'POST'].includes(method)) return false;
  if (
    (method === 'POST' && route === '/mail-template') ||
    (method === 'PATCH' && /^\/mail-template\/\d+$/.test(route))
  )
    return false;
  return /^\/(?:metadata|mail-template|dictionary|action|role|user-group|user)(?:\/|$)/.test(
    route
  );
}

export interface Methods {
  totp: boolean;
  email: boolean;
  address?: string;
}
export type VerifiedRequest = (proof: Record<string, string>) => Promise<Response>;
export type Prompt = (methods: Methods, send: VerifiedRequest) => Promise<Response>;
let prompt: Prompt | undefined;
let activeVerification: Promise<void> | undefined;
export function registerPrompt(handler: Prompt) {
  prompt = handler;
  return () => {
    if (prompt === handler) prompt = undefined;
  };
}
export async function sendSensitiveRequest(send: VerifiedRequest, force = false) {
  const { methods, grant, server_time } = await request<{
    methods: Methods;
    grant: { expired_at?: number };
    server_time: number;
  }>('/status?purpose=sensitive&f=methods,grant');
  if (!force && (grant.expired_at ?? 0) > server_time) return send({});
  if (!methods.email && !methods.totp && !force) return send({});
  if (!prompt || (!methods.email && !methods.totp)) throw new Error('Verification unavailable');
  if (activeVerification) {
    await activeVerification;
    return send({});
  }
  let resolveWait!: () => void;
  let rejectWait!: (err: unknown) => void;
  const gate = new Promise<void>((resolve, reject) => {
    resolveWait = resolve;
    rejectWait = reject;
  });
  activeVerification = gate;
  try {
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event('go-cinch-sensitive-prompt'));
    const response = await prompt(methods, send);
    resolveWait();
    return response;
  } catch (err) {
    rejectWait(err);
    throw err;
  } finally {
    if (activeVerification === gate) activeVerification = undefined;
  }
}
export async function sensitiveEmailStatus() {
  const data = await request<{ server_time: number; email_code: Omit<EmailTicket, 'server_time'> }>(
    '/status?' +
      new URLSearchParams({
        purpose: 'sensitive',
        f: 'email_code',
        browser_uuid: browserID()
      })
  );
  return { ...data.email_code, server_time: data.server_time };
}
export const sendSensitiveCode = () =>
  request<EmailTicket>('/email/sensitive-code', {
    method: 'POST',
    body: JSON.stringify({ browser_uuid: browserID() })
  });
export async function emailHeaders(verification_id: string, verification_code: string) {
  const { challenge_id, credential } = await encryptCredential('sensitive', {
    method: 'email',
    browser_uuid: browserID(),
    verification_id,
    verification_code
  });
  return { 'X-Step-Up-Challenge': challenge_id, 'X-Step-Up-Credential': credential };
}
