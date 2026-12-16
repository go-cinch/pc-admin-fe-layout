export type CredentialPurpose =
  | 'email_bind'
  | 'email_change'
  | 'email_change_verify'
  | 'email_recovery'
  | 'email_unbind'
  | 'login'
  | 'password_change'
  | 'password_reset'
  | 'register'
  | 'sensitive'
  | 'totp_setup';

export interface CredentialChallenge {
  challenge_id: string;
  expired_at: number;
  key_id: string;
  public_key: JsonWebKey;
}

export type EncryptedCredentialParams = {
  challenge_id: string;
  credential: string;
};

export const CREDENTIAL_TYPES: Record<CredentialPurpose, string> = {
  email_bind: 'email-bind+jwe',
  email_change: 'email-change+jwe',
  email_change_verify: 'email-change-verify+jwe',
  email_recovery: 'email-recovery+jwe',
  email_unbind: 'email-unbind+jwe',
  login: 'login+jwe',
  password_change: 'password+jwe',
  password_reset: 'password-reset+jwe',
  register: 'register+jwe',
  sensitive: 'sensitive+jwe',
  totp_setup: 'totp-setup+jwe',
};

export function isAuthenticatedCredentialPurpose(
  purpose: CredentialPurpose,
): boolean {
  return (
    purpose !== 'login' && purpose !== 'register' && purpose !== 'email_recovery'
  );
}

export function normalizeCredentialPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const normalized = { ...payload };
  if (typeof normalized.username === 'string') {
    normalized.username = normalized.username.trim();
  }
  return normalized;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function utf8(value: string) {
  return new TextEncoder().encode(value);
}

export async function compactEncrypt(
  challenge: Pick<
    CredentialChallenge,
    'challenge_id' | 'key_id' | 'public_key'
  >,
  purpose: CredentialPurpose,
  payload: Record<string, unknown>,
): Promise<string> {
  const normalized = normalizeCredentialPayload(payload);
  const protectedHeader = base64Url(
    utf8(
      JSON.stringify({
        alg: 'RSA-OAEP-256',
        enc: 'A256GCM',
        kid: challenge.key_id,
        typ: CREDENTIAL_TYPES[purpose],
      }),
    ),
  );
  const rsaKey = await crypto.subtle.importKey(
    'jwk',
    challenge.public_key,
    { hash: 'SHA-256', name: 'RSA-OAEP' },
    false,
    ['encrypt'],
  );
  const contentKey = crypto.getRandomValues(new Uint8Array(32));
  const encryptedKey = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rsaKey, contentKey),
  );
  const aesKey = await crypto.subtle.importKey(
    'raw',
    contentKey,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = utf8(
    JSON.stringify({
      challenge_id: challenge.challenge_id,
      ...normalized,
    }),
  );
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        additionalData: utf8(protectedHeader),
        iv,
        name: 'AES-GCM',
        tagLength: 128,
      },
      aesKey,
      plaintext,
    ),
  );
  const ciphertext = sealed.slice(0, -16);
  const tag = sealed.slice(-16);
  return [
    protectedHeader,
    base64Url(encryptedKey),
    base64Url(iv),
    base64Url(ciphertext),
    base64Url(tag),
  ].join('.');
}

export async function sealChallengeCredential(
  challenge: Pick<
    CredentialChallenge,
    'challenge_id' | 'key_id' | 'public_key'
  >,
  purpose: CredentialPurpose,
  payload: Record<string, unknown>,
): Promise<EncryptedCredentialParams> {
  return {
    challenge_id: challenge.challenge_id,
    credential: await compactEncrypt(challenge, purpose, payload),
  };
}
