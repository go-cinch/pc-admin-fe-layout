"use client";
import { useStatisticsWarning } from "@/utils/admin/statistics-warning";
import { useEffect, useState } from "react";
import { msgApi, type MsgSentSummary } from "@/api/msg";
import {
  AButton,
  useAdminText,
  useAdminTimezone,
  panelClass,
  mutedClass,
} from "@/pages/System/admin-ui";
import { adminDate } from "@/utils/admin/model";
export default function SentSummary({
  allowed,
  revision,
}: {
  allowed: boolean;
  revision: number;
}) {
  const text = useAdminText(),
    zone = useAdminTimezone(),
    [data, setData] = useState<MsgSentSummary>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const showWarning = useStatisticsWarning(error);
  useEffect(() => {
    let active = true,
      run = 0;
    if (!allowed) return;
    async function load() {
      if (document.hidden) return;
      const current = ++run;
      setLoading(true);
      setError(false);
      try {
        const value = await msgApi.sentSummary();
        if (active && current === run) setData(value);
      } catch {
        if (active && current === run) {
          setData(undefined);
          setError(true);
        }
      } finally {
        if (active && current === run) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(load, 30000);
    window.addEventListener("cinch-msg-changed", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      run++;
      clearInterval(timer);
      window.removeEventListener("cinch-msg-changed", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [allowed, revision, retry]);
  if (!allowed) return null;
  return (
    <div
      className="grid gap-4 lg:grid-cols-3"
      data-testid="message-sent-summary"
      aria-busy={loading}
    >
      {showWarning && (
        <div role="alert" className={panelClass}>
          {text("msg.summaryError")}
          <AButton onClick={() => setRetry((value) => value + 1)}>
            {text("msg.retry")}
          </AButton>
        </div>
      )}
      <section className={panelClass}>
        <h2 className={mutedClass}>{text("msg.publishedCount")}</h2>
        <strong className="my-2 block text-3xl tabular-nums">
          {loading ? (
            <span className="inline-block h-8 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          ) : error ? (
            "—"
          ) : (
            (data?.total ?? 0)
          )}
        </strong>
        <p className={mutedClass}>
          {text("msg.latestPublished")}:{" "}
          {loading ? (
            <span className="inline-block h-3.5 w-28 align-middle rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
          ) : (
            <span className="whitespace-nowrap tabular-nums">
              {adminDate(data?.counts.latest_published_at, zone)}
            </span>
          )}
        </p>
      </section>
      {[
        ["type", "notice", "system"],
        ["scope", "all", "targeted"],
      ].map(([label, first, second]) => {
        const counts = data?.counts as
          Record<string, number | null> | undefined;
        return (
          <section key={label} className={panelClass}>
            <h2 className={mutedClass}>{text(`msg.${label}`)}</h2>
            <div className="my-2 flex items-baseline gap-3">
              <strong className="text-3xl tabular-nums">
                {loading ? (
                  <span className="inline-block h-8 w-14 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                ) : error ? (
                  "—"
                ) : (
                  (counts?.[first] ?? 0)
                )}
              </strong>
              <span className={mutedClass}>
                {text(`msg.${first}`)} /{" "}
                {loading ? (
                  <span className="inline-block h-4 w-8 align-middle rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                ) : error ? (
                  "—"
                ) : (
                  (counts?.[second] ?? 0)
                )}{" "}
                {text(`msg.${second}`)}
              </span>
            </div>
            <div
              className={`mt-4 flex h-2 overflow-hidden rounded bg-gray-100 dark:bg-gray-800 ${loading ? "motion-safe:animate-pulse" : ""}`}
              role="img"
              aria-label={text(
                label === "type"
                  ? "msg.typeDistribution"
                  : "msg.scopeDistribution",
                {
                  [first]: counts?.[first] ?? 0,
                  [second]: loading || error ? "—" : (counts?.[second] ?? 0),
                },
              )}
            >
              <span
                className="bg-brand-500"
                style={{
                  width: `${data?.total ? (100 * Number(counts?.[first] ?? 0)) / data.total : 0}%`,
                }}
              />
              <span
                className="bg-brand-300 dark:bg-brand-400/60"
                style={{
                  width: `${data?.total ? (100 * Number(counts?.[second] ?? 0)) / data.total : 0}%`,
                }}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
