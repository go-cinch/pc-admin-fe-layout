import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyMessageDraft,
  messagePayload,
} from "../src/utils/messageDraft.ts";

test("creating a message never implicitly chooses broadcast", () => {
  const draft = emptyMessageDraft();
  assert.equal(draft.scope, "");
  assert.equal(messagePayload(draft, null), undefined);
  assert.equal(
    messagePayload({ ...draft, scope: "targeted" }, null),
    undefined,
  );
});
test("only recipients in the submitted selection are included", () => {
  const draft = {
    ...emptyMessageDraft(),
    scope: "targeted",
    recipient_ids: [3, 8],
  };
  const outgoing = messagePayload(draft, 1000);
  draft.recipient_ids.pop();
  assert.deepEqual(outgoing.recipient_ids, [3, 8]);
  assert.deepEqual(
    messagePayload({ ...draft, scope: "all" }, null).recipient_ids,
    [],
  );
  assert.equal(outgoing.expired_at, 1000);
});
