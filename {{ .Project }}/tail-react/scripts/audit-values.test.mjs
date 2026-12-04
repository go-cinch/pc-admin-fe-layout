import assert from "node:assert/strict";
import { test } from "node:test";
import {
  auditOutcome,
  completedSuccessRate,
} from "../src/pages/Audit/audit-values.ts";
import {
  auditListFields,
  auditDetailFields,
} from "../src/utils/admin/list-fields.ts";

test("MFA challenges remain distinct from completed attempts", () => {
  assert.equal(
    auditOutcome({ status: 403, outcome: "mfa_challenge" }),
    "mfa_challenge",
  );
  assert.equal(auditOutcome({ status: 403, outcome: "failure" }), "failure");
  assert.equal(auditOutcome({ status: 200, outcome: "failure" }), "failure");
  assert.equal(completedSuccessRate(2, 1), "66.6%");
  assert.equal(completedSuccessRate(), "—");
});
test("login list projections identify operation and outcome without payloads", () => {
  const fields = auditListFields("login", [
    "occurred_at",
    "username",
    "status",
    "ip",
    "user_agent",
  ]);
  assert.equal(
    fields,
    "id,occurred_at,operation,username,status,ip,user_agent,outcome",
  );
  assert.ok(auditDetailFields.operation.split(",").includes("user_id"));
  assert.ok(!auditDetailFields.login.split(",").includes("request_params"));
});
