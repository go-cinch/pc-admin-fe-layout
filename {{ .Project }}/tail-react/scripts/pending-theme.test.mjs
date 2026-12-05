import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authLayoutToPosition,
  claimAnonymousAuthLayout,
  claimAnonymousTheme,
  clearAnonymousAuthLayout,
  clearAnonymousTheme,
  markAnonymousAuthLayout,
  markAnonymousTheme,
  positionToAuthLayout,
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

test("an explicitly selected auth layout maps cleanly and is claimed only by its owner", () => {
  const values = new Map();
  const storage = {
    getItem: (k) => values.get(k),
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
  assert.equal(authLayoutToPosition("panel-left"), "start");
  assert.equal(authLayoutToPosition("panel-center"), "center");
  assert.equal(authLayoutToPosition("panel-right"), "end");
  assert.equal(positionToAuthLayout("start"), "panel-left");
  assert.equal(positionToAuthLayout("center"), "panel-center");
  assert.equal(positionToAuthLayout("end"), "panel-right");
  assert.equal(claimAnonymousAuthLayout(storage, 5), undefined);
  markAnonymousAuthLayout(storage, "panel-left");
  assert.equal(claimAnonymousAuthLayout(storage, 5), "panel-left");
  assert.equal(claimAnonymousAuthLayout(storage, 5), "panel-left");
  assert.equal(claimAnonymousAuthLayout(storage, 6), undefined);
  clearAnonymousAuthLayout(storage);
  assert.equal(claimAnonymousAuthLayout(storage, 5), undefined);
});
