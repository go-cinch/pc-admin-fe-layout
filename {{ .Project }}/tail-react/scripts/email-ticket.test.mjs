import assert from "node:assert/strict";
import { test } from "node:test";
import { emailRetryDeadline } from "../src/utils/emailTicket.ts";

test("a zero cooldown never leaves the send button waiting for an unscheduled tick", () => {
  for (const retryAt of [undefined, 0, 99, 100])
    assert.equal(emailRetryDeadline(100, retryAt, 10_000), 0);
});
test("resend uses server-relative milliseconds even when the browser clock differs", () => {
  assert.equal(emailRetryDeadline(100_000, 103_000, 500), 3500);
});
