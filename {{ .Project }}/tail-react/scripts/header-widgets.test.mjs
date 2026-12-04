import assert from "node:assert/strict";
import { test } from "node:test";
import { widgetOrder, widgetPosition } from "../src/utils/headerWidgets.ts";
test("stored widget order deduplicates known entries and retains newly supported widgets", () => {
  const order = widgetOrder({
    widget: { order: ["timezone", "missing", "globalSearch", "timezone"] },
  });
  assert.deepEqual(order.slice(0, 2), ["timezone", "globalSearch"]);
  assert.equal(new Set(order).size, 10);
  assert.equal(order.includes("missing"), false);
});
test("settings and account actions use their own placement fields", () => {
  const prefs = {
    app: { preferences_button_position: "fixed" },
    widget: { order: [], theme_toggle_button_position: "user-dropdown" },
  };
  assert.equal(widgetPosition(prefs, "preferences"), "fixed");
  assert.equal(widgetPosition(prefs, "themeToggle"), "user-dropdown");
  assert.equal(widgetPosition(undefined, "logoutBtn"), "user-dropdown");
});
test("Tail preference labels remain text beside the server's nested preference catalog", async () => {
  const { readFile } = await import("node:fs/promises");
  const { widgetLabels } = await import("../src/utils/headerWidgets.ts");
  for (const locale of ["en", "zh"]) {
    const messages = JSON.parse(
      await readFile(
        new URL(`../src/locales/${locale}/common.json`, import.meta.url),
        "utf8",
      ),
    );
    const catalog = {
      ...messages,
      preferences: { theme: { mode: "server" }, header: { enable: "server" } },
    };
    const read = (key) =>
      key.split(".").reduce((node, segment) => node?.[segment], catalog);
    for (const key of [
      widgetLabels.preferences,
      "tailPreferences.theme",
      "tailPreferences.header",
      "tailPreferences.user-dropdown",
    ]) {
      assert.equal(typeof read(key), "string");
    }
  }
});
