import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CREDENTIAL_TYPES, compactEncrypt } from '../src/features/auth/jwe.ts';

const decode = (value) => Buffer.from(value, 'base64url');

test('compactEncrypt trims username while preserving password whitespace across all purposes', async () => {
  const rsa = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: Uint8Array.of(1, 0, 1),
      hash: 'SHA-256'
    },
    true,
    ['encrypt', 'decrypt']
  );
  const challenge = {
    public_key: await crypto.subtle.exportKey('jwk', rsa.publicKey),
    key_id: 'unit',
    challenge_id: 'test-id',
    expired_at: 100
  };
  for (const [purpose, typ] of Object.entries(CREDENTIAL_TYPES)) {
    const [header, key, iv, data, tag] = (
      await compactEncrypt(challenge, purpose, {
        username: '  admin  ',
        password: ' test input ',
        old_password: ' old pass ',
        new_password: ' new pass '
      })
    ).split('.');
    assert.deepEqual(JSON.parse(decode(header).toString('utf8')), {
      alg: 'RSA-OAEP-256',
      enc: 'A256GCM',
      kid: 'unit',
      typ
    });
    const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, rsa.privateKey, decode(key));
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const result = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: decode(iv),
        additionalData: Buffer.from(header),
        tagLength: 128
      },
      aes,
      Buffer.concat([decode(data), decode(tag)])
    );
    assert.deepEqual(JSON.parse(new TextDecoder().decode(result)), {
      challenge_id: 'test-id',
      username: 'admin',
      password: ' test input ',
      old_password: ' old pass ',
      new_password: ' new pass '
    });
  }
});
