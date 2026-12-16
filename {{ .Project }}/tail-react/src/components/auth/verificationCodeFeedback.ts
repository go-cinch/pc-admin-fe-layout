import { ApiError } from "@/api/client";

const VERIFICATION_CODE_ERROR_CODES = new Set([
  "AUTH_VERIFICATION_INVALID",
  "AUTH_EMAIL_CODE_INVALID",
  "AUTH_EMAIL_INVALID",
  "AUTH_STEP_UP_REQUIRED",
  "AUTH_RECOVERY_CODE_INVALID",
]);

const VERIFICATION_PASSWORD_ERROR_CODES = new Set([
  "AUTH_INCORRECT_PASSWORD",
  "AUTH_INVALID_CREDENTIAL",
]);

export function isVerificationCodeError(cause: unknown): boolean {
  const code =
    cause instanceof ApiError && typeof cause.data?.error_code === "string"
      ? cause.data.error_code
      : undefined;
  return Boolean(code && VERIFICATION_CODE_ERROR_CODES.has(code));
}

export function isVerificationPasswordError(cause: unknown): boolean {
  const code =
    cause instanceof ApiError && typeof cause.data?.error_code === "string"
      ? cause.data.error_code
      : undefined;
  return Boolean(code && VERIFICATION_PASSWORD_ERROR_CODES.has(code));
}

export const VERIFICATION_SUCCESS_CUE_MS = 720;

export function waitVerificationSuccessCue(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reducedMotion) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, VERIFICATION_SUCCESS_CUE_MS);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function restartShakeAnimation(node: HTMLElement | null) {
  if (!node) return;
  const animations = node.getAnimations?.() ?? [];
  if (animations.length > 0) {
    for (const anim of animations) {
      if ("animationName" in anim) anim.currentTime = 0;
    }
  } else {
    node.classList.remove("is-shaking");
    void node.offsetWidth;
    node.classList.add("is-shaking");
  }
}
