import { Buffer } from 'node:buffer';

import { describe, expect, it } from 'vitest';

import { compactEncrypt, CREDENTIAL_TYPES } from './jwe';

const decode = (value: string) => Buffer.from(value, 'base64url');

describe('compactEncrypt', () => {
  it('encrypts all credential purposes, trims username, and preserves password whitespace', async () => {
    const rsa = await crypto.subtle.generateKey(
      {
        hash: 'SHA-256',
        modulusLength: 2048,
        name: 'RSA-OAEP',
        publicExponent: Uint8Array.of(1, 0, 1),
      },
      true,
      ['encrypt', 'decrypt'],
    );
    const challenge = {
      challenge_id: 'test-id',
      expired_at: 100,
      key_id: 'unit',
      public_key: await crypto.subtle.exportKey('jwk', rsa.publicKey),
    };

    for (const [purpose, typ] of Object.entries(CREDENTIAL_TYPES) as Array<
      [keyof typeof CREDENTIAL_TYPES, string]
    >) {
      const [header, key, iv, data, tag] = (
        await compactEncrypt(challenge, purpose, {
          new_password: ' next pass ',
          password: ' test input ',
          username: '  admin  ',
        })
      ).split('.');

      expect(JSON.parse(decode(header!).toString('utf8'))).toEqual({
        alg: 'RSA-OAEP-256',
        enc: 'A256GCM',
        kid: 'unit',
        typ,
      });

      const raw = await crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        rsa.privateKey,
        decode(key!),
      );
      const aes = await crypto.subtle.importKey(
        'raw',
        raw,
        'AES-GCM',
        false,
        ['decrypt'],
      );
      const result = await crypto.subtle.decrypt(
        {
          additionalData: Buffer.from(header!),
          iv: decode(iv!),
          name: 'AES-GCM',
          tagLength: 128,
        },
        aes,
        Buffer.concat([decode(data!), decode(tag!)]),
      );

      expect(JSON.parse(new TextDecoder().decode(result))).toEqual({
        challenge_id: 'test-id',
        new_password: ' next pass ',
        password: ' test input ',
        username: 'admin',
      });
    }
  });
});
