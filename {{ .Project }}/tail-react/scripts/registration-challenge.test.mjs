import assert from "node:assert/strict";
import { test } from "node:test";
import { RegistrationChallenge } from "../src/utils/registrationChallenge.ts";

test("blur and submit share an availability lookup and success consumes the exact credentials once", async () => {
  const names = [];
  const challenge = new RegistrationChallenge(async (name) => {
    names.push(name);
    return true;
  });
  const blurred = challenge.available("applicant");
  const { status, candidate } = await challenge.prepare(
    " applicant ",
    "  pass  ",
  );
  assert.equal(await blurred, true);
  assert.deepEqual(names, ["applicant"]);
  assert.equal(status, "ready");
  assert.deepEqual(candidate, { username: "applicant", password: "  pass  " });
  assert.equal(challenge.consume({ ...candidate }), false);
  assert.equal(challenge.consume(candidate), true);
  assert.equal(challenge.consume(candidate), false);
});

test("an edit invalidates both an in-flight lookup and a previously displayed slider", async () => {
  const lookup = Promise.withResolvers();
  const challenge = new RegistrationChallenge(() => lookup.promise);
  const old = challenge.prepare("applicant", "old");
  challenge.reset();
  lookup.resolve(true);
  assert.deepEqual(await old, { status: "cancelled" });
  const { candidate } = await challenge.prepare("applicant", "current");
  challenge.reset();
  const replacement = await challenge.prepare("applicant", "current");
  assert.equal(challenge.consume(candidate), false);
  assert.equal(challenge.consume(replacement.candidate), true);
});

test("duplicate names never start a challenge and a failed availability check can be retried", async () => {
  let result = "offline";
  const challenge = new RegistrationChallenge(async () => {
    if (result === "offline") throw new Error(result);
    return result === "available";
  });
  await assert.rejects(challenge.prepare("applicant", "pass"), /offline/);
  result = "used";
  assert.deepEqual(await challenge.prepare("applicant", "pass"), {
    status: "duplicate",
  });
  result = "available";
  challenge.clearAvailability();
  assert.equal((await challenge.prepare("applicant", "pass")).status, "ready");
});
