"use client";
import { messagePreviewFields } from "@/utils/admin/list-fields";
import { canAutoMarkMessageRead, messagePermissions } from "@/utils/message-permissions";
import { useAdminNow } from "@/utils/admin/clock";
import { useDefaultPageSize } from "@/utils/admin/page-size";
import { messageAttention, visitMessages } from "@/utils/message-attention";
import { useAuth } from "@/context/AuthContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import { msgApi, msgChanged, type Msg } from "@/api/msg";
import {emptyMessageDraft as emptyDraft,messagePayload,type MessageDraft} from "@/utils/messageDraft";
const DAY_MS = 24 * 60 * 60 * 1000;
export function useMessages(
  sent: boolean,
  readable: boolean,
  tr: (key: string, values?: Record<string, string | number>) => string,
  parseExpiry: (value: string) => number,
  listFields = messagePreviewFields,
  previewSize?: number,
) {
  const now = useAdminNow();
  const defaultSize = useDefaultPageSize();
  const auth = useAuth();
  const latestAccess = useRef(auth);
  useEffect(() => { latestAccess.current = auth; }, [auth]);
  const attentionUser = auth.user?.id;
  const permissions = messagePermissions(auth, sent);
  const allowed = (control: string) => permissions.canRead && permissions.canControl(control);
  useEffect(() => {
    if (!sent && readable) visitMessages(attentionUser);
  }, [sent, readable, attentionUser]);

  const [query, setQuery] = useState(""),
    [scope, setScope] = useState("");
  const [rows, setRows] = useState<Msg[]>([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(1),
    [size, setSize] = useState(previewSize ?? defaultSize);
  useEffect(() => {
    setSize(previewSize ?? defaultSize);
    setPage(1);
  }, [defaultSize, previewSize]);

  const [type, setType] = useState(""),
    [status, setStatus] = useState(""),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(false),
    [selected, setSelected] = useState<Msg | null>(null),
    [detailLoading, setDetailLoading] = useState(false);
  const [compose, setCompose] = useState(false),
    [draft, setDraft] = useState<MessageDraft>(emptyDraft),
    [expiry, setExpiry] = useState(""),
    [attempted, setAttempted] = useState(false),
    [sendError, setSendError] = useState("");
  const [pendingSends, setPendingSends] = useState<Map<string,string>>(() => new Map());
  const [rejectedRecipients,setRejectedRecipients] = useState("");
  const payload=messagePayload(draft,expiry?parseExpiry(expiry):null);
  const signature=JSON.stringify(payload);
  const unconfirmed=pendingSends.has(signature);
  const recipients=(draft.recipient_ids??[]).join(",");
  const invalidRecipients=draft.scope==="targeted" && !!recipients && recipients===rejectedRecipients;
  const [confirmation, setConfirmation] = useState<
    "delete" | "clear" | "deleteSelected" | "readSelected" | ""
  >("");
  const [clearIDs, setClearIDs] = useState<number[]>([]);
  const generation = useRef(0),
    detailGeneration = useRef(0),
    mounted = useRef(true),
    sending = useRef(false);
  const load = useCallback(async () => {
    const current = ++generation.current;
    if (!readable) {
      setRows([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await msgApi.list(sent, {
        f: listFields,
        p: page,
        s: size,
        ...(type ? { type } : {}),
        ...(query ? { q: query } : {}),
        ...(scope ? { scope } : {}),
        ...(!sent && status ? { read: status === "read" } : {}),
      });
      if (current !== generation.current || !mounted.current) return;
      if (!result.items.length && page > 1 && result.t <= (page - 1) * size) {
        setPage((p) => p - 1);
        return;
      }
      setRows(result.items);
      setTotal(result.t);
    } catch (e) {
      if (current === generation.current && mounted.current) {
        setError((e as Error).message);
        setRows([]);
      }
    } finally {
      if (current === generation.current && mounted.current) setLoading(false);
    }
  }, [sent, readable, page, size, type, status, query, scope, listFields]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      detailGeneration.current++;
    };
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && !sending.current) void load();
    };
    const timer = setInterval(refresh, 30000);
    window.addEventListener("cinch-msg-changed", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("cinch-msg-changed", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  const configuredDays = auth.options?.msg_broadcast_expiry_days;
  const broadcastExpiryDays =
    typeof configuredDays === "number" &&
    Number.isInteger(configuredDays) &&
    configuredDays > 0
      ? configuredDays
      : 90;
  const parsedExpiry = expiry ? parseExpiry(expiry) : NaN;
  const maxBroadcastExpiry =
    draft.scope === "all" ? now + broadcastExpiryDays * DAY_MS : undefined;
  const issues = {
    scope: draft.scope ? "" : tr("selectAudience"),
    title:
      !draft.title.trim() || [...draft.title.trim()].length > 200
        ? tr("titleError")
        : "",
    content:
      !draft.content.trim() || [...draft.content.trim()].length > 20000
        ? tr("contentError")
        : "",
    recipients:
      draft.scope === "targeted" &&
      (!draft.recipient_ids?.length || draft.recipient_ids.length > 1000)
        ? tr("recipientError")
        : invalidRecipients ? tr("replaceRecipients") : "",
    expiry:
      !unconfirmed &&
      expiry &&
      (!Number.isFinite(parsedExpiry) ||
        parsedExpiry <= now ||
        (maxBroadcastExpiry !== undefined && parsedExpiry > maxBroadcastExpiry))
        ? draft.scope === "all"
          ? tr("broadcastExpiryError", { days: broadcastExpiryDays })
          : tr("expiryError")
        : "",
  };
  async function openDetail(row: Msg) {
    if (!allowed("view-detail")) return;
    const current = ++detailGeneration.current;
    setDetail(true);
    setSelected(null);
    setDetailLoading(true);
    try {
      const value = await msgApi.get(row.id, sent);
      if (current !== detailGeneration.current || !mounted.current) return;
      setSelected(value);
      if (canAutoMarkMessageRead(latestAccess.current, sent, value.read_at)) {
        await msgApi.read(value.id);
        setSelected({ ...value, read_at: Date.now() });
        msgChanged();
        await load();
      }
    } catch (e) {
      if (mounted.current) {
        setDetail(false);
        setError((e as Error).message);
      }
    } finally {
      if (current === detailGeneration.current && mounted.current)
        setDetailLoading(false);
    }
  }
  const closeDetail = () => {
    detailGeneration.current++;
    setDetail(false);
  };
  async function mark(row: Msg) {
    if (sent || !allowed("mark-read") || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await msgApi.read(row.id);
      msgChanged();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  function newMessage() {
    if (!permissions.canRead || !permissions.canSend) return;
    void auth.refreshOptions().catch(() => {});
    setPendingSends(new Map());
    setRejectedRecipients("");
    setDraft(emptyDraft());
    setExpiry("");
    setAttempted(false);
    setSendError("");
    setCompose(true);
  }
  async function send() {
    if (!permissions.canRead || !permissions.canSend || sending.current) return;
    setAttempted(true);
    if (!payload || invalidRecipients || Object.values(issues).some(Boolean)) return;
    if (!unconfirmed && payload.expired_at !== null && payload.expired_at <= Date.now()) {
      setSendError(tr("expiryError"));
      return;
    }
    sending.current = true;
    setBusy(true);
    setSendError("");
    const key=pendingSends.get(signature)??crypto.randomUUID();
    try {
      const published = await msgApi.send(payload, key);
      setPendingSends(new Map());
      setSelected(published);
      setDetail(true);
      setCompose(false);
      msgChanged();
      if (page !== 1) setPage(1);
      else await load();
    } catch (e) {
      if(e instanceof DOMException && e.name==="AbortError")return;
      const uncertain = !(e instanceof ApiError) || e.status >= 500;
      const invalid = e instanceof ApiError && e.data.error_code === "MSG_INVALID_RECIPIENT";
      if(uncertain)setPendingSends(old=>new Map(old).set(signature,key));
      if(invalid)setRejectedRecipients(recipients);
      setSendError(uncertain ? tr("deliveryUnconfirmed") : invalid ? "" : (e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  async function readAll() {
    if (sending.current || sent || !allowed("read-all")) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await msgApi.readAll();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      msgChanged();
      await load();
      sending.current = false;
      setBusy(false);
    }
  }
  const [pendingIDs, setPendingIDs] = useState<number[]>([]);
  const pendingSent = useRef(sent);
  function requestBulk(
    ids: number[],
    action: "deleteSelected" | "readSelected",
  ) {
    if (sending.current || !ids.length || !allowed(action === "readSelected" ? "mark-selected-read" : "delete-selected") || (sent && action === "readSelected"))
      return;
    pendingSent.current = sent;
    setPendingIDs([...new Set(ids)]);
    setConfirmation(action);
  }
  async function confirm() {
    const control = confirmation === "readSelected" ? "mark-selected-read" : ["clear", "deleteSelected"].includes(confirmation) ? "delete-selected" : "delete";
    if (sending.current || !allowed(control) || (sent && confirmation === "readSelected")) return false;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      if (
        confirmation === "deleteSelected" ||
        confirmation === "readSelected"
      ) {
        for (const id of pendingIDs) {
          if (confirmation === "readSelected") await msgApi.read(id);
          else await msgApi.remove(id, pendingSent.current);
          setPendingIDs((ids) => ids.filter((value) => value !== id));
        }
      } else if (confirmation === "clear") {
        for (const id of clearIDs) await msgApi.remove(id, false);
      } else if (selected) await msgApi.remove(selected.id, sent);
      setConfirmation("");
      closeDetail();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      msgChanged();
      await load();
      sending.current = false;
      setBusy(false);
    }
  }

  const dirty =
    compose &&
    (JSON.stringify(draft) !== JSON.stringify(emptyDraft()) || !!expiry);
  useEffect(() => {
    if (!dirty) return;
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  return {
    query,
    setQuery: (value: string) => {
      setPage(1);
      setQuery(value);
    },
    scope,
    setScope: (value: string) => {
      setPage(1);
      setScope(value);
    },
    rows,
    total,
    page,
    setPage,
    size,
    setSize,
    type,
    status,
    setType: (v: string) => {
      setPage(1);
      setType(v);
    },
    setStatus: (v: string) => {
      setPage(1);
      setStatus(v);
    },
    loading,
    error,
    busy,
    load,
    detail,
    closeDetail,
    selected,
    detailLoading,
    openDetail,
    mark,
    compose,
    setCompose,
    draft,
    setDraft: (update: typeof draft | ((old: typeof draft) => typeof draft)) => {
      setDraft(update);
      setSendError("");
    },
    unconfirmed,
    hasPending: pendingSends.size > 0,
    invalidRecipients,
    expiry,
    setExpiry,
    broadcastExpiryDays,
    attempted,
    sendError,
    issues,
    newMessage,
    send,
    dirty,
    clearCount: clearIDs.length,
    clearPreview: () => {
      if (!allowed("delete-selected")) return;
      setClearIDs(rows.map((row) => row.id));
      setConfirmation("clear");
    },
    readAll,
    requestBulk,
    confirmation,
    setConfirmation,
    confirm,
    remove: (row: Msg) => {
      if (!allowed("delete")) return;
      setSelected(row);
      setConfirmation("delete");
    },
  };
}
export function useUnreadCount() {
  const auth = useAuth();
  const attentionUser = auth.user?.id;
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let disposed = false,
      busy = false,
      queued = false;
    async function refresh() {
      if (disposed || document.hidden) return;
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      try {
        const result = await msgApi.count(attentionUser);
        if (!disposed && result.user_id === attentionUser) {
          messageAttention.update(result);
          setCount(messageAttention.count(attentionUser));
        }
      } catch {
        if (!disposed) setCount(null);
      } finally {
        busy = false;
        if (queued && !disposed) {
          queued = false;
          void refresh();
        }
      }
    }
    const syncSeen = () => setCount(messageAttention.count(attentionUser));
    window.addEventListener("cinch-msg-seen", syncSeen);
    window.addEventListener("storage", syncSeen);
    void refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("cinch-msg-changed", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      window.removeEventListener("cinch-msg-seen", syncSeen);
      window.removeEventListener("storage", syncSeen);
      clearInterval(timer);
      window.removeEventListener("cinch-msg-changed", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [attentionUser]);
  return count;
}
