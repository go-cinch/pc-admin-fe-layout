import type { MsgInput } from "../api/msg";

export type MessageDraft = Omit<MsgInput, "scope"> & {
  scope: MsgInput["scope"] | "";
};

export function emptyMessageDraft(): MessageDraft {
  return {
    title: "",
    content: "",
    type: "notice",
    scope: "",
    recipient_ids: [],
    expired_at: null,
  };
}

export function messagePayload(
  draft: MessageDraft,
  expiresAt: number | null,
): MsgInput | undefined {
  if (
    !draft.scope ||
    (draft.scope === "targeted" && !draft.recipient_ids?.length)
  )
    return;
  return {
    ...draft,
    scope: draft.scope,
    recipient_ids:
      draft.scope === "targeted" ? [...(draft.recipient_ids ?? [])] : [],
    expired_at: expiresAt,
  };
}
