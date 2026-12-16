import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { acceptSession, ApiError } from "@/api/client";
import {
  changeEmail,
  getEmailChangeStatus,
  readSensitiveEmailCode,
  sendChangeEmailCode,
  sendSensitiveEmailCode,
  verifyEmailChange,
  type EmailChangeStatus,
  type EmailChangeVerifyProof,
  type EmailTicket,
} from "@/api/onboarding";
import { useEmailClock } from "@/hooks/useEmailClock";
import { emailRetryDeadline } from "@/utils/emailTicket";
import {
  notifyRequestFailure,
  notifyRequestSuccess,
} from "@/utils/admin/request-error";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import {
  AlertIcon,
  ArrowRightIcon,
  ArrowRightLeftIcon,
  CheckSmIcon,
  CloseLineIcon,
  InfoIcon,
  LockKeyholeIcon,
  MailIcon,
  ShieldCheckIcon,
} from "@/icons";
import AuthCodeLabel from "./AuthCodeLabel";
import AuthMethodCard from "./AuthMethodCard";
import AuthPasswordInput from "./AuthPasswordInput";
import AuthVerificationCodeInput from "./AuthVerificationCodeInput";
import { waitVerificationSuccessCue } from "./verificationCodeFeedback";

type Step1Mode = "choose" | "old_email" | "totp" | "password";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function maskAddress(address: string) {
  const trimmed = address.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at < 1) return "";
  return `${trimmed.slice(0, Math.min(2, at))}***${trimmed.slice(at)}`;
}

function apiErrorCode(err: unknown): string {
  return err instanceof ApiError && typeof err.data?.error_code === "string"
    ? err.data.error_code
    : "";
}

export default function EmailChangeDialog({
  actionClass,
  disabled = false,
  email,
  masked,
  onComplete,
}: {
  actionClass: string;
  disabled?: boolean;
  email: string;
  masked: string;
  onComplete: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendingOld, setSendingOld] = useState(false);
  const [sendingNew, setSendingNew] = useState(false);
  const [status, setStatus] = useState<EmailChangeStatus>();
  const [step, setStep] = useState<1 | 2>(1);
  const [step1Mode, setStep1Mode] = useState<Step1Mode>("choose");
  const [changeToken, setChangeToken] = useState("");

  // Step 1
  const [oldEmailCode, setOldEmailCode] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [step1Error, setStep1Error] = useState("");
  const [step1CodeFailures, setStep1CodeFailures] = useState(0);
  const [step1CodeVerified, setStep1CodeVerified] = useState(false);
  const [expiredNotice, setExpiredNotice] = useState("");

  // Old email ticket clock
  const [oldTicket, setOldTicket] = useState<EmailTicket>();
  const [oldCooldown, setOldCooldown] = useState(0);
  const [oldExpiresAt, setOldExpiresAt] = useState(0);

  // Step 2
  const [step2Stage, setStep2Stage] = useState<"address" | "code">("address");
  const [newEmail, setNewEmail] = useState("");
  const [newEmailError, setNewEmailError] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newCodeError, setNewCodeError] = useState("");
  const [newCodeFailures, setNewCodeFailures] = useState(0);
  const [newCodeVerified, setNewCodeVerified] = useState(false);

  // New email ticket clock
  const [newTicket, setNewTicket] = useState<EmailTicket>();
  const [newCooldown, setNewCooldown] = useState(0);
  const [newExpiresAt, setNewExpiresAt] = useState(0);

  const nowOld = useEmailClock(oldCooldown, oldExpiresAt);
  const nowNew = useEmailClock(newCooldown, newExpiresAt);
  const cueAbort = useRef<AbortController | null>(null);
  const loadSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadSeq.current++;
      cueAbort.current?.abort();
    };
  }, []);

  const modalBusy = busy || sendingOld || sendingNew;
  const displayMasked = status?.address || masked;
  const fallbackMode: "password" | "totp" =
    status?.fallback === "totp" || status?.totp ? "totp" : "password";

  const hasOldTicket = Boolean(oldTicket?.verification_id);
  const oldCodeExpired = Boolean(
    hasOldTicket && oldExpiresAt > 0 && oldExpiresAt <= nowOld,
  );
  const oldRemaining =
    oldCooldown > nowOld ? Math.ceil((oldCooldown - nowOld) / 1000) : 0;

  const trimmedNewEmail = newEmail.trim().toLowerCase();
  const newEmailValid = EMAIL_PATTERN.test(trimmedNewEmail);
  const isSameAsCurrent = trimmedNewEmail === email.trim().toLowerCase();
  const hasNewTicket = Boolean(newTicket?.verification_id);
  const newCodeExpired = Boolean(
    hasNewTicket && newExpiresAt > 0 && newExpiresAt <= nowNew,
  );
  const newRemaining =
    newCooldown > nowNew ? Math.ceil((newCooldown - nowNew) / 1000) : 0;
  const canEnterNewCode = hasNewTicket && !newCodeExpired && !modalBusy;
  const newMaskedPreview = newEmailValid ? maskAddress(trimmedNewEmail) : "—";

  const applyOldTicket = useCallback((state: EmailTicket) => {
    const current = Date.now();
    setOldCooldown(emailRetryDeadline(state.server_time, state.retry_at, current));
    if (
      state.verification_id &&
      (!state.expired_at || state.expired_at > state.server_time)
    ) {
      setOldTicket(state);
      setOldExpiresAt(
        emailRetryDeadline(state.server_time, state.expired_at, current),
      );
    } else {
      setOldTicket(undefined);
      setOldExpiresAt(0);
    }
  }, []);

  const applyNewTicket = useCallback((state: EmailTicket) => {
    const current = Date.now();
    setNewCooldown(emailRetryDeadline(state.server_time, state.retry_at, current));
    if (
      state.verification_id &&
      (!state.expired_at || state.expired_at > state.server_time)
    ) {
      setNewTicket(state);
      setNewExpiresAt(
        emailRetryDeadline(state.server_time, state.expired_at, current),
      );
    } else {
      setNewTicket(undefined);
      setNewExpiresAt(0);
    }
  }, []);

  const resetState = useCallback(() => {
    cueAbort.current?.abort();
    setStatus(undefined);
    setStep(1);
    setStep1Mode("choose");
    setStep2Stage("address");
    setChangeToken("");
    setOldEmailCode("");
    setTotpCode("");
    setPassword("");
    setShowPassword(false);
    setStep1Error("");
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setExpiredNotice("");
    setOldTicket(undefined);
    setOldCooldown(0);
    setOldExpiresAt(0);
    setNewEmail("");
    setNewEmailError("");
    setNewCode("");
    setNewCodeError("");
    setNewCodeFailures(0);
    setNewCodeVerified(false);
    setNewTicket(undefined);
    setNewCooldown(0);
    setNewExpiresAt(0);
  }, []);

  const close = () => {
    if (modalBusy) return;
    setOpen(false);
    resetState();
  };

  const load = useCallback(async () => {
    const req = ++loadSeq.current;
    setLoading(true);
    setExpiredNotice("");
    try {
      const result = await getEmailChangeStatus();
      if (!mounted.current || req !== loadSeq.current) return;
      setStatus(result);
      applyNewTicket(result.email_code);
      setStep(1);
      setStep1Mode("choose");
    } catch (err) {
      if (!mounted.current || req !== loadSeq.current) return;
      notifyRequestFailure(
        err instanceof Error ? err.message : t("errors.network"),
      );
    } finally {
      if (mounted.current && req === loadSeq.current) setLoading(false);
    }
  }, [applyNewTicket, t]);

  const start = () => {
    resetState();
    setOpen(true);
    void load();
  };

  const handleExpiredToken = () => {
    setChangeToken("");
    setNewTicket(undefined);
    setNewExpiresAt(0);
    setStep2Stage("address");
    setNewCode("");
    setStep(1);
    setStep1Mode("choose");
    setExpiredNotice(t("security.rebindTokenExpired"));
  };

  const selectStep1Mode = async (mode: Step1Mode) => {
    setStep1Error("");
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setExpiredNotice("");
    if (
      mode === "totp" &&
      status &&
      status.grant_expired_at > status.server_time
    ) {
      if (modalBusy) return;
      setBusy(true);
      try {
        const verified = await verifyEmailChange({ mode: "grant" });
        if (!mounted.current) return;
        setChangeToken(verified.change_token);
        setStep(2);
        return;
      } catch {
        if (!mounted.current) return;
        setStatus((prev) => (prev ? { ...prev, grant_expired_at: 0 } : prev));
      } finally {
        if (mounted.current) setBusy(false);
      }
    }
    setStep1Mode(mode);
    if (mode === "old_email") {
      try {
        const cooldown = await readSensitiveEmailCode();
        if (mounted.current) applyOldTicket(cooldown);
      } catch {
        /* Optional cooldown prefetch. */
      }
    }
  };

  const sendOldCode = async () => {
    if (modalBusy || oldRemaining > 0) return;
    setSendingOld(true);
    setStep1Error("");
    try {
      const res = await sendSensitiveEmailCode();
      if (!mounted.current) return;
      applyOldTicket(res);
      setOldEmailCode("");
      setStep1CodeFailures(0);
    } catch (err) {
      if (!mounted.current) return;
      if (
        err instanceof ApiError &&
        typeof err.data.server_time === "number" &&
        typeof err.data.retry_at === "number"
      ) {
        setOldCooldown(
          emailRetryDeadline(
            err.data.server_time,
            err.data.retry_at,
            Date.now(),
          ),
        );
      } else {
        setStep1Error(err instanceof Error ? err.message : t("errors.network"));
      }
    } finally {
      if (mounted.current) setSendingOld(false);
    }
  };

  const mapStep1Error = (err: unknown) => {
    const code = apiErrorCode(err);
    if (code === "AUTH_EMAIL_CHANGE_THROTTLED")
      return t("security.rebindThrottled");
    if (code === "AUTH_INCORRECT_PASSWORD") return t("security.incorrectPassword");
    if (code === "AUTH_EMAIL_CODE_INVALID" || code === "AUTH_VERIFICATION_INVALID")
      return t("security.invalidCode");
    return err instanceof Error ? err.message : t("errors.network");
  };

  const submitStep1 = async () => {
    if (modalBusy) return;
    setStep1Error("");
    let proof: EmailChangeVerifyProof;
    if (step1Mode === "old_email") {
      const id = oldTicket?.verification_id;
      if (!id || oldCodeExpired) {
        setStep1Error(t("security.codeExpired"));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      if (!/^\d{6}$/.test(oldEmailCode)) {
        setStep1Error(t("security.codeRequired"));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      proof = {
        mode: "email",
        verification_id: id,
        verification_code: oldEmailCode,
      };
    } else if (step1Mode === "totp") {
      if (!/^\d{6}$/.test(totpCode)) {
        setStep1Error(t("security.codeRequired"));
        setStep1CodeFailures((n) => n + 1);
        return;
      }
      proof = { mode: "totp", verification_code: totpCode };
    } else if (step1Mode === "password") {
      if (!password.trim()) {
        setStep1Error(t("validation.currentPassword"));
        return;
      }
      proof = { mode: "password", password };
    } else {
      return;
    }

    setBusy(true);
    try {
      const verified = await verifyEmailChange(proof);
      if (!mounted.current) return;
      setChangeToken(verified.change_token);
      if (proof.mode === "email" || proof.mode === "totp") {
        setStep1CodeVerified(true);
        const controller = new AbortController();
        cueAbort.current = controller;
        await waitVerificationSuccessCue(controller.signal);
        if (!mounted.current || controller.signal.aborted) return;
      }
      setStep1CodeVerified(false);
      setPassword("");
      setShowPassword(false);
      setOldEmailCode("");
      setTotpCode("");
      setStep(2);
    } catch (err) {
      if (!mounted.current) return;
      setStep1Error(mapStep1Error(err));
      if (step1Mode === "old_email" || step1Mode === "totp") {
        setStep1CodeFailures((n) => n + 1);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const sendNewCode = async () => {
    if (modalBusy || newRemaining > 0) return;
    if (!newEmailValid) {
      setNewEmailError(t("mail.recipientInvalid"));
      return;
    }
    if (isSameAsCurrent) {
      setNewEmailError(t("security.rebindSameEmail"));
      return;
    }
    setSendingNew(true);
    setNewEmailError("");
    setNewCodeError("");
    try {
      const res = await sendChangeEmailCode(changeToken, trimmedNewEmail);
      if (!mounted.current) return;
      applyNewTicket(res);
      setNewCode("");
      setNewCodeFailures(0);
      setStep2Stage("code");
    } catch (err) {
      if (!mounted.current) return;
      const code = apiErrorCode(err);
      if (code === "AUTH_EMAIL_CHANGE_TOKEN_INVALID") {
        handleExpiredToken();
        return;
      }
      if (
        err instanceof ApiError &&
        typeof err.data.server_time === "number" &&
        typeof err.data.retry_at === "number"
      ) {
        setNewCooldown(
          emailRetryDeadline(
            err.data.server_time,
            err.data.retry_at,
            Date.now(),
          ),
        );
      } else if (code === "AUTH_EMAIL_SAME") {
        setNewEmailError(t("security.rebindSameEmail"));
      } else {
        setNewEmailError(
          err instanceof Error ? err.message : t("errors.network"),
        );
      }
    } finally {
      if (mounted.current) setSendingNew(false);
    }
  };

  const confirmChange = async () => {
    if (modalBusy) return;
    const id = newTicket?.verification_id;
    if (!id || newCodeExpired) {
      setNewCodeError(t("security.codeExpired"));
      setNewCodeFailures((n) => n + 1);
      return;
    }
    if (!/^\d{6}$/.test(newCode)) {
      setNewCodeError(t("security.codeRequired"));
      setNewCodeFailures((n) => n + 1);
      return;
    }
    setBusy(true);
    setNewCodeError("");
    try {
      const result = await changeEmail({
        change_token: changeToken,
        email: trimmedNewEmail,
        verification_code: newCode,
        verification_id: id,
      });
      acceptSession(result);
      if (!mounted.current) return;
      setNewCodeVerified(true);
      const controller = new AbortController();
      cueAbort.current = controller;
      await waitVerificationSuccessCue(controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      await onComplete();
      if (!mounted.current) return;
      setOpen(false);
      resetState();
      notifyRequestSuccess(t("security.rebindDone"));
    } catch (err) {
      if (!mounted.current) return;
      if (apiErrorCode(err) === "AUTH_EMAIL_CHANGE_TOKEN_INVALID") {
        handleExpiredToken();
        return;
      }
      setNewCodeError(
        apiErrorCode(err) === "AUTH_EMAIL_CODE_INVALID"
          ? t("security.invalidCode")
          : err instanceof Error
            ? err.message
            : t("errors.network"),
      );
      setNewCodeFailures((n) => n + 1);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const backFromStep1Detail = () => {
    setStep1Mode("choose");
    setStep1Error("");
    setStep1CodeFailures(0);
    setStep1CodeVerified(false);
    setPassword("");
    setShowPassword(false);
    setOldEmailCode("");
    setTotpCode("");
    setOldTicket(undefined);
    setOldCooldown(0);
    setOldExpiresAt(0);
  };

  return (
    <>
      <button
        className={actionClass}
        data-testid="profile-change-email"
        disabled={disabled}
        type="button"
        onClick={start}
      >
        <ArrowRightLeftIcon aria-hidden="true" className="me-1.5 size-4" />
        {t("security.rebind")}
      </button>
      <Modal
        ariaLabel={t("security.rebind")}
        className="mx-4 mt-24 mb-6 max-w-130 self-start overflow-hidden rounded-lg!"
        isOpen={open}
        onClose={close}
        showCloseButton={false}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
          <h2 className="flex items-center gap-3 text-lg font-semibold text-gray-800 dark:text-white">
            <span
              aria-hidden="true"
              className="grid size-9.5 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400"
            >
              <ArrowRightLeftIcon className="size-5" />
            </span>
            {t("security.rebind")}
          </h2>
          <button
            aria-label={t("common.close")}
            className="grid size-8 shrink-0 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
            disabled={modalBusy}
            type="button"
            onClick={close}
          >
            <CloseLineIcon aria-hidden="true" className="size-5" />
          </button>
        </div>

        <div className="px-6 pb-5.5">
          <div
            aria-label="rebind-progress"
            className="mb-4 flex items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 dark:border-gray-800 dark:bg-gray-800/40"
          >
            <div
              className={`flex items-center gap-2 text-[13px] ${
                step === 1
                  ? "font-semibold text-gray-900 dark:text-white"
                  : "font-medium text-brand-600 dark:text-brand-400"
              }`}
            >
              <span
                className={`grid size-5.5 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                  step === 1
                    ? "border-brand-500 bg-brand-500 text-white"
                    : "border-brand-500 text-brand-600 dark:text-brand-400"
                }`}
              >
                {step === 2 ? (
                  <CheckSmIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  1
                )}
              </span>
              <span>{t("security.rebindStepIdentity")}</span>
            </div>
            <div
              className={`h-px flex-1 ${
                step === 2 ? "bg-brand-500" : "bg-gray-200 dark:bg-gray-700"
              }`}
            />
            <div
              className={`flex items-center gap-2 text-[13px] ${
                step === 2
                  ? "font-semibold text-gray-900 dark:text-white"
                  : "font-medium text-gray-500 dark:text-gray-400"
              }`}
            >
              <span
                className={`grid size-5.5 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                  step === 2
                    ? "border-brand-500 bg-brand-500 text-white"
                    : "border-gray-300 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
                }`}
              >
                2
              </span>
              <span>{t("security.rebindStepNewEmail")}</span>
            </div>
          </div>

          {loading || !status ? (
            <div
              aria-busy={loading}
              className="grid gap-2.5"
              data-testid="email-change-loading"
            >
              <div className="h-16 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              <div className="h-16 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
          ) : step === 1 ? (
            <div className="grid gap-4">
              {expiredNotice && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-500/10 dark:text-warning-300"
                >
                  <AlertIcon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>{expiredNotice}</span>
                </p>
              )}

              {step1Mode === "choose" ? (
                <div className="grid gap-2.5">
                  <p className="text-[13px] text-gray-500 dark:text-gray-400">
                    {t("security.rebindChooseMethod")}
                  </p>
                  {status.email && (
                    <AuthMethodCard
                      data-testid="rebind-method-old-email"
                      description={t("security.rebindByOldEmailHint", {
                        email: displayMasked || "—",
                      })}
                      disabled={modalBusy}
                      icon={<MailIcon aria-hidden="true" className="size-5" />}
                      title={t("security.rebindByOldEmail")}
                      onClick={() => void selectStep1Mode("old_email")}
                    />
                  )}
                  <AuthMethodCard
                    data-testid={
                      fallbackMode === "totp"
                        ? "rebind-method-totp"
                        : "rebind-method-password"
                    }
                    description={t(
                      fallbackMode === "totp"
                        ? "security.rebindTotpHint"
                        : "security.rebindByPasswordHint",
                    )}
                    disabled={modalBusy}
                    icon={
                      fallbackMode === "totp" ? (
                        <ShieldCheckIcon aria-hidden="true" className="size-5" />
                      ) : (
                        <LockKeyholeIcon aria-hidden="true" className="size-5" />
                      )
                    }
                    title={t("security.cannotReceiveEmail")}
                    onClick={() => void selectStep1Mode(fallbackMode)}
                  />
                </div>
              ) : step1Mode === "old_email" && !hasOldTicket ? (
                <div className="grid gap-3.5">
                  <AuthMethodCard
                    description={t("security.sendToRecoveryEmail", {
                      email: displayMasked || "—",
                    })}
                    icon={<MailIcon aria-hidden="true" className="size-5" />}
                    title={t("security.rebindByOldEmail")}
                  />
                  <p className="flex items-start gap-2 text-[13px] leading-5 text-gray-500 dark:text-gray-400">
                    <InfoIcon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>{t("security.rebindOldMailHelp")}</span>
                  </p>
                  {step1Error && (
                    <p
                      role="alert"
                      className="text-sm text-error-600 dark:text-error-400"
                    >
                      {step1Error}
                    </p>
                  )}
                </div>
              ) : step1Mode === "old_email" ? (
                <form
                  id="email-change-step1"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitStep1();
                  }}
                >
                  <div className="code-label-row mb-2 flex items-baseline justify-between gap-4">
                    <Label className="mb-0 shrink-0" htmlFor="change-old-code">
                      {t("security.code")}
                    </Label>
                    <span className="min-w-0 text-[13px] font-medium wrap-anywhere text-gray-500 dark:text-gray-400">
                      {displayMasked || "—"}
                    </span>
                  </div>
                  <AuthVerificationCodeInput
                    id="change-old-code"
                    autoFocus
                    disabled={modalBusy || oldCodeExpired}
                    error={Boolean(step1Error || oldCodeExpired)}
                    success={step1CodeVerified}
                    animationAttempt={step1CodeFailures}
                    hiddenHint
                    hint={
                      oldCodeExpired ? t("security.codeExpired") : step1Error
                    }
                    value={oldEmailCode}
                    onChange={(next) => {
                      setOldEmailCode(next);
                      setStep1Error("");
                      setStep1CodeFailures(0);
                      setStep1CodeVerified(false);
                    }}
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      data-testid="rebind-resend-old-code"
                      className="text-sm text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
                      disabled={modalBusy || oldRemaining > 0}
                      onClick={() => void sendOldCode()}
                    >
                      {oldRemaining > 0
                        ? t("security.resendInSeconds", { count: oldRemaining })
                        : t("security.resend")}
                    </button>
                  </div>
                </form>
              ) : step1Mode === "totp" ? (
                <form
                  id="email-change-step1"
                  className="grid gap-4"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitStep1();
                  }}
                >
                  <AuthMethodCard
                    description={t("security.rebindByTotpHint")}
                    icon={
                      <ShieldCheckIcon aria-hidden="true" className="size-5" />
                    }
                    title={t("security.rebindByTotp")}
                  />
                  <div>
                    <Label htmlFor="change-totp-code">
                      {t("security.code")}
                    </Label>
                    <AuthVerificationCodeInput
                      id="change-totp-code"
                      autoFocus
                      disabled={modalBusy}
                      error={Boolean(step1Error)}
                      success={step1CodeVerified}
                      animationAttempt={step1CodeFailures}
                      hiddenHint
                      hint={step1Error}
                      value={totpCode}
                      onChange={(next) => {
                        setTotpCode(next);
                        setStep1Error("");
                        setStep1CodeFailures(0);
                        setStep1CodeVerified(false);
                      }}
                    />
                  </div>
                </form>
              ) : (
                <form
                  id="email-change-step1"
                  className="grid gap-4"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitStep1();
                  }}
                >
                  <AuthMethodCard
                    description={t("security.rebindByPasswordHint")}
                    icon={
                      <LockKeyholeIcon aria-hidden="true" className="size-5" />
                    }
                    title={t("security.unlinkVerifyPassword")}
                  />
                  <div>
                    <Label htmlFor="change-password-proof">
                      {t("security.currentPassword")}
                    </Label>
                    <AuthPasswordInput
                      id="change-password-proof"
                      data-testid="rebind-password-input"
                      autoComplete="current-password"
                      autoFocus
                      disabled={modalBusy}
                      error={Boolean(step1Error)}
                      value={password}
                      visible={showPassword}
                      toggleVisibility={() => setShowPassword((v) => !v)}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setStep1Error("");
                      }}
                    />
                    {step1Error && (
                      <p
                        role="alert"
                        className="mt-1.5 text-xs text-error-600 dark:text-error-400"
                      >
                        {step1Error}
                      </p>
                    )}
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="grid gap-4">
              <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-800/40">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("security.rebindCurrentLabel")}
                  </div>
                  <div className="truncate text-[13px] font-semibold text-gray-800 dark:text-white">
                    {displayMasked}
                  </div>
                </div>
                <ArrowRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-gray-400"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("security.rebindNewLabel")}
                  </div>
                  <div
                    className={`truncate text-[13px] font-semibold ${
                      newEmailValid
                        ? "text-brand-600 dark:text-brand-400"
                        : "text-gray-500 dark:text-gray-400"
                    }`}
                  >
                    {newMaskedPreview}
                  </div>
                </div>
              </div>

              {step2Stage === "address" ? (
                <form
                  id="email-change-step2"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendNewCode();
                  }}
                >
                  <Label htmlFor="change-new-email">
                    {t("security.rebindNewEmail")}
                  </Label>
                  <Input
                    id="change-new-email"
                    data-testid="rebind-new-email-input"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoFocus
                    spellCheck={false}
                    placeholder="name@example.com"
                    disabled={modalBusy}
                    error={Boolean(newEmailError)}
                    hint={newEmailError || undefined}
                    aria-invalid={Boolean(newEmailError) || undefined}
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value);
                      setNewEmailError("");
                      setNewTicket(undefined);
                      setNewExpiresAt(0);
                      setNewCode("");
                      setNewCodeError("");
                      setNewCodeFailures(0);
                      setNewCodeVerified(false);
                    }}
                    onBlur={() => {
                      const val = newEmail.trim().toLowerCase();
                      if (!val) return;
                      if (!EMAIL_PATTERN.test(val))
                        setNewEmailError(t("mail.recipientInvalid"));
                      else if (val === email.trim().toLowerCase())
                        setNewEmailError(t("security.rebindSameEmail"));
                    }}
                  />
                </form>
              ) : (
                <form
                  id="email-change-step2"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void confirmChange();
                  }}
                >
                  <AuthCodeLabel
                    account={trimmedNewEmail}
                    inputID="change-new-code"
                    disabled={modalBusy}
                    onChange={() => {
                      setStep2Stage("address");
                      setNewTicket(undefined);
                      setNewExpiresAt(0);
                      setNewCode("");
                      setNewCodeError("");
                      setNewCodeFailures(0);
                      setNewCodeVerified(false);
                    }}
                  />
                  <AuthVerificationCodeInput
                    id="change-new-code"
                    name="email_change_code"
                    autoFocus
                    disabled={!canEnterNewCode}
                    error={Boolean(newCodeError || newCodeExpired)}
                    success={newCodeVerified}
                    animationAttempt={newCodeFailures}
                    hiddenHint
                    hint={
                      newCodeExpired ? t("security.codeExpired") : newCodeError
                    }
                    value={newCode}
                    onChange={(next) => {
                      setNewCode(next);
                      setNewCodeError("");
                      setNewCodeFailures(0);
                      setNewCodeVerified(false);
                    }}
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      data-testid="rebind-resend-new-code"
                      className="text-sm text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
                      disabled={modalBusy || newRemaining > 0}
                      onClick={() => void sendNewCode()}
                    >
                      {newRemaining > 0
                        ? t("security.resendInSeconds", { count: newRemaining })
                        : t("security.resend")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-gray-200 px-6 py-3.5 dark:border-gray-700">
          {step === 1 ? (
            <>
              <Button
                size="compact"
                variant="outline"
                className="h-9! rounded-sm!"
                disabled={modalBusy}
                type="button"
                onClick={
                  step1Mode !== "choose" && status ? backFromStep1Detail : close
                }
              >
                {t(
                  step1Mode !== "choose" && status
                    ? "security.unlinkBack"
                    : "common.cancel",
                )}
              </Button>
              {!status ? (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  disabled={loading}
                  type="button"
                  onClick={() => void load()}
                >
                  {t("security.retry")}
                </Button>
              ) : step1Mode === "old_email" && !hasOldTicket ? (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  data-testid="rebind-send-old-code"
                  disabled={modalBusy || oldRemaining > 0}
                  type="button"
                  onClick={() => void sendOldCode()}
                >
                  {oldRemaining > 0
                    ? t("security.resendInSeconds", { count: oldRemaining })
                    : t("security.send")}
                </Button>
              ) : step1Mode !== "choose" ? (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  data-testid="rebind-verify-submit"
                  type="button"
                  disabled={
                    modalBusy ||
                    (step1Mode === "old_email" &&
                      (oldCodeExpired || oldEmailCode.length !== 6)) ||
                    (step1Mode === "totp" && totpCode.length !== 6) ||
                    (step1Mode === "password" && !password.trim())
                  }
                  onClick={() => void submitStep1()}
                >
                  {t("security.verifyContinue")}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button
                size="compact"
                variant="outline"
                className="h-9! rounded-sm!"
                disabled={modalBusy}
                type="button"
                onClick={close}
              >
                {t("common.cancel")}
              </Button>
              {step2Stage === "address" ? (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  data-testid="rebind-send-new-code"
                  type="button"
                  disabled={
                    modalBusy ||
                    !newEmailValid ||
                    isSameAsCurrent ||
                    newRemaining > 0
                  }
                  onClick={() => void sendNewCode()}
                >
                  {newRemaining > 0
                    ? t("security.resendInSeconds", { count: newRemaining })
                    : t("security.next")}
                </Button>
              ) : (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  data-testid="rebind-confirm-submit"
                  type="button"
                  disabled={!canEnterNewCode || newCode.length !== 6}
                  onClick={() => void confirmChange()}
                >
                  {t("security.rebindConfirm")}
                </Button>
              )}
            </>
          )}
        </footer>
      </Modal>
    </>
  );
}
