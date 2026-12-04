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
}: {
  kind: "totp" | "email";
  onComplete?: () => Promise<void>;
  onCancel?: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const auth = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [passwordRequired, setPasswordRequired] = useState<boolean>();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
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
  const [recovery, setRecovery] = useState<string[]>([]);
  const [copied, setCopied] = useState<"secret" | "recovery">();
  const [copyError, setCopyError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestVersion = useRef(0);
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
  const keepOpen = busy || recovery.length > 0;

  useEffect(() => {
    onBusy?.(keepOpen);
    return () => onBusy?.(false);
  }, [keepOpen, onBusy]);

  useEffect(() => {
    if (!isTotp) return;
    let active = true;
    totpRequirements()
      .then(async (status) => {
        if (!active) return;
        setPasswordRequired(status.password_required);
        if (onboarding && !status.password_required) {
          setBusy(true);
          try {
            const setup = await beginSetup();
            if (active) {
              setSecret(setup.secret);
              setUri(setup.uri);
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
  }, [isTotp, onboarding]);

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
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    ++requestVersion.current;
    applyTicket(await sendEmailCode("bind", { email: email.trim() }));
    setCode("");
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
      className={
        onboarding
          ? "h-8 self-end text-sm text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
          : "h-10 shrink-0 rounded-md border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
      }
      disabled={busy || !addressValid || cooldown > now}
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
  let submitLabel = "security.send";
  if (isTotp)
    submitLabel = secret
      ? "security.confirm"
      : onboarding
        ? "security.authenticatorStep"
        : "security.setup";
  else if (ticket || !onboarding)
    submitLabel = onboarding ? "security.confirmLinkEmail" : "security.confirm";
  if (recovery.length) submitLabel = "security.recoveryCodesSaved";

  const form = (
    <form
      data-testid={isTotp ? "totp-enrollment" : "email-binding"}
      aria-busy={busy || (isTotp && passwordRequired === undefined)}
      className={
        onboarding
          ? `mx-auto flex w-full flex-col gap-4 ${isTotp && !recovery.length ? "max-w-sm" : "max-w-md"}`
          : "grid w-full max-w-110 gap-4"
      }
      noValidate={onboarding && !isTotp}
      onSubmit={(event) => {
        event.preventDefault();
        if (!isTotp && !ticket && !addressValid) {
          setAddressInvalid(true);
          return;
        }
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
            } else {
              if (code.length !== 6)
                throw new Error(t("security.codeRequired"));
              const session = await confirmSetup(code);
              acceptSession(session);
              setRecovery(session.recovery_codes);
              setCode("");
              setSecret("");
              setUri("");
            }
          } else if (ticket?.verification_id) {
            if (expiresAt > 0 && expiresAt <= Date.now()) return;
            if (code.length !== 6) throw new Error(t("security.codeRequired"));
            acceptSession(
              await bindEmail(email.trim(), ticket.verification_id, code),
            );
            await advance();
          } else if (onboarding && addressValid) await sendCode();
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
                <div className="totp-qr-frame rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-700">
                  <QRCodeCanvas
                    value={uri}
                    level="M"
                    size={184}
                    marginSize={4}
                    role="img"
                    aria-label={t("security.scanAuthenticator")}
                  />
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
          {!isTotp && (!onboarding || !ticket) && (
            <div>
              <Label htmlFor="bind-email">
                {t(onboarding ? "security.email" : "security.emailAddress")}
              </Label>
              <div
                className={
                  onboarding
                    ? undefined
                    : "grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
                }
              >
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
                    setEmail(event.target.value);
                    setAddressInvalid(false);
                    setTicket(undefined);
                    setCooldown(0);
                    setExpiresAt(0);
                    setCode("");
                    setEditingEmail(false);
                  }}
                  onBlur={() =>
                    setAddressInvalid(!!email.trim() && !addressValid)
                  }
                  onKeyDown={(event) => {
                    if (onboarding || event.key !== "Enter") return;
                    event.preventDefault();
                    if (addressValid && cooldown <= now) void run(sendCode);
                  }}
                />
                {!onboarding && sendButton}
              </div>
            </div>
          )}
          {(secret || (!isTotp && (ticket || !onboarding))) && (
            <div>
              {onboarding && !isTotp ? (
                <AuthCodeLabel
                  account={email}
                  inputID="bind-code"
                  disabled={busy}
                  onChange={() => {
                    ++requestVersion.current;
                    setEditingEmail(true);
                    setTicket(undefined);
                    setCode("");
                    setError("");
                  }}
                />
              ) : (
                <Label htmlFor="bind-code">{t("security.code")}</Label>
              )}
              <AuthVerificationCodeInput
                id="bind-code"
                disabled={busy || (!isTotp && (!ticket || expired))}
                autoFocus={onboarding && !isTotp}
                compact={!onboarding && !isTotp}
                name={isTotp ? "totp_code" : "email_binding_code"}
                error={!!error}
                value={code}
                onChange={(next) => {
                  setCode(next);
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
      {!isTotp && ticket && expired && (
        <p role="status" className="text-sm text-error-600">
          {t("security.codeExpired")}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-error-600 dark:text-error-400">
          {error}
        </p>
      )}
      {onboarding && !isTotp && ticket && sendButton}
      <div
        className={onboarding ? "grid" : "flex flex-wrap items-center gap-3"}
      >
        {onCancel && !recovery.length && (
          <button
            className={`h-8 rounded-md px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800 ${isTotp ? "" : "order-last"}`}
            disabled={busy}
            onClick={onCancel}
            type="button"
          >
            {t("common.cancel")}
          </button>
        )}
        <Button
          className={onboarding ? "h-11 rounded-sm!" : "h-8 w-fit rounded-md!"}
          data-testid={recovery.length ? "totp-save-recovery" : undefined}
          type="submit"
          disabled={
            busy ||
            (isTotp && passwordRequired === undefined) ||
            (!isTotp &&
              (ticket
                ? expired || (!onboarding && code.length !== 6)
                : !onboarding || cooldown > now))
          }
        >
          {t(submitLabel)}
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
          className="h-8 text-sm text-brand-500 hover:text-brand-600 disabled:opacity-50 dark:hover:text-brand-400"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await skipStep(kind);
              await advance();
            })
          }
        >
          {t("security.skip")}
        </button>
      )}
      {!onComplete && (
        <button
          type="button"
          disabled={busy}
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
