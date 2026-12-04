import { test } from "node:test";
import assert from "node:assert/strict";
import {
  claimAnonymousTheme,
  clearAnonymousTheme,
  markAnonymousTheme,
} from "../src/utils/pendingTheme.ts";
test("an explicitly selected anonymous theme may be retried only by its original account", () => {
  const values = new Map();
  const storage = {
    getItem: (k) => values.get(k),
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
  assert.equal(claimAnonymousTheme(storage, 5), undefined);
  markAnonymousTheme(storage, "dark");
  assert.equal(claimAnonymousTheme(storage, 5), "dark");
  assert.equal(claimAnonymousTheme(storage, 5), "dark");
  assert.equal(claimAnonymousTheme(storage, 6), undefined);
  markAnonymousTheme(storage, "light");
  assert.equal(claimAnonymousTheme(storage, 6), "light");
  clearAnonymousTheme(storage);
  assert.equal(claimAnonymousTheme(storage, 6), undefined);
});
