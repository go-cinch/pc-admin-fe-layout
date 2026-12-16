import { useEmailClock } from "@/hooks/useEmailClock";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ApiError,
  apiRequest,
  jsonRequest,
  type LoginResult,
} from "@/api/client";
import { encryptedCredential } from "@/api/auth";
import { browserID, type EmailTicket } from "@/api/onboarding";
import { emailRetryDeadline } from "@/utils/emailTicket";
import { Modal } from "@/components/ui/modal";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { CloseLineIcon, MailIcon, ShieldCheckIcon } from "@/icons";
import AuthMethodCard from "./AuthMethodCard";
import AuthPasswordInput from "./AuthPasswordInput";
import AuthVerificationCodeInput from "./AuthVerificationCodeInput";
import {
  isVerificationPasswordError,
  restartShakeAnimation,
  waitVerificationSuccessCue,
} from "./verificationCodeFeedback";

interface Props {
  login?: { ticket: string; username: string; primaryPassword?: string };
  allowEmail?: boolean;
  close: () => void;
  complete: (session: LoginResult) => Promise<void>;
}
export default function RecoveryDialog({
  login,
  allowEmail = true,
  close,
  complete,
}: Props) {
  const { t } = useTranslation();
  const ticket = login?.ticket;
  const [methods, setMethods] = useState<{
    email: boolean;
    recovery_code?: boolean;
    address?: string;
  }>();
  const [method, setMethod] = useState<"email" | "code">();
  const [password, setPassword] = useState(""),
    [value, setValue] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resending, setResending] = useState(false);
  const [mail, setMail] = useState<EmailTicket>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [codeError, setCodeError] = useState(""),
    [codeFailures, setCodeFailures] = useState(0),
    [codeVerified, setCodeVerified] = useState(false),
    [methodsFailed, setMethodsFailed] = useState(false),
    [methodsRetry, setMethodsRetry] = useState(0);
  const recoveryControlRef = useRef<HTMLDivElement>(null);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);
  useEffect(() => {
    if (method === "code" && codeFailures >= 2)
      restartShakeAnimation(recoveryControlRef.current);
  }, [method, codeFailures]);
  const [until, setUntil] = useState(0),
    [expiresAt, setExpiresAt] = useState(0);
  const now = useEmailClock(until, expiresAt);
  const expired = !!expiresAt && expiresAt <= now;
  const showSend = method === "email" && (!mail?.verification_id || resending);
  const needsPassword =
    !!login && !login.primaryPassword && (showSend || method === "code");
  const address = methods?.address;
  const title = t(
    method === "email"
      ? "security.resetByEmail"
      : method === "code"
        ? "security.useRecoveryCode"
        : "security.cannotUseAuthenticator",
  );
  const emailDestination = address
    ? t("security.sendToRecoveryEmail", { email: address })
    : t("security.sendToLinkedEmail");
  useEffect(() => {
    const cancel = new AbortController();
    setMethodsFailed(false);
    const query = new URLSearchParams({
      purpose: ticket ? "login_totp_recovery" : "totp_recovery",
      f: "methods",
    });
    apiRequest<{ methods: NonNullable<typeof methods> }>(
      (ticket ? "/pub/status?" : "/status?") + query,
      {
        auth: !ticket,
        signal: cancel.signal,
        headers: ticket ? { "X-MFA-Ticket": ticket } : {},
      },
    )
      .then((result) => {
        if (!cancel.signal.aborted) setMethods(result.methods);
      })
      .catch((err) => {
        if (!cancel.signal.aborted) {
          setMethodsFailed(true);
          setError(err.message);
        }
      });
    return () => cancel.abort();
  }, [ticket, methodsRetry]);
  function apply(mail: EmailTicket) {
    const now = Date.now();
    setExpiresAt(
      mail.verification_id
        ? emailRetryDeadline(mail.server_time, mail.expired_at, now)
        : 0,
    );
    setUntil(emailRetryDeadline(mail.server_time, mail.retry_at, now));
    if (
      mail.verification_id &&
      (!mail.expired_at || mail.expired_at > mail.server_time)
    )
      setMail(mail);
  }
  async function chooseEmail() {
    setMethod("email");
    setResending(false);
    setBusy(true);
    setError("");
    setCodeError("");
    setCodeFailures(0);
    setValue("");
    try {
      const query = new URLSearchParams({
        purpose: ticket ? "login_totp_recovery" : "totp_recovery",
        f: "email_code",
        browser_uuid: browserID(),
      });
      const state = await apiRequest<{
        server_time: number;
        email_code: Omit<EmailTicket, "server_time">;
      }>((ticket ? "/pub/status?" : "/status?") + query, {
        auth: !ticket,
        headers: ticket ? { "X-MFA-Ticket": ticket } : {},
      });
      apply({ ...state.email_code, server_time: state.server_time });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (busy || until > now || (needsPassword && !password.trim())) return;
    setBusy(true);
    setError("");
    try {
      const payload = login
        ? await encryptedCredential("login", {
            method: "password",
            username: login.username,
            password: login.primaryPassword || password,
            browser_uuid: browserID(),
          })
        : { browser_uuid: browserID() };
      apply(
        await jsonRequest<EmailTicket>(
          login ? "/pub/totp/reset/email-code" : "/totp/recovery/email-code",
          "POST",
          payload,
          {
            auth: !login,
            headers: login ? { "X-MFA-Ticket": login.ticket } : {},
          },
        ),
      );
      setValue("");
      setCodeError("");
      setCodeFailures(0);
      setPassword("");
      setShowPassword(false);
      setResending(false);
    } catch (err) {
      if (
        err instanceof ApiError &&
        typeof err.data.server_time === "number" &&
        typeof err.data.retry_at === "number"
      )
        setUntil(
          emailRetryDeadline(
            err.data.server_time,
            err.data.retry_at,
            Date.now(),
          ),
        );
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (busy || !method) return;
    if (method === "code") {
      if (!value.trim()) {
        setError("");
        setCodeError(t("security.codeRequired"));
        setCodeFailures((n) => n + 1);
        return;
      }
    } else {
      if (!mail?.verification_id || (expiresAt > 0 && expiresAt <= Date.now())) {
        setError("");
        setCodeError(t("security.codeExpired"));
        setCodeFailures((n) => n + 1);
        return;
      }
      if (!/^\d{6}$/.test(value)) {
        setError("");
        setCodeError(t("security.codeRequired"));
        setCodeFailures((n) => n + 1);
        return;
      }
    }
    setBusy(true);
    setError("");
    setCodeError("");
    try {
      const headers: Record<string, string> = {};
      if (login) headers["X-MFA-Ticket"] = login.ticket;
      let body: Record<string, unknown> = {};
      let path = "/totp/recovery/confirm";
      if (method === "code") {
        headers["X-Recovery-Code"] = value.trim();
        if (login) {
          path = "/pub/login";
          if (login.primaryPassword || password)
            body = await encryptedCredential("login", {
              username: login.username,
              password: login.primaryPassword || password,
              method: "password",
            });
        }
      } else {
        if (!mail?.verification_id) return;
        body = {
          verification_id: mail.verification_id,
          verification_code: value,
          browser_uuid: browserID(),
        };
        if (login) {
          path = "/pub/totp/reset/confirm";
          body = await encryptedCredential("login", {
            ...body,
            username: login.username,
            method: "email_code",
          });
        }
      }
      const result = await jsonRequest<LoginResult>(path, "POST", body, {
        auth: !login,
        headers,
        retry: false,
      });
      if (method === "email") {
        setCodeVerified(true);
        const controller = new AbortController();
        cueAbort.current = controller;
        await waitVerificationSuccessCue(controller.signal);
        if (controller.signal.aborted) return;
      }
      await complete(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("errors.network");
      if (needsPassword && isVerificationPasswordError(err)) {
        setError(msg);
      } else {
        setCodeError(msg);
        setCodeFailures((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      isOpen
      onClose={() => {
        if (!busy) close();
      }}
      ariaLabel={title}
      className="mx-4 mt-24 mb-6 max-w-[30.75rem] self-start rounded-lg!"
      showCloseButton={false}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (showSend) void send();
          else void confirm();
        }}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
          <h2 className="flex min-w-0 flex-1 items-center gap-3 text-lg font-semibold text-gray-800 dark:text-white">
            <span className="grid size-8.5 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
              <ShieldCheckIcon aria-hidden="true" className="size-5" />
            </span>
            {title}
          </h2>
          <button
            type="button"
            aria-label={t("common.close")}
            disabled={busy}
            className="grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
            onClick={close}
          >
            <CloseLineIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="grid gap-4 px-6 pb-5.5">
          {!method ? (
            <div className="grid gap-2.5">
              <p className="text-[13px] text-gray-500 dark:text-gray-400">
                {t("security.chooseRecoveryMethod")}
              </p>
              {methods?.recovery_code !== false && (
                <AuthMethodCard
                  title={t("security.useRecoveryCode")}
                  description={t("security.savedRecoveryHint")}
                  icon={<ShieldCheckIcon aria-hidden="true" className="size-5" />}
                  onClick={() => {
                    setMethod("code");
                    setValue("");
                    setError("");
                    setCodeError("");
                    setCodeFailures(0);
                  }}
                />
              )}
              {!methods && !methodsFailed ? (
                <div
                  aria-busy="true"
                  className="h-16 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                />
              ) : (
                methods?.email &&
                allowEmail && (
                  <AuthMethodCard
                    title={t("security.resetByEmail")}
                    description={emailDestination}
                    icon={<MailIcon aria-hidden="true" className="size-5" />}
                    onClick={() => void chooseEmail()}
                  />
                )
              )}
            </div>
          ) : (
            <>
              {needsPassword && (
                <div>
                  <Label htmlFor="recovery-password">
                    {t("security.currentPassword")}
                  </Label>
                  <AuthPasswordInput
                    id="recovery-password"
                    autoComplete="current-password"
                    disabled={busy}
                    value={password}
                    visible={showPassword}
                    toggleVisibility={() =>
                      setShowPassword((visible) => !visible)
                    }
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setError("");
                    }}
                  />
                </div>
              )}
              {showSend ? (
                <AuthMethodCard
                  title={t("security.linkedEmail")}
                  description={address || emailDestination}
                  icon={<MailIcon aria-hidden="true" className="size-5" />}
                />
              ) : (
                <div>
                  {method === "email" ? (
                    <div className="code-label-row mb-2 flex items-baseline justify-between gap-4">
                      <Label htmlFor="recovery-code" className="mb-0 shrink-0">
                        {t("security.code")}
                      </Label>
                      {address && (
                        <span className="min-w-0 text-[13px] font-medium wrap-anywhere text-gray-500 dark:text-gray-400">
                          {address}
                        </span>
                      )}
                    </div>
                  ) : (
                    <Label htmlFor="recovery-code">
                      {t("security.recoveryCode")}
                    </Label>
                  )}
                  {method === "code" ? (
                    <>
                      <div
                        ref={recoveryControlRef}
                        className={`recovery-code-control ${codeFailures > 0 ? "is-shaking" : ""}`}
                      >
                        <Input
                          id="recovery-code"
                          name="recovery_code"
                          autoComplete="off"
                          autoFocus
                          className="font-mono h-12! rounded-sm!"
                          maxLength={128}
                          disabled={busy}
                          error={!!codeError}
                          aria-invalid={!!codeError || undefined}
                          aria-describedby={
                            codeError ? "recovery-code-error" : undefined
                          }
                          value={value}
                          onChange={(event) => {
                            setValue(event.target.value);
                            setError("");
                            setCodeError("");
                            setCodeFailures(0);
                          }}
                        />
                      </div>
                      {codeError && (
                        <span
                          id="recovery-code-error"
                          role="alert"
                          className="sr-only"
                        >
                          {codeError}
                        </span>
                      )}
                    </>
                  ) : (
                    <AuthVerificationCodeInput
                      id="recovery-code"
                      autoFocus
                      disabled={busy || codeVerified || expired}
                      value={value}
                      error={!!codeError || expired}
                      success={codeVerified}
                      animationAttempt={codeFailures}
                      hiddenHint
                      hint={expired ? t("security.codeExpired") : codeError}
                      onChange={(next) => {
                        setValue(next);
                        setError("");
                        setCodeError("");
                        setCodeFailures(0);
                        setCodeVerified(false);
                      }}
                    />
                  )}
                </div>
              )}
              {method === "email" && !showSend && (
                <>
                  <div className="flex justify-end text-[13px]">
                    <button
                      type="button"
                      className="shrink-0 text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
                      disabled={busy || until > now}
                      onClick={() => {
                        if (login && !login.primaryPassword) {
                          setResending(true);
                          setValue("");
                          setError("");
                          setCodeError("");
                          setCodeFailures(0);
                          setCodeVerified(false);
                          return;
                        }
                        void send();
                      }}
                    >
                      {until > now
                        ? t("security.resendInSeconds", {
                            count: Math.ceil((until - now) / 1000),
                          })
                        : t("security.resend")}
                    </button>
                  </div>
                  <p className="text-[13px] text-gray-500 dark:text-gray-400">
                    {t("security.resetAuthenticatorWarning")}
                  </p>
                </>
              )}
            </>
          )}
          {error && (
            <p
              role="alert"
              className="text-sm text-error-600 dark:text-error-400"
            >
              {error}
            </p>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-gray-200 px-6 py-3.5 dark:border-gray-700">
          <Button
            size="compact"
            className="h-9! rounded-sm!"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (!method) close();
              else {
                setMethod(undefined);
                setPassword("");
                setShowPassword(false);
                setValue("");
                setError("");
                setCodeError("");
                setCodeFailures(0);
              }
            }}
          >
            {t(method ? "common.back" : "common.cancel")}
          </Button>
          {!method && methodsFailed && (
            <Button
              size="compact"
              className="h-9! rounded-sm!"
              data-testid="recovery-retry-methods"
              type="button"
              onClick={() => {
                setError("");
                setMethodsRetry((count) => count + 1);
              }}
            >
              {t("security.retry")}
            </Button>
          )}
          {method && (
            <Button
              size="compact"
              className="h-9! rounded-sm!"
              type="submit"
              disabled={
                busy ||
                (needsPassword && !password.trim()) ||
                (showSend
                  ? until > now
                  : !value.trim() || (method === "email" && expired))
              }
            >
              {showSend
                ? until > now
                  ? t("security.resendInSeconds", {
                      count: Math.ceil((until - now) / 1000),
                    })
                  : t("security.confirmSend")
                : t("common.reset")}
            </Button>
          )}
        </footer>
      </form>
    </Modal>
  );
}
