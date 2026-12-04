import type { MsgInput } from '@/api/msg'

export type MessageDraft = Omit<MsgInput, 'scope'> & { scope: '' | MsgInput['scope'] }

export function publishInput(draft: MessageDraft): MsgInput | undefined {
  if (!draft.scope) return
  return {
    ...draft,
    scope: draft.scope,
    recipient_ids: draft.scope === 'targeted' ? [...(draft.recipient_ids ?? [])] : []
  }
}
