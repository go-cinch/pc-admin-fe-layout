import { test } from "node:test";
import assert from "node:assert/strict";
import { compactEncrypt } from "../src/api/jwe.ts";
const decode = (value) => Buffer.from(value, "base64url");
test("Auth can decrypt the selected credential purpose and the unmodified password", async () => {
  const rsa = await crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: Uint8Array.of(1, 0, 1),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );
  const challenge = {
    public_key: await crypto.subtle.exportKey("jwk", rsa.publicKey),
    key_id: "unit",
    challenge_id: "test-id",
    expired_at: 100,
  };
  for (const [purpose, typ] of [
    ["login", "login+jwe"],
    ["totp_setup", "totp-setup+jwe"],
    ["sensitive", "sensitive+jwe"],
    ["email_bind", "email-bind+jwe"],
    ["email_unbind", "email-unbind+jwe"],
  ]) {
    const [header, key, iv, data, tag] = (
      await compactEncrypt(challenge, purpose, { password: " test input " })
    ).split(".");
    assert.deepEqual(JSON.parse(decode(header)), {
      alg: "RSA-OAEP-256",
      enc: "A256GCM",
      kid: "unit",
      typ,
    });
    const raw = await crypto.subtle.decrypt(
      { name: "RSA-OAEP" },
      rsa.privateKey,
      decode(key),
    );
    const aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "decrypt",
    ]);
    const result = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decode(iv),
        additionalData: Buffer.from(header),
        tagLength: 128,
      },
      aes,
      Buffer.concat([decode(data), decode(tag)]),
    );
    assert.deepEqual(JSON.parse(new TextDecoder().decode(result)), {
      challenge_id: "test-id",
      password: " test input ",
    });
  }
});
