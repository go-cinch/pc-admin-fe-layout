import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canVisit,
  destination,
  requiredStep,
  resolveRequirements,
} from "../src/utils/authNavigation.ts";

const grants = {
  menus: ["/system/role", "/system/user"],
  navigation: [{ children: [{ menu_path: "/system/user" }] }],
};
test("landing uses authorized tree order and falls back to profile", () => {
  assert.equal(destination(grants), "/system/user");
  assert.equal(destination({ menus: [] }), "/profile");
  assert.equal(canVisit(grants, "/dashboard/overview"), false);
});
test("authorized local deep links preserve search and hash", () => {
  assert.equal(
    destination(grants, "/profile?from=login#security"),
    "/profile?from=login#security",
  );
  for (const other of [
    "/system/developer",
    "//elsewhere.org",
    "/\\elsewhere.org",
    "/auth/login",
  ]) {
    assert.equal(destination(grants, other), "/system/user");
  }
});
const clear = {
  totp_enrollment_required: false,
  password_reset_required: false,
  email_binding_required: false,
};
test("requirements are processed in service order and fail closed on incomplete status", () => {
  assert.equal(
    requiredStep({
      ...clear,
      totp_enrollment_required: true,
      password_reset_required: true,
    }),
    "totp",
  );
  assert.equal(
    requiredStep({
      ...clear,
      password_reset_required: true,
      email_binding_required: true,
    }),
    "password",
  );
  assert.equal(
    requiredStep({ ...clear, email_binding_required: true }),
    "email",
  );
  assert.throws(() => requiredStep({}));
});
test("only hidden optional gates are acknowledged, re-reading after each write", async () => {
  const status = [
    {
      ...clear,
      totp_enrollment_required: true,
      totp_skip_allowed: true,
      totp_onboarding_hidden: true,
    },
    {
      ...clear,
      password_reset_required: true,
      password_reset_skip_allowed: true,
      password_reset_onboarding_hidden: true,
    },
    { ...clear, email_binding_required: true },
  ];
  const skipped = [];
  const last = await resolveRequirements(
    async () => status.shift(),
    async (step) => skipped.push(step),
  );
  assert.deepEqual(skipped, ["totp", "password"]);
  assert.equal(requiredStep(last), "email");
  const mandatory = {
    ...clear,
    totp_enrollment_required: true,
    totp_onboarding_hidden: true,
  };
  assert.equal(
    await resolveRequirements(async () => mandatory, assert.fail),
    mandatory,
  );
});
test("a repeated unchanged hidden gate fails without a second mutation", async () => {
  let writes = 0;
  await assert.rejects(
    resolveRequirements(
      async () => ({
        ...clear,
        totp_enrollment_required: true,
        totp_skip_allowed: true,
        totp_onboarding_hidden: true,
      }),
      async () => {
        writes++;
      },
    ),
  );
  assert.equal(writes, 1);
});

test("a visible optional step must wait for the user's choice", async () => {
  const visible = {
    ...clear,
    password_reset_required: true,
    password_reset_skip_allowed: true,
  };
  assert.equal(
    await resolveRequirements(async () => visible, assert.fail),
    visible,
  );
});

test("only the account that left a private deep link may resume it", async () => {
  const { rememberReturn, consumeReturn } =
    await import("../src/utils/authNavigation.ts");
  const map = new Map();
  const storage = {
    setItem: (key, value) => map.set(key, value),
    getItem: (key) => map.get(key) ?? null,
    removeItem: (key) => map.delete(key),
  };
  const privatePath = "/system/user?record=23#details";
  rememberReturn(storage, 17, privatePath, grants);
  assert.equal(consumeReturn(storage, 18), undefined);
  rememberReturn(storage, 17, privatePath, grants);
  assert.equal(consumeReturn(storage, 17), privatePath);
  assert.equal(consumeReturn(storage, 17), undefined);
  rememberReturn(storage, 17, privatePath, grants);
  assert.equal(consumeReturn(storage, 17, "/profile"), "/profile");
});
