import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authLayoutToPosition,
  claimAnonymousAuthLayout,
  claimAnonymousTheme,
  clearAnonymousAuthLayout,
  clearAnonymousTheme,
  clearTailLoginPageUIPreferences,
  markAnonymousAuthLayout,
  markAnonymousTheme,
  positionToAuthLayout,
  readTailLoginPagePreferences,
  resolveTailBrowserLocaleTag,
  resolveTailGlobalPreference,
  resolveTailIncrementalUIPatch,
  writeTailLoginPagePreferences,
} from "../src/utils/pendingTheme.ts";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
}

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

test("browser locale resolution uses OS language before backend default", () => {
  assert.equal(
    resolveTailBrowserLocaleTag(["zh-CN", "en-US"], "zh-CN", ["en-US", "en"]),
    "en-US",
  );
  assert.equal(
    resolveTailBrowserLocaleTag(["zh-CN", "en-US"], "en-US", ["zh-Hans-CN"]),
    "zh-CN",
  );
  assert.equal(
    resolveTailBrowserLocaleTag(["zh-CN", "en-US"], "zh-CN", ["ja-JP"]),
    "zh-CN",
  );
});

test("login-page preference cache persists updates and clears only UI on reset", () => {
  const store = memoryStorage();
  writeTailLoginPagePreferences(
    {
      language: "zh-CN",
      timezone: "Asia/Tokyo",
      app: { auth_page_layout: "panel-left" },
      theme: { mode: "light", builtin_type: "violet", color_primary: "#7c3aed" },
    },
    store,
  );
  assert.deepEqual(readTailLoginPagePreferences(store), {
    language: "zh-CN",
    timezone: "Asia/Tokyo",
    app: { auth_page_layout: "panel-left" },
    theme: { mode: "light", builtin_type: "violet", color_primary: "#7c3aed" },
  });
  clearTailLoginPageUIPreferences(store);
  assert.deepEqual(readTailLoginPagePreferences(store), {
    language: "zh-CN",
    timezone: "Asia/Tokyo",
  });
});

test("post-login reconciliation prioritizes backend metadata and merges missing frontend increments", () => {
  assert.deepEqual(
    resolveTailGlobalPreference({
      backend: "Asia/Shanghai",
      cached: "Asia/Tokyo",
      system: "UTC",
    }),
    { value: "Asia/Shanghai", shouldSave: false },
  );
  assert.deepEqual(
    resolveTailGlobalPreference({
      backend: "",
      cached: "zh-CN",
      system: "en-US",
    }),
    { value: "zh-CN", shouldSave: true },
  );

  const defaults = {
    app: { auth_page_layout: "panel-right" },
    theme: { mode: "dark", builtin_type: "default", color_primary: "#465fff" },
  };
  const serverEffective = {
    app: { auth_page_layout: "panel-left" },
    theme: { mode: "light", builtin_type: "default", color_primary: "#465fff" },
  };
  const cached = {
    app: { auth_page_layout: "panel-left" },
    theme: { mode: "dark", builtin_type: "violet", color_primary: "#7c3aed" },
  };
  assert.deepEqual(
    resolveTailIncrementalUIPatch(serverEffective, defaults, undefined, cached),
    {},
  );
  assert.deepEqual(
    resolveTailIncrementalUIPatch(
      serverEffective,
      defaults,
      {
        mode: "dark",
        authLayout: "panel-center",
        themeColor: { builtinType: "violet", colorPrimary: "#7c3aed" },
      },
      cached,
    ),
    {
      app: { auth_page_layout: "panel-center" },
      theme: { mode: "dark", builtin_type: "violet", color_primary: "#7c3aed" },
    },
  );
});
