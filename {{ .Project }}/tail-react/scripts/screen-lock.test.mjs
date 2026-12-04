import { test } from "node:test";
import assert from "node:assert/strict";
import { createLock, unlocks, lockKey } from "../src/utils/screenLock.ts";

test("screen lock survives serialization and accepts only the exact password", async () => {
  const first = await createLock(" lock ");
  const second = await createLock(" lock ");
  assert.notDeepEqual(first, second);
  assert.deepEqual(Object.keys(first).sort(), ["digest", "salt"]);
  assert.equal(
    await unlocks(JSON.parse(JSON.stringify(first)), " lock "),
    true,
  );
  assert.equal(await unlocks(first, "lock"), false);
  assert.notEqual(lockKey(1), lockKey(2));
});
