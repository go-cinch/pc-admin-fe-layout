import assert from 'node:assert/strict'
import test from 'node:test'
import { publishInput, type MessageDraft } from '../src/views/msg/publish-input'

test('an explicit audience is required and switching to broadcast preserves the draft selection', () => {
  const draft: MessageDraft = {
    title: 'Notice',
    content: 'Hello',
    type: 'notice',
    scope: '',
    recipient_ids: [1, 3],
    expired_at: null
  }
  assert.equal(publishInput(draft), undefined)
  draft.scope = 'all'
  assert.deepEqual(publishInput(draft)?.recipient_ids, [])
  draft.scope = 'targeted'
  const sent = publishInput(draft)!
  assert.deepEqual(sent.recipient_ids, [1, 3])
  sent.recipient_ids!.pop()
  assert.deepEqual(draft.recipient_ids, [1, 3])
})
