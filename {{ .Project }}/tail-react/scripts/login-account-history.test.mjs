import assert from "node:assert/strict";
import test from "node:test";
import {
  readLoginAccountHistory,
  recordLoginAccount,
  writeLoginAccountHistory,
} from "../src/utils/loginAccountHistory.ts";

function useBrowserHistory(t) {
  const stores = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: { hostname: "tail.test" },
      localStorage: {
        getItem: (key) => stores.get(key) ?? null,
        setItem: (key, value) => stores.set(key, value),
        removeItem: (key) => stores.delete(key),
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
  });
  return stores;
}

test("login history keeps the ten most recent unique account names", (t) => {
  useBrowserHistory(t);
  for (let i = 0; i < 12; i++) recordLoginAccount(`user-${i}`);
  recordLoginAccount("  user-4  ");
  recordLoginAccount(" ");
  assert.deepEqual(readLoginAccountHistory(), [
    "user-4", "user-11", "user-10", "user-9", "user-8",
    "user-7", "user-6", "user-5", "user-3", "user-2",
  ]);
});

test("clearing login history removes stored names without changing another host", (t) => {
  const stores = useBrowserHistory(t);
  stores.set("LOGIN_ACCOUNT_HISTORY_other.test", '["other"]');
  stores.set("REMEMBER_ME_CREDENTIALS_tail.test", "legacy-sample");
  writeLoginAccountHistory(["sample", "sample", null]);
  assert.deepEqual(readLoginAccountHistory(), ["sample"]);
  writeLoginAccountHistory([]);
  assert.deepEqual([...stores.entries()], [["LOGIN_ACCOUNT_HISTORY_other.test", '["other"]']]);
});
