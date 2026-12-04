import type { CaptchaPoint, PointCaptchaChallenge } from "@/api/auth";
import { CircleCheckBigIcon, LockKeyholeIcon, RotateCwIcon } from "@/icons";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  captcha: PointCaptchaChallenge;
  onRefresh: () => Promise<void>;
  onVerify: (points: CaptchaPoint[]) => Promise<{ verified: boolean }>;
  onChange: (points: CaptchaPoint[]) => void;
  autoOpen?: boolean;
}

export default function PointCaptcha({
  captcha,
  onRefresh,
  onVerify,
  onChange,
  autoOpen = false,
}: Props) {
  const { t } = useTranslation();
  const panelID = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [points, setPoints] = useState<CaptchaPoint[]>([]);
  const [open, setOpen] = useState(autoOpen);
  const [status, setStatus] = useState<
    "idle" | "refreshing" | "verifying" | "passed"
  >("idle");
  const [failed, setFailed] = useState(false);
  const updating = useRef(false);
  const revision = useRef(0);
  const failureTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = status === "refreshing" || status === "verifying";
  const passed = status === "passed";

  useEffect(() => {
    setPoints([]);
    onChange([]);
    setStatus((previous) => (previous === "passed" ? "idle" : previous));
    if (autoOpen) setOpen(true);
  }, [captcha.captcha_id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      revision.current++;
      clearTimeout(failureTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!updating.current && !root.current?.contains(event.target as Node))
        setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function clearFailure() {
    clearTimeout(failureTimer.current);
    setFailed(false);
  }

  function showFailure() {
    setFailed(true);
    clearTimeout(failureTimer.current);
    failureTimer.current = setTimeout(() => setFailed(false), 3000);
  }

  async function refresh() {
    if (updating.current) return;
    const current = revision.current;
    updating.current = true;
    clearFailure();
    setPoints([]);
    onChange([]);
    setStatus("refreshing");
    try {
      await onRefresh();
    } catch {
      if (current === revision.current) showFailure();
    } finally {
      if (current === revision.current) {
        updating.current = false;
        setStatus("idle");
      }
    }
  }

  const choose = async (event: React.MouseEvent<HTMLImageElement>) => {
    if (updating.current || passed) return;
    const bounds = imageRef.current!.getBoundingClientRect();
    const point = {
      x: Math.round(
        ((event.clientX - bounds.left) / bounds.width) * captcha.width,
      ),
      y: Math.round(
        ((event.clientY - bounds.top) / bounds.height) * captcha.height,
      ),
    };
    const next = [...points, point].slice(0, captcha.target_count);
    setPoints(next);
    if (next.length !== captcha.target_count) return;
    const current = revision.current;
    updating.current = true;
    setStatus("verifying");
    let verified = false;
    try {
      const result = await onVerify(next);
      verified = result.verified;
    } catch {
      // Issuing a fresh challenge lets the user retry a rejected selection.
      if (current === revision.current) await onRefresh().catch(() => {});
    }
    if (current !== revision.current) return;
    updating.current = false;
    if (verified) {
      clearFailure();
      setStatus("passed");
      setOpen(false);
      onChange(next);
    } else {
      setStatus("idle");
      setPoints([]);
      onChange([]);
      showFailure();
    }
  };

  return (
    <div
      className="relative"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        aria-controls={open ? panelID : undefined}
        aria-expanded={open}
        aria-disabled={passed || pending}
        className={`group flex h-10 w-full items-center gap-3 rounded-md border px-3 text-sm ${passed ? "border-success-500 bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300" : "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-500/10 dark:text-brand-300"} ${failed ? "outline-2 -outline-offset-2 outline-error-500" : ""}`}
        onClick={() => {
          if (!passed && !pending) setOpen((value) => !value);
        }}
        ref={trigger}
        type="button"
      >
        {passed ? (
          <CircleCheckBigIcon aria-hidden="true" className="size-5 shrink-0" />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full border border-brand-500/70 ring-3 ring-brand-500/10"
          >
            <span
              className={`size-2.5 rounded-full bg-brand-500/80 ${open ? "animate-pulse motion-reduce:animate-none" : ""}`}
            />
          </span>
        )}
        <span className="flex-1 text-start font-medium">
          {t(
            passed
              ? "auth.pointPassed"
              : status === "verifying"
                ? "common.verifying"
                : open
                  ? "auth.pointInProgress"
                  : "auth.pointStart",
          )}
        </span>
        {passed ? (
          <CircleCheckBigIcon
            aria-hidden="true"
            className="size-5 shrink-0 opacity-80"
          />
        ) : (
          <LockKeyholeIcon
            aria-hidden="true"
            className="size-5 shrink-0 opacity-80 transition group-hover:scale-110 motion-reduce:transition-none"
          />
        )}
      </button>
      <span className="sr-only" role="status">
        {failed ? t("auth.pointFailed") : ""}
      </span>
      {open && (
        <div
          aria-label={t("auth.pointCaptcha")}
          aria-busy={pending}
          className={`absolute start-1/2 top-full z-50 mt-2 max-w-full -translate-x-1/2 rounded-lg border border-gray-200 bg-white px-3 py-4 shadow-theme-lg lg:top-auto lg:bottom-full lg:mt-0 lg:mb-2 dark:border-gray-800 dark:bg-gray-900 ${failed ? "ring-2 ring-error-500" : ""}`}
          data-testid="point-captcha"
          id={panelID}
          role="region"
          style={{ width: captcha.width + 26 }}
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-800 dark:text-gray-200">
              {t("auth.pointAdditional")}
            </h2>
            <button
              type="button"
              aria-label={t("common.refresh")}
              title={t("common.refresh")}
              className="grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-brand-500 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
              disabled={pending}
              onClick={() => void refresh()}
            >
              <RotateCwIcon aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className="relative overflow-hidden rounded-sm">
            <img
              ref={imageRef}
              alt={t("auth.pointCaptcha")}
              className="h-auto w-full cursor-crosshair"
              onClick={(event) => void choose(event)}
              src={captcha.captcha_image}
            />
            {points.map((point, index) => (
              <button
                type="button"
                aria-label={t("auth.pointRemove", { count: index + 1 })}
                data-testid="captcha-mark"
                disabled={pending || passed}
                key={`${point.x}-${point.y}-${index}`}
                className="absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-brand-500 text-xs font-bold text-white shadow-theme-md"
                style={{
                  left: `${(point.x / captcha.width) * 100}%`,
                  top: `${(point.y / captcha.height) * 100}%`,
                }}
                onClick={() =>
                  setPoints((current) =>
                    current.filter((_, selected) => selected !== index),
                  )
                }
              >
                {index + 1}
              </button>
            ))}
          </div>
          <p className="mt-2 flex min-h-10 items-center justify-center rounded-sm border border-gray-200 px-2 text-center text-sm text-gray-700 dark:border-gray-700 dark:text-gray-300">
            {captcha.hint_text
              ? t("security.pointOrder", { targets: captcha.hint_text })
              : t("auth.pointHint")}
          </p>
        </div>
      )}
    </div>
  );
}
