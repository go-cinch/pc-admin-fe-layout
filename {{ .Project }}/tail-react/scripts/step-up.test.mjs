import { test } from "node:test";
import assert from "node:assert/strict";
import { needsSensitivePreflight } from "../src/api/verificationPolicy.ts";
import {
  dismissVerification,
  requestVerification,
  subscribeVerification,
} from "../src/api/verificationPrompt.ts";

test("sensitive writes request verification before sending credentials or publishing", () => {
  for (const [method, path] of [
    ["POST", "/user"],
    ["PATCH", "/role/4"],
    ["POST", "/totp/setup"],
    ["PATCH", "/metadata"],
    ["POST", "/mail-template/2/publish"],
    ["DELETE", "/dictionary?q=a"],
  ]) {
    assert.equal(needsSensitivePreflight(method, path, true), true);
  }
  for (const [method, path] of [
    ["GET", "/role"],
    ["POST", "/mail-template"],
    ["PATCH", "/mail-template/2"],
    ["POST", "/pub/login"],
    ["POST", "/email/sensitive-code"],
  ]) {
    assert.equal(needsSensitivePreflight(method, path, true), false);
  }
});
test("concurrent operations share one interactive prompt and replay without reusable code", async () => {
  let prompt;
  let opened = 0;
  const stop = subscribeVerification((req) => {
    prompt = req;
    if (req) opened++;
  });
  try {
    const result = requestVerification(
      { email: false, totp: true },
      async (headers) => headers,
      () => false,
    );
    const concurrent = requestVerification(
      { email: true, totp: false },
      async (headers) => headers,
      () => false,
    );
    assert.equal(opened, 1);
    await prompt.confirm({ "X-TOTP-Code": "example" });
    assert.deepEqual(await result, { "X-TOTP-Code": "example" });
    assert.deepEqual(await concurrent, {});
    assert.equal(prompt, null);
    const cancelled = requestVerification(
      { email: false, totp: true },
      async (headers) => headers,
      () => false,
    );
    const cancelledWaiter = requestVerification(
      { email: false, totp: true },
      async (headers) => headers,
      () => false,
    );
    dismissVerification();
    await assert.rejects(cancelled, { name: "AbortError" });
    await assert.rejects(cancelledWaiter, { name: "AbortError" });
    assert.equal(prompt, null);
  } finally {
    stop();
  }
});
test("rejected proof stays in the prompt and a later confirmation completes the same operation once", async () => {
  let prompt;
  const stop = subscribeVerification((p) => {
    prompt = p;
  });
  try {
    let attempts = 0,
      writes = 0;
    const result = requestVerification(
      { email: false, totp: true },
      async ({ code }) => {
        attempts++;
        if (code !== "valid") throw new Error("invalid");
        return ++writes;
      },
      (e) => e.message === "invalid",
    );
    await assert.rejects(prompt.confirm({ code: "bad" }));
    assert.ok(prompt);
    assert.equal(writes, 0);
    await prompt.confirm({ code: "valid" });
    assert.equal(await result, 1);
    assert.equal(attempts, 2);
    assert.equal(prompt, null);
  } finally {
    stop();
  }
});
