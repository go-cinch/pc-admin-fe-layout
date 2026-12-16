import { useEmailClock } from "@/hooks/useEmailClock";
import { emailRetryDeadline } from "@/utils/emailTicket";
import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { acceptSession, ApiError } from "@/api/client";
import {
  beginSetup,
  bindEmail,
  confirmSetup,
  readEmailCode,
  sendEmailCode,
  skipStep,
  totpRequirements,
  type EmailTicket,
} from "@/api/onboarding";
import { useAuth } from "@/context/AuthContext";
import AuthCodeLabel from "@/components/auth/AuthCodeLabel";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import AuthVerificationCodeInput from "@/components/auth/AuthVerificationCodeInput";
import {
  isVerificationCodeError,
  waitVerificationSuccessCue,
} from "@/components/auth/verificationCodeFeedback";
import PageMeta from "@/components/common/PageMeta";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import { AlertIcon, CheckSmIcon, ChevronDownIcon, CopySmIcon } from "@/icons";
import AuthLayout from "./AuthPageLayout";

export default function VerifyAccount({
  kind,
  onComplete,
  onCancel,
  onBusy,
  onStage,
  completing = false,
}: {
  kind: "totp" | "email";
  onComplete?: () => Promise<void>;
  onCancel?: () => void;
  onBusy?: (busy: boolean) => void;
  onStage?: (stage: "password" | "scan" | "recovery") => void;
  completing?: boolean;
}) {
  const auth = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const draftKey = auth.user?.id ? `tail-email-binding:${auth.user.id}` : "";
  const [passwordRequired, setPasswordRequired] = useState<boolean>();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(() => {
    if (kind !== "email" || !draftKey) return "";
    try {
      return sessionStorage.getItem(draftKey) || "";
    } catch {
      return "";
    }
  });
  const [addressInvalid, setAddressInvalid] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [code, setCode] = useState("");
  const [ticket, setTicket] = useState<EmailTicket>();
  const [cooldown, setCooldown] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const now = useEmailClock(cooldown, expiresAt);
  const expired = !!expiresAt && expiresAt <= now;
  const [secret, setSecret] = useState("");
  const [uri, setUri] = useState("");
  const [setupExpired, setSetupExpired] = useState(false);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [copied, setCopied] = useState<"secret" | "recovery">();
  const [copyError, setCopyError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeFailures, setCodeFailures] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);
  const requestVersion = useRef(0);
  const setupExpiryTimer = useRef<number | undefined>(undefined);
  const cueAbort = useRef<AbortController | null>(null);

  const clearDraft = useCallback(() => {
    if (!draftKey) return;
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* Optional storage. */
    }
  }, [draftKey]);

  const scheduleSetupExpiry = useCallback((expiredAt?: number) => {
    window.clearTimeout(setupExpiryTimer.current);
    setSetupExpired(false);
    if (typeof expiredAt === "number" && Number.isFinite(expiredAt)) {
      const delay = Math.max(0, expiredAt - Date.now());
      if (delay === 0) setSetupExpired(true);
      else
        setupExpiryTimer.current = window.setTimeout(() => {
          setSetupExpired(true);
        }, delay);
    }
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(setupExpiryTimer.current);
      cueAbort.current?.abort();
    },
    [],
  );
  const applyTicket = useCallback((value: EmailTicket) => {
    setTicket(
      value.verification_id &&
        (!value.expired_at || value.expired_at > value.server_time)
        ? value
        : undefined,
    );
    const now = Date.now();
    setExpiresAt(
      value.verification_id
        ? emailRetryDeadline(value.server_time, value.expired_at, now)
        : 0,
    );
    setCooldown(emailRetryDeadline(value.server_time, value.retry_at, now));
  }, []);
  useEffect(() => {
    if (kind !== "email" || editingEmail) return;
    let active = true;
    const version = ++requestVersion.current;
    const timer = window.setTimeout(
      () => {
        readEmailCode("bind", email)
          .then((value) => {
            if (active && version === requestVersion.current)
              applyTicket(value);
          })
          .catch((err) => {
            if (active && version === requestVersion.current)
              setError(err.message);
          });
      },
      email ? 300 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [kind, email, editingEmail, applyTicket]);
  const isTotp = kind === "totp";
  const onboarding = !onComplete;
  const title = t(isTotp ? "security.bindTotp" : "security.linkEmail");
  const addressValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const maySkip = isTotp
    ? auth.requirements?.totp_skip_allowed
    : !auth.requirements?.email_binding_required;
  const keepOpen = busy || skipping || completing || recovery.length > 0;

  useEffect(() => {
    onBusy?.(keepOpen);
    return () => onBusy?.(false);
  }, [keepOpen, onBusy]);

  useEffect(() => {
    if (!isTotp) return;
    if (recovery.length > 0) onStage?.("recovery");
    else if (secret || passwordRequired === false) onStage?.("scan");
    else onStage?.("password");
  }, [isTotp, recovery.length, secret, passwordRequired, onStage]);

  useEffect(() => {
    if (!isTotp) return;
    let active = true;
    totpRequirements()
      .then(async (status) => {
        if (!active) return;
        setPasswordRequired(status.password_required);
        if (!status.password_required) {
          setBusy(true);
          try {
            const setup = await beginSetup();
            if (active) {
              setSecret(setup.secret);
              setUri(setup.uri);
              scheduleSetupExpiry(setup.expired_at);
            }
          } catch (err) {
            if (!active) return;
            if (
              err instanceof ApiError &&
              err.data.error_code === "AUTH_INCORRECT_PASSWORD"
            ) {
              setPasswordRequired(true);
            } else if (!(err instanceof DOMException && err.name === "AbortError")) {
              setError(err instanceof Error ? err.message : t("errors.network"));
            }
          } finally {
            if (active) setBusy(false);
          }
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isTotp, scheduleSetupExpiry, t]);

  async function advance() {
    if (onComplete) {
      await onComplete();
      return;
    }
    navigate(await auth.continueLogin(params.get("redirect")), {
      replace: true,
    });
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      if (
        isTotp &&
        !passwordRequired &&
        err instanceof ApiError &&
        err.data.error_code === "AUTH_INCORRECT_PASSWORD"
      ) {
        setPasswordRequired(true);
        setSecret("");
        setUri("");
        setSetupExpired(false);
        window.clearTimeout(setupExpiryTimer.current);
        return;
      }
      if (
        !isTotp &&
        err instanceof ApiError &&
        typeof err.data.server_time === "number" &&
        typeof err.data.retry_at === "number"
      ) {
        const current = Date.now();
        setCooldown(
          emailRetryDeadline(err.data.server_time, err.data.retry_at, current),
        );
      }
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : t("errors.network"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function refreshQr() {
    if (busy) return;
    window.clearTimeout(setupExpiryTimer.current);
    setCode("");
    setCodeError("");
    setCodeFailures(0);
    setError("");
    if (passwordRequired) {
      setSecret("");
      setUri("");
      setSetupExpired(false);
      return;
    }
    await run(async () => {
      const setup = await beginSetup();
      setSecret(setup.secret);
      setUri(setup.uri);
      scheduleSetupExpiry(setup.expired_at);
    });
  }

  async function sendCode() {
    ++requestVersion.current;
    const trimmed = email.trim();
    const previousId = ticket?.verification_id;
    let next: EmailTicket;
    try {
      next = await sendEmailCode("bind", { email: trimmed });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : undefined;
      if (status && status !== 502 && status !== 504) throw err;
      const recovered = await readEmailCode("bind", trimmed).catch(
        () => undefined,
      );
      if (
        recovered?.verification_id &&
        recovered.verification_id !== previousId &&
        (!recovered.expired_at || recovered.expired_at > recovered.server_time)
      ) {
        next = recovered;
      } else {
        throw err;
      }
    }
    applyTicket(next);
    setCode("");
    setCodeError("");
    setCodeFailures(0);
    setCodeVerified(false);
  }

  async function copy(value: "secret" | "recovery") {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(
        value === "secret" ? secret : recovery.join("\n"),
      );
      setCopied(value);
    } catch {
      setCopied(undefined);
      setCopyError(true);
    }
  }

  const sendLabel =
    cooldown > now
      ? t("security.resendInSeconds", {
          count: Math.ceil((cooldown - now) / 1000),
        })
      : t(ticket ? "security.resend" : "security.send");
  const sendButton = (
    <button
      className="h-8 justify-self-end self-end text-sm text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
      disabled={busy || skipping || !addressValid || cooldown > now}
      type="button"
      onClick={() => void run(sendCode)}
    >
      {sendLabel}
    </button>
  );
  const setupSteps = [
    ...(passwordRequired ? ["security.passwordStep"] : []),
    "security.authenticatorStep",
    "security.recoveryStep",
  ];
  const activeStep = recovery.length
    ? setupSteps.length - 1
    : passwordRequired && secret
      ? 1
      : 0;
  let submitLabel = "security.next";
  if (isTotp)
    submitLabel = secret
      ? "security.confirm"
      : onboarding
        ? "security.authenticatorStep"
        : "security.setup";
  else if (ticket)
    submitLabel = onboarding ? "security.confirmLinkEmail" : "security.confirm";
  if (recovery.length) submitLabel = "security.recoveryCodesSaved";

  const form = (
    <form
      data-testid={isTotp ? "totp-enrollment" : "email-binding"}
      aria-busy={busy || skipping || (isTotp && passwordRequired === undefined)}
      className={
        onboarding
          ? `mx-auto flex w-full flex-col gap-4 ${isTotp && !recovery.length ? "max-w-sm" : "max-w-md"}`
          : "grid w-full max-w-110 gap-4"
      }
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!isTotp && !ticket && !addressValid) {
          setAddressInvalid(true);
          return;
        }
        if (isTotp && secret) {
          if (setupExpired) return;
          if (!/^\d{6}$/.test(code)) {
            setError("");
            setCodeError(t("security.codeRequired"));
            setCodeFailures((n) => n + 1);
            return;
          }
        } else if (!isTotp && ticket?.verification_id) {
          if (expiresAt > 0 && expiresAt <= Date.now()) {
            setError("");
            setCodeError(t("security.codeExpired"));
            setCodeFailures((n) => n + 1);
            return;
          }
          if (!/^\d{6}$/.test(code)) {
            setError("");
            setCodeError(t("security.codeRequired"));
            setCodeFailures((n) => n + 1);
            return;
          }
        }
        setCodeError("");
        void run(async () => {
          if (recovery.length) return advance();
          if (isTotp) {
            if (!secret) {
              const setup = await beginSetup(
                passwordRequired ? password : undefined,
              );
              setPassword("");
              setShowPassword(false);
              setSecret(setup.secret);
              setUri(setup.uri);
              setCodeError("");
              setCodeFailures(0);
              scheduleSetupExpiry(setup.expired_at);
            } else {
              if (setupExpired) return;
              try {
                const session = await confirmSetup(code);
                acceptSession(session);
                window.clearTimeout(setupExpiryTimer.current);
                setSetupExpired(false);
                setCodeError("");
                setCodeFailures(0);
                setCodeVerified(true);
                const controller = new AbortController();
                cueAbort.current = controller;
                await waitVerificationSuccessCue(controller.signal);
                if (controller.signal.aborted) return;
                setCodeVerified(false);
                setRecovery(session.recovery_codes);
                setCode("");
                setSecret("");
                setUri("");
              } catch (err) {
                if (isVerificationCodeError(err)) {
                  setCodeError(
                    err instanceof Error ? err.message : t("errors.network"),
                  );
                  setCodeFailures((n) => n + 1);
                  return;
                }
                throw err;
              }
            }
          } else if (ticket?.verification_id) {
            if (expiresAt > 0 && expiresAt <= Date.now()) return;
            try {
              const session = await bindEmail(
                email.trim().toLowerCase(),
                ticket.verification_id,
                code,
              );
              acceptSession(session);
              clearDraft();
              setCodeError("");
              setCodeFailures(0);
              setCodeVerified(true);
              const controller = new AbortController();
              cueAbort.current = controller;
              await waitVerificationSuccessCue(controller.signal);
              if (controller.signal.aborted) return;
              setCodeVerified(false);
              await advance();
            } catch (err) {
              if (isVerificationCodeError(err)) {
                setCodeError(
                  err instanceof Error ? err.message : t("errors.network"),
                );
                setCodeFailures((n) => n + 1);
                return;
              }
              throw err;
            }
          } else if (addressValid) await sendCode();
        });
      }}
    >
      {onboarding && isTotp && (
        <ol
          aria-label={t("security.setupProgress")}
          className="mb-3 flex flex-wrap items-center gap-3"
        >
          {setupSteps.map((key, index) => (
            <li
              key={key}
              aria-current={index === activeStep ? "step" : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 text-xs text-gray-500 after:min-w-2 after:flex-1 after:border-b after:border-gray-200 last:flex-none last:after:hidden aria-current:text-brand-600 dark:text-gray-400 dark:after:border-gray-700 dark:aria-current:text-brand-400"
            >
              <span
                className={`grid size-5.5 shrink-0 place-items-center rounded-full tabular-nums ${index < activeStep ? "bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400" : index === activeStep ? "bg-brand-500 text-white" : "bg-gray-100 dark:bg-gray-800"}`}
              >
                {index < activeStep ? (
                  <CheckSmIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  index + 1
                )}
              </span>
              {t(key)}
            </li>
          ))}
        </ol>
      )}
      {onboarding && (
        <h1
          id="verify-account-heading"
          className={`mb-2 font-semibold tracking-tight text-gray-900 dark:text-white ${isTotp ? "text-2xl" : "text-3xl"}`}
        >
          {recovery.length ? t("security.saveRecoveryTitle") : title}
        </h1>
      )}
      {recovery.length ? (
        <>
          <p className="flex items-center gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-500/10 dark:text-warning-300">
            <AlertIcon aria-hidden="true" className="size-4 shrink-0" />
            {t("security.recoveryWarning")}
          </p>
          <ul
            data-testid="totp-recovery-codes"
            className="font-mono grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-gray-200 p-px text-center text-xs dark:bg-gray-700"
          >
            {recovery.map((item) => (
              <li
                key={item}
                className="min-w-0 bg-gray-50 px-2 py-3 wrap-anywhere select-text nth-[4n+3]:bg-white nth-[4n+4]:bg-white dark:bg-gray-800 dark:nth-[4n+3]:bg-gray-900 dark:nth-[4n+4]:bg-gray-900"
              >
                {item}
              </li>
            ))}
          </ul>
          {onboarding && (
            <Button
              className="h-11"
              type="button"
              variant="outline"
              disabled={busy}
              startIcon={
                copied === "recovery" ? (
                  <CheckSmIcon aria-hidden="true" className="size-4" />
                ) : (
                  <CopySmIcon aria-hidden="true" className="size-4" />
                )
              }
              onClick={() => void copy("recovery")}
            >
              {t(
                copied === "recovery"
                  ? "security.copied"
                  : "security.copyRecoveryCodes",
              )}
            </Button>
          )}
        </>
      ) : (
        <>
          {isTotp && passwordRequired && !secret && (
            <div>
              <Label htmlFor="setup-password">{t("auth.password")}</Label>
              <AuthPasswordInput
                id="setup-password"
                name="totp_password"
                autoComplete="current-password"
                required
                disabled={busy}
                value={password}
                visible={showPassword}
                toggleVisibility={() => setShowPassword((visible) => !visible)}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {secret && (
            <div className="grid justify-items-center gap-3">
              {uri && (
                <div className="totp-qr-frame relative rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-700">
                  <QRCodeCanvas
                    value={uri}
                    level="M"
                    size={184}
                    marginSize={4}
                    role="img"
                    aria-label={t("security.scanAuthenticator")}
                  />
                  {setupExpired && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-white/92 text-sm text-gray-800">
                      <span>{t("security.qrExpired")}</span>
                      <Button
                        size="compact"
                        type="button"
                        disabled={busy}
                        onClick={() => void refreshQr()}
                      >
                        {t("security.refreshQr")}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <details className="group w-full">
                <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-1 py-1 text-xs text-brand-600 dark:text-brand-400 [&::-webkit-details-marker]:hidden">
                  {t("security.manualSetup")}
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="size-3.5 group-open:rotate-180"
                  />
                </summary>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-100 py-2 ps-3 pe-2 dark:border-gray-700 dark:bg-gray-800">
                  <code
                    data-testid="totp-secret"
                    className="min-w-0 flex-1 text-xs wrap-anywhere select-text"
                  >
                    {secret}
                  </code>
                  <button
                    type="button"
                    data-testid="totp-copy-secret"
                    disabled={setupExpired}
                    aria-label={t(
                      copied === "secret"
                        ? "security.copied"
                        : "security.copySetupKey",
                    )}
                    title={t(
                      copied === "secret"
                        ? "security.copied"
                        : "security.copySetupKey",
                    )}
                    className="grid size-8 shrink-0 place-items-center rounded-md text-gray-500 hover:bg-white dark:text-gray-400 dark:hover:bg-gray-700"
                    onClick={() => void copy("secret")}
                  >
                    {copied === "secret" ? (
                      <CheckSmIcon aria-hidden="true" className="size-4" />
                    ) : (
                      <CopySmIcon aria-hidden="true" className="size-4" />
                    )}
                  </button>
                </div>
              </details>
            </div>
          )}
          {!isTotp && !ticket && (
            <div>
              <Label htmlFor="bind-email">
                {t(onboarding ? "security.email" : "security.emailAddress")}
              </Label>
              <Input
                id="bind-email"
                type="email"
                required
                disabled={busy}
                autoComplete="email"
                autoCapitalize="none"
                aria-invalid={addressInvalid || undefined}
                error={addressInvalid}
                hint={addressInvalid ? t("mail.recipientInvalid") : undefined}
                spellCheck={false}
                placeholder="name@example.com"
                value={email}
                onChange={(event) => {
                  const next = event.target.value;
                  setEmail(next);
                  if (draftKey) {
                    try {
                      sessionStorage.setItem(draftKey, next);
                    } catch {
                      /* Optional storage. */
                    }
                  }
                  setAddressInvalid(false);
                  setTicket(undefined);
                  setCooldown(0);
                  setExpiresAt(0);
                  setCode("");
                  setCodeError("");
                  setCodeFailures(0);
                  setCodeVerified(false);
                  setEditingEmail(false);
                }}
                onBlur={() =>
                  setAddressInvalid(!!email.trim() && !addressValid)
                }
              />
            </div>
          )}
          {(secret || (!isTotp && ticket)) && (
            <div>
              {!isTotp ? (
                <AuthCodeLabel
                  account={email}
                  inputID="bind-code"
                  disabled={busy}
                  onChange={() => {
                    ++requestVersion.current;
                    setEditingEmail(true);
                    setTicket(undefined);
                    setCode("");
                    setCodeError("");
                    setCodeFailures(0);
                    setCodeVerified(false);
                    setError("");
                  }}
                />
              ) : (
                <Label htmlFor="bind-code">{t("security.code")}</Label>
              )}
              <AuthVerificationCodeInput
                id="bind-code"
                disabled={
                  busy ||
                  codeVerified ||
                  (isTotp ? setupExpired : !ticket || expired)
                }
                autoFocus={!isTotp}
                name={isTotp ? "totp_code" : "email_binding_code"}
                error={Boolean(codeError || (!isTotp && ticket && expired))}
                success={codeVerified}
                animationAttempt={codeFailures}
                hiddenHint
                hint={
                  !isTotp && ticket && expired
                    ? t("security.codeExpired")
                    : codeError
                }
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setCodeError("");
                  setCodeFailures(0);
                  setCodeVerified(false);
                  setError("");
                }}
              />
            </div>
          )}
        </>
      )}
      {copyError && (
        <p role="status" className="text-sm text-gray-500 dark:text-gray-400">
          {t("security.copyError")}
        </p>
      )}
      {copied && !copyError && (
        <span role="status" className="sr-only">
          {t("security.copied")}
        </span>
      )}
      {error && (
        <p role="alert" className="text-sm text-error-600 dark:text-error-400">
          {error}
        </p>
      )}
      {!isTotp && ticket && sendButton}
      <div
        className={onboarding ? "grid" : "flex flex-wrap items-center gap-3"}
      >
        {onCancel && !recovery.length && (
          <button
            className={`h-8 rounded-md px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800 ${isTotp ? "" : "order-last"}`}
            disabled={busy}
            onClick={() => {
              if (!isTotp) clearDraft();
              onCancel();
            }}
            type="button"
          >
            {t("common.cancel")}
          </button>
        )}
        <Button
          className={onboarding ? "h-11 rounded-sm!" : "h-8 w-fit rounded-md!"}
          data-testid={recovery.length ? "totp-save-recovery" : undefined}
          type="submit"
          startIcon={
            busy || completing ? (
              <span
                aria-hidden="true"
                className="size-4 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
              />
            ) : undefined
          }
          disabled={
            busy ||
            skipping ||
            completing ||
            (isTotp && (passwordRequired === undefined || (Boolean(secret) && setupExpired))) ||
            (!isTotp &&
              (ticket
                ? expired || (!onboarding && code.length !== 6)
                : (!onboarding && !addressValid) || cooldown > now))
          }
        >
          {!isTotp && !ticket && cooldown > now
            ? t("security.resendInSeconds", {
                count: Math.ceil((cooldown - now) / 1000),
              })
            : t(submitLabel)}
        </Button>
        {!onboarding && recovery.length > 0 && (
          <Button
            className="h-8 rounded-md!"
            type="button"
            variant="outline"
            disabled={busy}
            startIcon={
              copied === "recovery" ? (
                <CheckSmIcon aria-hidden="true" className="size-4" />
              ) : (
                <CopySmIcon aria-hidden="true" className="size-4" />
              )
            }
            onClick={() => void copy("recovery")}
          >
            {t(
              copied === "recovery"
                ? "security.copied"
                : "security.copyRecoveryCodes",
            )}
          </Button>
        )}
      </div>
      {onboarding && maySkip && !recovery.length && (
        <button
          type="button"
          className="inline-flex h-8 items-center justify-center gap-2 text-sm text-brand-500 hover:text-brand-600 disabled:opacity-50 dark:hover:text-brand-400"
          disabled={busy || skipping}
          onClick={async () => {
            if (busy || skipping) return;
            setSkipping(true);
            setError("");
            try {
              await skipStep(kind);
              await advance();
            } catch (err) {
              if (!(err instanceof DOMException && err.name === "AbortError")) {
                setError(err instanceof Error ? err.message : t("errors.network"));
              }
            } finally {
              setSkipping(false);
            }
          }}
        >
          {skipping && (
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
            />
          )}
          {t("security.skip")}
        </button>
      )}
      {!onComplete && (
        <button
          type="button"
          disabled={busy || skipping}
          className="h-8 text-xs text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
          onClick={() =>
            void run(async () => {
              await auth.logout();
              navigate("/auth/login", { replace: true });
            })
          }
        >
          {t("auth.logout")}
        </button>
      )}
    </form>
  );
  if (onComplete) return form;
  return (
    <>
      <PageMeta title={title} description={title} />
      <AuthLayout>
        <section
          aria-labelledby="verify-account-heading"
          className="flex w-full flex-col justify-center"
        >
          {form}
        </section>
      </AuthLayout>
    </>
  );
}
