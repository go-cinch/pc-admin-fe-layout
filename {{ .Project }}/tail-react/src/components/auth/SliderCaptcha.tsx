import { isBadGatewayError } from "@/utils/admin/request-error";
import { createSliderChallenge, verifySlider } from "@/api/auth";
import { CheckLineIcon, ChevronsRightIcon } from "@/icons";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  purpose: "login" | "register" | "email_login";
  username: string;
  onVerified: (proof: string) => void;
}

export default function SliderCaptcha({
  purpose,
  username,
  onVerified,
}: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "passed">("idle");
  const challenge = useRef<
    ReturnType<typeof createSliderChallenge> | undefined
  >(undefined);
  const attempt = useRef({ revision: 0 });
  const startedAt = useRef(0);
  const tracks = useRef<Array<{ t: number; x: number }>>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const width = useRef(0);
  const pointer = useRef<{ id: number; startX: number; direction: number }>(
    null,
  );

  useEffect(() => {
    const currentAttempt = attempt.current;
    setValue(0);
    setStatus("idle");
    setFeedback("");
    challenge.current = undefined;
    startedAt.current = 0;
    return () => {
      currentAttempt.revision++;
      pointer.current = null;
    };
  }, [purpose, username]);

  const start = () => {
    attempt.current.revision++;
    setFeedback("");
    setStatus("idle");
    startedAt.current = performance.now();
    width.current = Math.max(
      0,
      (rootRef.current?.clientWidth || 0) -
        (handleRef.current?.offsetWidth || 0),
    );
    tracks.current = [{ t: 0, x: 0 }];
    challenge.current = createSliderChallenge(purpose, username.trim());
    void challenge.current.catch(() => undefined);
  };

  const move = (nextValue: number) => {
    setValue(nextValue);
    if (startedAt.current && tracks.current.length < 128) {
      tracks.current.push({
        t: Math.round(performance.now() - startedAt.current),
        x: Math.round((nextValue / 100) * width.current),
      });
    }
  };

  const pointerValue = (clientX: number) => {
    const drag = pointer.current;
    if (!drag || width.current <= 0) return 0;
    const distance = (clientX - drag.startX) * drag.direction;
    const completion = Math.min(
      100,
      Math.max(0, (distance / width.current) * 100),
    );
    return distance >= width.current - 6 ? 100 : completion;
  };

  const finish = async (finalValue = value) => {
    const issued = challenge.current;
    challenge.current = undefined;
    if (finalValue < 100 || !issued || width.current <= 0) {
      setFeedback("auth.sliderIncomplete");
      setValue(0);
      return;
    }
    const currentAttempt = attempt.current.revision;
    const distance = width.current;
    setValue(100);
    setStatus("pending");
    const duration = Math.max(
      1,
      Math.round(performance.now() - startedAt.current),
    );
    const normalized = tracks.current.slice(0, 127).map(({ t: time, x }) => ({
      t: time,
      x: Math.min(distance, Math.max(0, x)),
    }));
    normalized.push({ t: duration, x: distance });
    try {
      const currentChallenge = await issued;
      if (currentAttempt !== attempt.current.revision) return;
      const result = await verifySlider({
        captcha_id: currentChallenge.captcha_id,
        distance,
        duration_ms: duration,
        purpose,
        tracks: normalized,
        username: username.trim(),
        width: distance,
      });
      if (currentAttempt !== attempt.current.revision) return;
      setStatus("passed");
      onVerified(result.proof);
    } catch (error) {
      if (currentAttempt !== attempt.current.revision) return;
      setFeedback(
        isBadGatewayError(error) ? "errors.serverLost" : "auth.sliderFailed",
      );
      setStatus("idle");
      setValue(0);
    }
  };

  return (
    <div className="relative">
      <div
        data-testid="slider-track"
        className={`auth-slider relative h-10 overflow-hidden rounded-md border transition-colors ${status === "passed" ? "border-success-500 bg-success-50 dark:bg-success-500/10" : "border-gray-300 bg-gray-100 dark:border-gray-700 dark:bg-gray-800"}`}
        ref={rootRef}
        aria-busy={status === "pending"}
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 start-0 bg-success-500/15"
          style={{
            width: value
              ? `calc((100% - 2.75rem) * ${value / 100} + 1.375rem)`
              : 0,
          }}
        />
        <p
          className={`pointer-events-none absolute inset-0 flex items-center justify-center px-12 text-center text-xs ${status === "passed" ? "text-success-700 dark:text-success-300" : "text-gray-500 dark:text-gray-400"}`}
        >
          {status === "passed"
            ? t("auth.sliderPassed")
            : status === "pending"
              ? t("common.verifying")
              : t("auth.sliderHint")}
        </p>
        <span
          className={`absolute inset-y-0 flex w-11 items-center justify-center text-white shadow-theme-sm transition-colors ${value > 0 && status !== "passed" ? "rounded-md" : ""} ${status === "passed" ? "bg-success-500" : "bg-brand-500"}`}
          ref={handleRef}
          data-testid="slider-handle"
          style={{
            insetInlineStart: `calc((100% - 2.75rem) * ${value / 100})`,
          }}
        >
          {status === "passed" ? (
            <CheckLineIcon aria-hidden="true" className="size-4" />
          ) : (
            <ChevronsRightIcon
              aria-hidden="true"
              className="size-4 rtl:rotate-180"
            />
          )}
          <input
            aria-label={t("auth.slider")}
            className="absolute inset-0 size-full touch-none cursor-grab opacity-0 active:cursor-grabbing disabled:cursor-not-allowed"
            disabled={status !== "idle" || !username.trim()}
            max="100"
            min="0"
            name="captcha-action"
            onChange={(event) => {
              if (!challenge.current) start();
              move(Number(event.target.value));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                void finish();
              }
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || pointer.current) return;
              event.preventDefault();
              event.currentTarget.focus({ preventScroll: true });
              event.currentTarget.setPointerCapture(event.pointerId);
              start();
              setValue(0);
              pointer.current = {
                id: event.pointerId,
                startX: event.clientX,
                direction:
                  getComputedStyle(event.currentTarget).direction === "rtl"
                    ? -1
                    : 1,
              };
            }}
            onPointerMove={(event) => {
              if (pointer.current?.id === event.pointerId)
                move(pointerValue(event.clientX));
            }}
            onPointerUp={(event) => {
              if (pointer.current?.id !== event.pointerId) return;
              const finalValue = pointerValue(event.clientX);
              pointer.current = null;
              move(finalValue);
              void finish(finalValue);
            }}
            onPointerCancel={(event) => {
              if (pointer.current?.id !== event.pointerId) return;
              pointer.current = null;
              challenge.current = undefined;
              setValue(0);
            }}
            type="range"
            value={value}
          />
        </span>
      </div>
      {feedback && (
        <p
          className="absolute mt-1 text-sm leading-5 text-error-500"
          role="alert"
        >
          {t(feedback)}
        </p>
      )}
    </div>
  );
}
