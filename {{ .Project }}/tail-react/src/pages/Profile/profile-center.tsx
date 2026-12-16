"use client";
import { auditProfileFields } from "@/utils/admin/list-fields";
import { useAuth } from "@/context/AuthContext";
import { messagePermissions } from "@/utils/message-permissions";
import { useSearchParams } from "react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckLineIcon, ChevronDownIcon, ChevronUpIcon, CloseLineIcon, ContactRoundIcon, FingerprintIcon, GridIcon, LogoutIcon, MailIcon, ShieldCheckIcon, ShieldIcon } from "@/icons";
import Button from "@/components/ui/button/Button";
import Badge from "@/components/ui/badge/Badge";
import MessageTypeIcon from "@/components/common/MessageTypeIcon";
import MessagePage from "@/pages/System/MessagePage";
import { auditOutcome } from "@/pages/Audit/audit-values";
import {
  AButton,
  useAdminText,
  useAdminTimezone,
  useAdminIdentity,
  panelClass,
  mutedClass,
} from "@/pages/System/admin-ui";
import { getSelfAuditList } from "@/utils/admin/service";
import { adminDate, type AuditEvent } from "@/utils/admin/model";
import { msgApi, msgChanged, type Msg } from "@/api/msg";

const tabs = [
  { id: "overview", Icon: GridIcon },
  { id: "account", Icon: ContactRoundIcon },
  { id: "security", Icon: ShieldCheckIcon },
];

export default function ProfileCenter({ children }: { children: ReactNode }) {
  const text = useAdminText(),
    user = useAdminIdentity();
  const [inbox, setInbox] = useState<{ initialId?: number }>();
  const [unread, setUnread] = useState<number>();
  const inboxTrigger = useRef<HTMLElement | null>(null);
  const [params,setParams]=useSearchParams();
  const target =
    params.get("focus") === "email" || params.get("recover") === "totp"
      ? "security"
      : (params.get("tab") ?? window.location.hash.slice(1));
  const tab = tabs.some(({ id }) => id === target) ? target : "overview";
  const setTab=(value:string)=>setParams(current=>{const copy=new URLSearchParams(current);copy.set("tab",value);return copy;},{replace:true});
  const nav = useRef<HTMLDivElement>(null);
  const all = user?.permission.permission_scope === "*";
  const role = user?.role?.name;
  const features = [
    ["/dashboard/overview", "system-insights.overview"],
    ["/system/user", "system.menu.users"],
    ["/system/role", "system.menu.roles"],
    ["/system/user-group", "system.menu.groups"],
    ["/system/action", "system.menu.actions"],
    ["/system/dictionary", "system.menu.dictionary"],
    ["/system/developer", "developer.title"],
    ["/system/msg", "msg.manage"],
    ["/audit/login", "audit.login"],
    ["/audit/operation", "audit.operation"],
    ["/msg/inbox", "msg.inbox"],
  ].filter(
    ([path]) =>
      user?.permission.menus.includes("*") ||
      user?.permission.menus.includes(path),
  );
  const inboxAllowed = useAuth().canMenu("/msg/inbox");
  function openInbox(initialId?: number) {
    inboxTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setInbox({ initialId });
  }
  function closeInbox() {
    setInbox(undefined);
    requestAnimationFrame(() => inboxTrigger.current?.focus({ preventScroll: true }));
  }
  return (
    <div
      className="mx-auto grid max-w-390 items-start gap-5.5 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)]"
      data-testid="profile-center"
    >
      <aside className="overflow-hidden rounded-2xl border border-t-4 border-gray-200 border-t-[var(--color-brand-solid)] bg-white text-gray-800 dark:border-gray-800 dark:border-t-[var(--color-brand-solid)] dark:bg-gray-900 dark:text-white/90" data-testid="profile-identity">
        <div className="px-6 pt-7 text-center">
          <div className="mx-auto flex size-19 items-center justify-center rounded-full bg-[var(--color-brand-tint-bg)] text-3xl text-[var(--color-brand-text)]">
            {user?.username.slice(0, 1).toLocaleUpperCase()}
          </div>
          <h2 className="mt-4.5 mb-2.5 wrap-anywhere text-xl font-semibold">{user?.username || "—"}</h2>
          {role && <Badge size="sm">{role}</Badge>}
          <div className="mt-3.5 mb-5.5 flex items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <FingerprintIcon className="size-4 shrink-0" aria-hidden="true" />
            <span className="wrap-anywhere">{user?.code || "—"}</span>
          </div>
          {inboxAllowed && (
            <Button
              type="button"
              size="compact"
              data-testid="profile-open-inbox"
              aria-label={text("profile-center.openInbox")}
              className="h-9.5! w-full rounded-lg!"
              startIcon={<MailIcon className="size-4" aria-hidden="true" />}
              onClick={() => openInbox()}
            >
              {text("msg.inbox")}
              {!!unread && <span className="rounded-full bg-white px-1.5 text-xs font-semibold text-[var(--color-brand-text-light)]">{unread > 99 ? "99+" : unread}</span>}
            </Button>
          )}
        </div>
        <dl className="mx-6 mt-6 border-t border-gray-200 pt-4 text-xs dark:border-gray-800">
          {[
            ["system.fields.username", user?.username],
            ["profile-center.accountId", user?.id],
            ["profile-center.permissionScope", text(all ? "profile-center.allPermissions" : "profile-center.assignedPermissions")],
          ].map(([key, value]) => (
            <div key={key} className="flex justify-between gap-3 py-2">
              <dt className="shrink-0 text-gray-500 dark:text-gray-400">{text(String(key))}</dt>
              <dd className="wrap-anywhere text-end">{value ?? "—"}</dd>
            </div>
          ))}
        </dl>
        <div
          ref={nav}
          role="tablist"
          aria-orientation="vertical"
          className="grid gap-1.5 px-3.5 pt-5 pb-6"
          onKeyDown={(event) => {
            const direction = (
              {
                ArrowRight: 1,
                ArrowDown: 1,
                ArrowLeft: -1,
                ArrowUp: -1,
              } as Record<string, number>
            )[event.key];
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? 2
                  : direction === undefined
                    ? -1
                    : (tabs.findIndex(({ id }) => id === tab) + direction + tabs.length) %
                      tabs.length;
            if (next < 0) return;
            event.preventDefault();
            setTab(tabs[next].id);
            const buttons =
              nav.current?.querySelectorAll<HTMLButtonElement>("[role=tab]");
            buttons?.[next]?.focus();
          }}
        >
          {tabs.map(({ id: value, Icon }) => (
            <button
              role="tab"
              type="button"
              key={value}
              id={`profile-tab-${value}`}
              aria-controls={`profile-panel-${value}`}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              className="flex items-center gap-3 rounded-lg p-3 text-start text-sm text-gray-600 hover:bg-gray-100 aria-selected:bg-[var(--color-brand-tint-bg)] aria-selected:font-medium aria-selected:text-[var(--color-brand-text)] dark:text-gray-400 dark:hover:bg-gray-800"
              onClick={() => setTab(value)}
            >
              <Icon className="size-4" aria-hidden="true" />
              {text(`profile-center.${value}`)}
            </button>
          ))}
        </div>
      </aside>
      <div className="min-w-0">
        <section
          id={`profile-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`profile-tab-${tab}`}
        >
          {tab === "overview" ? (
            <ProfileOverview onInbox={openInbox} onUnread={setUnread} />
          ) : tab === "account" ? (
            <section className={panelClass} data-testid="profile-account">
              <h2 className="text-lg font-semibold">
                {text("profile-center.account")}
              </h2>
              <dl className="my-7 grid gap-7 sm:grid-cols-2">
                {[
                  ["system.fields.username", user?.username],
                  ["system.fields.role", role && <Badge key="role" size="sm">{role}</Badge>],
                  ["profile-center.accountId", user?.id],
                  ["profile-center.accountCode", user?.code],
                ].map(([key, value]) => (
                  <div key={String(key)}>
                    <dt className={mutedClass}>{text(String(key))}</dt>
                    <dd className="mt-2 wrap-anywhere">{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>
              {features.length > 0 && (
                <>
                  <h3 className="mb-4 border-t border-gray-200 pt-6 text-sm font-medium dark:border-gray-800">
                    {text("profile-center.accessibleFeatures")}
                  </h3>
                  <div className="flex flex-wrap gap-2.5">
                    {features.map(([path, key]) => <Badge key={path} color="light" size="sm">{text(key)}</Badge>)}
                  </div>
                </>
              )}
            </section>
          ) : (
            children
          )}
        </section>
      </div>
      {inbox && inboxAllowed && <MessagePage embedded initialId={inbox.initialId} onClose={closeInbox} />}
    </div>
  );
}
const INITIAL_ACTIVITY_LIMIT = 3;
const MAX_ACTIVITY_ITEMS = 50;
const ACTIVITY_LOAD_STAGES = [
  { p: 1, s: 3 },
  { p: 2, s: 3 },
  { p: 1, s: 10 },
  { p: 2, s: 10 },
  { p: 1, s: 50 },
] as const;

function mergeActivityRows(existing: AuditEvent[], incoming: AuditEvent[]) {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  let added = 0;
  for (const item of incoming) {
    if (merged.length >= MAX_ACTIVITY_ITEMS) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    added += 1;
  }
  return { added, merged };
}

function ProfileOverview({ onInbox, onUnread }: {
  onInbox: (id?: number) => void;
  onUnread: (count?: number) => void;
}) {
  const auth = useAuth();
  const inboxPermissions = messagePermissions(auth);
  const text = useAdminText(),
    zone = useAdminTimezone(),
    user = useAdminIdentity();
  const [kind, setKind] = useState<"login" | "operation">("login"),
    [activity, setActivity] = useState<AuditEvent[]>([]),
    [activityTotal, setActivityTotal] = useState(0),
    [activityStage, setActivityStage] = useState(0),
    [activityLoading, setActivityLoading] = useState(true),
    [activityLoadingMore, setActivityLoadingMore] = useState(false),
    [activityError, setActivityError] = useState(false),
    [activityLoadMoreError, setActivityLoadMoreError] = useState(false),
    [activityExhausted, setActivityExhausted] = useState(false),
    [retryActivity, setRetryActivity] = useState(0);
  const activityGeneration = useRef(0);
  const activityAnchor = useRef({ from: 0, to: 0 });
  const [messages, setMessages] = useState<Msg[]>([]),
    [unread, setUnread] = useState<number>(),
    [messagesLoading, setMessagesLoading] = useState(true),
    [messagesError, setMessagesError] = useState(false),
    [retryMessages, setRetryMessages] = useState(0),
    [busy, setBusy] = useState(false);
  const profileActions = user?.permission.profile_actions;
  const kinds = useMemo(
    () =>
      (["login", "operation"] as const).filter((value) =>
        profileActions?.includes(
          value === "login" ? "self_login_audit" : "self_operation_audit",
        ),
      ),
    [profileActions],
  );
  useEffect(() => {
    if (!kinds.includes(kind) && kinds.length) setKind(kinds[0]);
  }, [kinds, kind]);
  useEffect(() => {
    let active = true;
    const run = ++activityGeneration.current;
    setActivity([]);
    setActivityTotal(0);
    setActivityStage(0);
    setActivityError(false);
    setActivityLoadMoreError(false);
    setActivityLoadingMore(false);
    setActivityExhausted(false);
    if (!user || !kinds.includes(kind)) {
      setActivityLoading(false);
      return;
    }
    setActivityLoading(true);
    const to = Date.now();
    const from = to - 30 * 86_400_000;
    activityAnchor.current = { from, to };
    const initial = ACTIVITY_LOAD_STAGES[0];
    getSelfAuditList(kind, {
      f: auditProfileFields[kind],
      from,
      to,
      p: initial.p,
      s: initial.s,
      sort: "newest",
      time_zone: zone,
    })
      .then((data) => {
        if (!active || run !== activityGeneration.current) return;
        const rows = data.items.slice(0, INITIAL_ACTIVITY_LIMIT);
        const total = Math.max(data.t ?? data.items.length, rows.length);
        setActivity(rows);
        setActivityTotal(total);
        setActivityExhausted(rows.length >= Math.min(total, MAX_ACTIVITY_ITEMS));
      })
      .catch(() => {
        if (active && run === activityGeneration.current) setActivityError(true);
      })
      .finally(() => {
        if (active && run === activityGeneration.current) setActivityLoading(false);
      });
    return () => {
      active = false;
      activityGeneration.current++;
    };
  }, [user?.id, kinds, kind, zone, retryActivity]);

  const activityDisplayCap = Math.min(activityTotal, MAX_ACTIVITY_ITEMS);
  const hasMoreActivity =
    !activityLoading &&
    !activityError &&
    !activityExhausted &&
    activity.length > 0 &&
    activity.length < activityDisplayCap &&
    activityStage < ACTIVITY_LOAD_STAGES.length - 1;
  const canCollapseActivity = activity.length > INITIAL_ACTIVITY_LIMIT;
  const activitySkeletonCount = activityLoading
    ? INITIAL_ACTIVITY_LIMIT
    : Math.max(1, Math.min(2, activityDisplayCap - activity.length));

  async function loadMoreActivity() {
    if (activityLoading || activityLoadingMore || !hasMoreActivity) return;
    const nextStage = activityStage + 1;
    const spec = ACTIVITY_LOAD_STAGES[nextStage];
    if (!spec) return;
    const run = activityGeneration.current;
    setActivityLoadingMore(true);
    setActivityLoadMoreError(false);
    try {
      const data = await getSelfAuditList(kind, {
        f: auditProfileFields[kind],
        from: activityAnchor.current.from,
        to: activityAnchor.current.to,
        p: spec.p,
        s: spec.s,
        sort: "newest",
        time_zone: zone,
      });
      if (run !== activityGeneration.current) return;
      const { added, merged } = mergeActivityRows(activity, data.items);
      const nextTotal = Math.max(data.t ?? merged.length, merged.length);
      setActivity(merged);
      setActivityTotal(nextTotal);
      setActivityStage(nextStage);
      if (
        added === 0 ||
        merged.length >= Math.min(nextTotal, MAX_ACTIVITY_ITEMS) ||
        nextStage >= ACTIVITY_LOAD_STAGES.length - 1
      ) {
        setActivityExhausted(true);
      }
    } catch {
      if (run === activityGeneration.current) setActivityLoadMoreError(true);
    } finally {
      if (run === activityGeneration.current) setActivityLoadingMore(false);
    }
  }

  function collapseActivity() {
    if (activityLoading || activityLoadingMore || !canCollapseActivity) return;
    const sliced = activity.slice(0, INITIAL_ACTIVITY_LIMIT);
    setActivity(sliced);
    setActivityStage(0);
    setActivityLoadMoreError(false);
    setActivityExhausted(
      sliced.length >= Math.min(activityTotal, MAX_ACTIVITY_ITEMS),
    );
  }
  useEffect(() => {
    let active = true,
      run = 0;
    if (!user || !inboxPermissions.canRead) {
      setMessages([]);
      setUnread(undefined);
      onUnread(undefined);
      setMessagesLoading(false);
      return;
    }
    async function load() {
      if (document.hidden) return;
      const current = ++run;
      setMessagesLoading(true);
      setMessagesError(false);
      try {
        const [list, status] = await Promise.all([
          msgApi.list(false, {
            f: "id,title,type,published_at,read_at",
            p: 1,
            s: 3,
          }),
          msgApi.count(user?.id),
        ]);
        if (active && run === current) {
          setMessages(list.items);
          setUnread(status.count);
          onUnread(status.count);
        }
      } catch {
        if (active && run === current) {
          setMessagesError(true);
          setUnread(undefined);
          onUnread(undefined);
        }
      } finally {
        if (active && run === current) setMessagesLoading(false);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30000);
    window.addEventListener("cinch-msg-changed", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      run++;
      clearInterval(timer);
      window.removeEventListener("cinch-msg-changed", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [user?.id, retryMessages, inboxPermissions.canRead, onUnread]);
  async function readAll() {
    if (busy || !unread || !inboxPermissions.canRead || !inboxPermissions.canControl("read-all")) return;
    setBusy(true);
    try {
      await msgApi.readAll();
      msgChanged();
    } catch {
      setMessagesError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5.5">
      {inboxPermissions.canRead && (
        <section className={panelClass} data-testid="profile-messages" aria-busy={messagesLoading}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="font-semibold">{text("msg.inbox")}</h2>
              {unread !== undefined && <span data-testid="profile-unread"><Badge size="sm">{text("msg.count", { count: unread })}</Badge></span>}
            </div>
            <button type="button" disabled={busy} onClick={() => onInbox()} className="text-sm text-[var(--color-brand-text)] hover:underline">
              {text("profile-center.viewAll")}
            </button>
          </div>
          <div className="min-h-50">
            {messagesError ? (
              <div role="alert" className="grid justify-items-center gap-2 py-12">
                {text("msg.error")}
                <AButton onClick={() => setRetryMessages((value) => value + 1)}>{text("msg.retry")}</AButton>
              </div>
            ) : messagesLoading && !messages.length ? (
              <div className="divide-y divide-gray-200 dark:divide-gray-800" aria-hidden="true">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="flex motion-safe:animate-pulse gap-3.5 py-4">
                    <span className="h-9.5 w-9 rounded-lg bg-gray-100 dark:bg-gray-800" />
                    <span className="grid flex-1 content-center gap-2">
                      <span className="h-3 w-1/3 rounded bg-gray-100 dark:bg-gray-800" />
                      <span className="h-3 w-1/4 rounded bg-gray-100 dark:bg-gray-800" />
                    </span>
                  </div>
                ))}
              </div>
            ) : messages.length ? (
              <div className="divide-y divide-gray-200 dark:divide-gray-800">
                {messages.map((row) => (
                  <button
                    type="button"
                    className="flex w-full min-w-0 items-start gap-3.5 py-4 text-start hover:text-[var(--color-brand-text)] disabled:cursor-default"
                    data-testid="profile-message"
                    data-read={!!row.read_at}
                    key={row.id}
                    aria-label={row.title}
                    disabled={busy || !inboxPermissions.canControl("view-detail")}
                    onClick={() => onInbox(row.id)}
                  >
                    <MessageTypeIcon type={row.type} label={text(`msg.${row.type}`)} />
                    <span className="min-w-0 flex-1">
                      <strong className={`block truncate text-sm ${row.read_at ? "font-normal" : "font-semibold"}`}>{row.title}</strong>
                      <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-gray-500 dark:text-gray-400">
                        <span>{text(`msg.${row.type}`)}</span>
                        <time className="whitespace-nowrap tabular-nums">{adminDate(row.published_at, zone)}</time>
                      </span>
                    </span>
                    {!row.read_at && <span role="img" aria-label={text("msg.unread")} className="mt-2 size-2 shrink-0 rounded-full bg-brand-500" />}
                  </button>
                ))}
              </div>
            ) : (
              <p className={`${mutedClass} py-14 text-center`}>{text("msg.empty")}</p>
            )}
          </div>
          {!!unread && !messagesError && inboxPermissions.canControl("read-all") && (
            <div className="flex justify-end border-t border-gray-200 pt-3 dark:border-gray-800">
              <button type="button" disabled={messagesLoading || busy} onClick={() => void readAll()} className="text-sm text-[var(--color-brand-text)] hover:underline disabled:opacity-50">
                {text("msg.readAll")}
              </button>
            </div>
          )}
        </section>
      )}
      <section className={panelClass} data-testid="profile-activity" aria-busy={activityLoading || activityLoadingMore}>
        <div className="mb-4 flex flex-wrap justify-between gap-3">
          <h2 className="font-semibold">
            {text("profile-center.recentActivity")}
          </h2>
          {kinds.length === 1 ? (
            <span className={mutedClass}>{text(`profile-center.${kinds[0]}`)}</span>
          ) : kinds.length > 1 && (
          <div className="flex gap-2" role="group" aria-label={text("profile-center.activityType")}>
            {kinds.map((value) => (
              <AButton
                key={value}
                active={kind === value}
                onClick={() => setKind(value)}
              >
                {text(`profile-center.${value}`)}
              </AButton>
            ))}
          </div>
          )}
        </div>
        {!kinds.length ? (
          <p className={`${mutedClass} grid min-h-44 place-items-center`}>{text("profile-center.noActivityAccess")}</p>
        ) : activityError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-sm text-error-600 dark:text-error-400">
            <span>{text("audit.loadError")}</span>
            <AButton onClick={() => setRetryActivity((value) => value + 1)}>
              {text("audit.retry")}
            </AButton>
          </div>
        ) : activityLoading || activity.length ? (
          <>
            <ol data-testid={activityLoading ? "profile-activity-skeleton" : undefined}>
              {activity.map((row, index) => {
                const outcome = auditOutcome(row);
                const Icon = outcome === "mfa_challenge" ? ShieldIcon : outcome === "failure" ? CloseLineIcon : kind === "login" ? LogoutIcon : CheckLineIcon;
                const title = row.operation === "logout"
                  ? text("audit.operationTypes.logout")
                  : kind === "login"
                    ? text(outcome === "mfa_challenge" ? "audit.loginAttempt" : outcome === "success" ? "profile-center.loginSuccess" : "profile-center.loginFailure")
                    : row.operation ? text(`audit.operationTypes.${row.operation}`) : row.method;
                const color = outcome === "failure" ? "error" : outcome === "mfa_challenge" ? "warning" : "success";
                const hasContinuation =
                  index === activity.length - 1 && (hasMoreActivity || activityLoadingMore);
                return (
                <li
                  data-testid="profile-event" key={row.id}
                  className={`relative flex gap-3.5 pb-5 text-sm before:absolute before:start-3.5 before:top-8 before:bottom-1 before:w-px dark:before:bg-gray-800 ${
                    hasContinuation
                      ? "before:border-s before:border-dashed before:border-gray-300 before:bg-transparent dark:before:border-gray-700"
                      : "before:bg-gray-200 last:before:hidden"
                  }`}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-500 dark:bg-brand-500/15">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {kind === "operation" && row.module && <span className={mutedClass}>{text(`audit.modules.${row.module}`)}</span>}
                        <strong className="font-medium">{title}</strong>
                        <Badge size="sm" color={color}>{text(`audit.${outcome}`)}</Badge>
                      </div>
                      <time className={`${mutedClass} whitespace-nowrap tabular-nums`}>{adminDate(row.occurred_at, zone)}</time>
                    </div>
                    <dl className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        kind === "operation" && row.resource_id ? ["audit.resourceId", row.resource_id] : ["audit.username", row.username || text("audit.anonymous")],
                        ["audit.client", row.user_agent || "—"],
                        ["audit.ip", row.ip || "—"],
                        ["audit.duration_ms", `${row.duration_ms ?? 0} ms`],
                      ].map(([label, value]) => (
                        <div className="flex min-w-0 gap-1.5" key={label}>
                          <dt className="shrink-0 text-gray-500 dark:text-gray-400">{text(label)}</dt>
                          <dd className="truncate" title={value}>{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {kind === "operation" && row.path && (
                      <p className="mt-2 wrap-anywhere text-xs text-gray-500 dark:text-gray-400">{row.method} {row.path} · {text("audit.httpStatus")} {row.status}</p>
                    )}
                    {outcome === "failure" && (
                      <p className="mt-2 wrap-anywhere text-xs text-error-500">{text("audit.errorInfo")} · {row.error_code || text("audit.requestFailed")}</p>
                    )}
                  </div>
                </li>
                );
              })}
              {(activityLoading || activityLoadingMore) &&
                Array.from({ length: activitySkeletonCount }, (_, idx) => (
                  <li
                    key={`skeleton-${idx}`}
                    data-testid="profile-activity-skeleton-row"
                    aria-hidden="true"
                    className="relative flex gap-3.5 pb-5 before:absolute before:start-3.5 before:top-8 before:bottom-1 before:w-px before:bg-gray-200 last:before:hidden dark:before:bg-gray-800"
                  >
                    <span className="size-7 shrink-0 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="h-4 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                          <span className="h-5 w-14 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                        </div>
                        <span className="h-3.5 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      </div>
                      <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
                        {[1, 2, 3, 4].map((cell) => (
                          <span
                            key={cell}
                            className="h-3.5 w-4/5 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                          />
                        ))}
                      </div>
                      {kind === "operation" && (
                        <span className="block h-6 w-full rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                      )}
                    </div>
                  </li>
                ))}
            </ol>
            {activityLoadMoreError && (
              <div
                className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400"
                data-testid="profile-activity-load-more-error"
                role="alert"
              >
                <span>{text("profile-center.loadMoreFailed")}</span>
                <button
                  type="button"
                  className="shrink-0 font-medium underline underline-offset-2"
                  onClick={() => void loadMoreActivity()}
                >
                  {text("audit.retry")}
                </button>
              </div>
            )}
            {hasMoreActivity && !activityLoadingMore && (
              <button
                type="button"
                data-testid="profile-activity-load-more"
                className="mb-2 flex w-full items-center gap-3.5 rounded-lg px-1.5 py-1.5 text-start text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                onClick={() => void loadMoreActivity()}
              >
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-gray-300 bg-white text-gray-500 dark:border-gray-600 dark:bg-gray-900"
                >
                  <ChevronDownIcon className="size-3.5" />
                </span>
                <span>{text("profile-center.loadMore")}</span>
              </button>
            )}
          </>
        ) : (
          <p className={`${mutedClass} py-12 text-center`}>{text("profile-center.noActivity")}</p>
        )}
        {!activityLoading && !activityError && !!activity.length && (
          <footer className="flex items-center justify-between gap-3 border-t border-gray-200 pt-3 text-xs dark:border-gray-800">
            <span className={`${mutedClass} tabular-nums`}>
              {activity.length < activityTotal
                ? text("profile-center.activityShownRange", {
                    shown: activity.length,
                    total: activityTotal,
                  })
                : text("profile-center.activityTotalRange", {
                    total: activityTotal,
                  })}
            </span>
            {canCollapseActivity && (
              <button
                type="button"
                data-testid="profile-activity-collapse"
                disabled={activityLoadingMore}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                onClick={collapseActivity}
              >
                <span>{text("profile-center.collapse")}</span>
                <ChevronUpIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </footer>
        )}
      </section>
    </div>
  );
}
