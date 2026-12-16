"use client";
import { useAdminNow } from "@/utils/admin/clock";
import { useEffect, useState } from "react";
import { msgApi, type Msg } from "@/api/msg";
import { MailOpenIcon, PanelRightOpenIcon } from "@/icons";
import {
  AButton,
  ACheck,
  useAdminText,
  useAdminTimezone,
  mutedClass,
} from "@/pages/System/admin-ui";
import { adminDate } from "@/utils/admin/model";
export default function SentWorkspace({
  rows,
  loading,
  checked,
  onCheck,
  onView,
  canView,
  onDelete,
  visible,
  density,
  selectionVisible,
}: {
  rows: Msg[];
  loading: boolean;
  checked: number[];
  onCheck: (ids: number[]) => void;
  onView: (row: Msg) => void;
  canView: boolean;
  onDelete?: (row: Msg) => void;
  visible: string[];
  density: string;
  selectionVisible: boolean;
}) {
  const pollTime = useAdminNow();
  const [expiryTime, setExpiryTime] = useState(0);
  const now = Math.max(pollTime, expiryTime);
  const text = useAdminText(),
    zone = useAdminTimezone(),
    [id, setId] = useState<number>(),
    [detail, setDetail] = useState<Msg>(),
    [detailLoading, setDetailLoading] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const times = [
      ...rows.map((row) => row.expired_at),
      detail?.expired_at,
    ].filter((at): at is number => typeof at === "number" && at > now);
    if (!times.length) return;
    const deadline = Math.min(...times);
    const timer = setTimeout(
      () => setExpiryTime(Date.now()),
      Math.min(2_147_483_647, Math.max(0, deadline - Date.now()) + 1),
    );
    return () => clearTimeout(timer);
  }, [rows, detail, now]);
  useEffect(() => {
    if (!rows.some((row) => row.id === id)) setId(rows[0]?.id);
  }, [rows, id]);
  useEffect(() => {
    let active = true;
    setDetail(undefined);
    setError(false);
    setDetailLoading(false);
    if (!id || !canView) return;
    setDetailLoading(true);
    msgApi
      .get(id, true)
      .then((row) => {
        if (active) setDetail(row);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, retry, canView]);
  if (loading && !rows.length)
    return (
      <div
        className="grid gap-4 xl:grid-cols-[minmax(260px,1fr)_minmax(0,1.5fr)]"
        aria-busy="true"
      >
        <div className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          <div className="flex items-center gap-3 p-3">
            <div className="size-5 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-4 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          </div>
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="space-y-2.5 p-4">
              <div className="flex gap-2">
                <div className="h-5 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-5 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-3.5 w-full rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-3 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded border border-gray-200 p-5 dark:border-gray-800">
          <div className="h-4 w-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          <div className="flex gap-2">
            <div className="h-5 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-5 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          </div>
          <div className="h-6 w-2/3 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          <div className="space-y-2 pt-2">
            <div className="h-4 w-full rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-4 w-5/6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          </div>
        </div>
      </div>
    );
  if (!rows.length)
    return <p className="py-16 text-center">{text("msg.empty")}</p>;
  return (
    <div
      className="grid gap-4 xl:grid-cols-[minmax(260px,1fr)_minmax(0,1.5fr)]"
      data-testid="message-sent-workspace"
    >
      <section
        className="max-h-[660px] overflow-auto rounded border"
        data-testid="message-sent-list"
        aria-label={text("msg.publishedRecords")}
      >
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-white p-3 dark:bg-gray-900">
          {selectionVisible && (
            <ACheck
              showLabel
              label={text("msg.selectAll")}
              checked={rows.every((row) => checked.includes(row.id))}
              disabled={loading}
              onChange={(value) =>
                onCheck(value ? rows.map((row) => row.id) : [])
              }
            />
          )}
          <strong className="text-sm">{text("msg.publishedRecords")}</strong>
        </div>
        {rows.map((row) => (
          <article
            key={row.id}
            className={`flex items-start gap-3 border-b p-4 transition-colors ${row.id === id ? "bg-brand-50/70 dark:bg-brand-500/15" : ""}`}
            data-testid={`message-sent-item-${row.id}`}
          >
            {selectionVisible && (
              <ACheck
                label={`${text("msg.select")} ${row.title}`}
                checked={checked.includes(row.id)}
                disabled={loading}
                onChange={(value) =>
                  onCheck(
                    value
                      ? [...new Set([...checked, row.id])]
                      : checked.filter((id) => id !== row.id),
                  )
                }
              />
            )}
            <button
              type="button"
              className="min-w-0 flex-1 text-start aria-pressed:text-brand-500"
              aria-pressed={row.id === id}
              disabled={!canView}
              onClick={() => setId(row.id)}
            >
              <div className="flex flex-wrap gap-2 text-xs text-gray-600 dark:text-gray-300">
                {visible.includes("type") && (
                  <span className="rounded border border-gray-200 px-2 py-1 dark:border-gray-700">
                    {text(`msg.${row.type}`)}
                  </span>
                )}
                {visible.includes("scope") && (
                  <span className="rounded border border-gray-200 px-2 py-1 dark:border-gray-700">
                    {text(`msg.${row.scope}`)}
                  </span>
                )}
                {row.expired_at && row.expired_at <= now && (
                  <span>{text("msg.expired")}</span>
                )}
              </div>
              <strong className="mt-3 block text-sm break-words">
                {row.title}
              </strong>
              {density !== "compact" && (
                <p className={`${mutedClass} mt-2 line-clamp-2 break-words`}>
                  {row.summary}
                </p>
              )}
              {visible.includes("published_at") && (
                <time className="mt-3 block whitespace-nowrap text-xs tabular-nums text-gray-500 dark:text-gray-400">
                  {adminDate(row.published_at, zone)}
                </time>
              )}
            </button>
          </article>
        ))}
      </section>
      <section
        className="max-h-[660px] overflow-auto rounded border p-5"
        data-testid="message-sent-preview"
        aria-label={text("msg.preview")}
        aria-busy={detailLoading}
      >
        <header className="mb-4 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <MailOpenIcon aria-hidden="true" className="size-4" />
          <h2 className="font-medium">{text("msg.preview")}</h2>
          {detail && <span>#{detail.id}</span>}
          {detail && canView && !detailLoading && !error && (
            <button
              aria-label={text("msg.detail")}
              className="ms-auto grid size-6 place-items-center rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              onClick={() => onView(detail)}
              title={text("msg.detail")}
              type="button"
            >
              <PanelRightOpenIcon aria-hidden="true" className="size-4" />
            </button>
          )}
        </header>
        {detailLoading ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <div className="h-5 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-5 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
            <div className="h-6 w-2/3 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="h-4 w-48 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            <div className="space-y-2 pt-2">
              <div className="h-4 w-full rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-4 w-5/6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
          </div>
        ) : error ? (
          <div role="alert">
            {text("msg.detailError")}
            <AButton onClick={() => setRetry((value) => value + 1)}>
              {text("msg.retry")}
            </AButton>
          </div>
        ) : detail ? (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              {detail.expired_at && detail.expired_at <= now && (
                <span>{text("msg.expired")}</span>
              )}
              <span className="rounded border px-2 py-1">
                {text(`msg.${detail.type}`)}
              </span>
              <span className="rounded border px-2 py-1">
                {text(`msg.${detail.scope}`)}
              </span>
            </div>
            <h3 className="my-4 text-xl font-semibold break-words">
              {detail.title}
            </h3>
            <p className={mutedClass}>
              {text("msg.published")}: {adminDate(detail.published_at, zone)} ·{" "}
              {text("msg.sender")}: {detail.sender_id ?? "—"}
            </p>
            <div className="my-6 text-sm leading-7 break-words whitespace-pre-wrap">
              {detail.content}
            </div>
            <section className="rounded-lg border p-4">
              <h4 className="mb-3 font-semibold">
                {text("msg.scope")}: {text(`msg.${detail.scope}`)}
              </h4>
              {detail.scope === "all" ? (
                <p className={mutedClass}>{text("msg.broadcastHint")}</p>
              ) : (
                <>
                  <p className={mutedClass}>
                    {text("msg.recipientCount", {
                      count:
                        detail.recipient_ids?.length ??
                        detail.recipients?.length ??
                        0,
                    })}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {detail.recipients?.length ? (
                      detail.recipients.map((recipient) => (
                        <span
                          className="rounded border px-2 py-1 text-xs"
                          key={recipient.id}
                        >
                          {recipient.username} · {recipient.code}
                        </span>
                      ))
                    ) : (
                      <p className={mutedClass}>
                        {text("msg.recipientsUnavailable")}
                      </p>
                    )}
                  </div>
                </>
              )}
            </section>
            <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <span className={mutedClass}>
                {text("msg.expiry")}:{" "}
                {detail.expired_at
                  ? adminDate(detail.expired_at, zone)
                  : text("msg.noExpiry")}
              </span>
              {onDelete && (
                <AButton onClick={() => onDelete(detail)}>
                  {text("msg.deleteGlobal")}
                </AButton>
              )}
            </footer>
          </>
        ) : (
          <p>{text("msg.selectPreview")}</p>
        )}
      </section>
    </div>
  );
}
