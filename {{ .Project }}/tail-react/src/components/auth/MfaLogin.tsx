import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { jsonRequest, type LoginResult } from "@/api/client";
import Button from "@/components/ui/button/Button";
import { ChevronLeftIcon } from "@/icons";
import AuthCodeLabel from "./AuthCodeLabel";
import AuthVerificationCodeInput from "./AuthVerificationCodeInput";
import RecoveryDialog from "./RecoveryDialog";
import { waitVerificationSuccessCue } from "./verificationCodeFeedback";

interface Props {
  ticket: string;
  username: string;
  password?: string;
  onSuccess: (session: LoginResult) => Promise<void>;
  onCancel: () => void;
}
export default function MfaLogin({
  ticket,
  username,
  password,
  onSuccess,
  onCancel,
}: Props) {
  const { t } = useTranslation();
  const [code, setCode] = useState(""),
    [error, setError] = useState(""),
    [codeFailures, setCodeFailures] = useState(0),
    [verified, setVerified] = useState(false),
    [busy, setBusy] = useState(false),
    [recovery, setRecovery] = useState(false);
  const submitting = useRef(false);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);
  async function verify(pin: string) {
    if (submitting.current || verified) return;
    if (!/^\d{6}$/.test(pin)) {
      setError(t("security.codeRequired"));
      setCodeFailures((n) => n + 1);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const session = await jsonRequest<LoginResult>(
        "/pub/login",
        "POST",
        {},
        {
          auth: false,
          headers: { "X-MFA-Ticket": ticket, "X-TOTP-Code": pin },
        },
      );
      setVerified(true);
      const controller = new AbortController();
      cueAbort.current = controller;
      await waitVerificationSuccessCue(controller.signal);
      if (controller.signal.aborted) return;
      await onSuccess(session);
    } catch (err) {
      setVerified(false);
      setError(err instanceof Error ? err.message : t("errors.network"));
      setCodeFailures((n) => n + 1);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }
  return (
    <section
      data-testid="mfa-login-step"
      data-mode="totp"
      aria-labelledby="mfa-heading"
      className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center"
    >
      <button
        type="button"
        disabled={busy}
        className="mb-5.5 inline-flex h-8 w-fit items-center gap-0.5 text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
        onClick={onCancel}
      >
        <ChevronLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
        {t("security.backToLogin")}
      </button>
      <h1
        id="mfa-heading"
        className="mb-7.5 text-[1.625rem] leading-[1.4] font-semibold tracking-tight text-gray-800 dark:text-white"
      >
        {t("security.loginVerification")}
      </h1>
      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
      >
        <div>
          <AuthCodeLabel account={username} inputID="mfa-code" />
          <AuthVerificationCodeInput
            id="mfa-code"
            autoFocus
            disabled={busy || verified}
            error={!!error}
            success={verified}
            animationAttempt={codeFailures}
            hiddenHint
            hint={error}
            value={code}
            onChange={(pin) => {
              setCode(pin);
              setError("");
              setCodeFailures(0);
              if (pin.length === 6) void verify(pin);
            }}
          />
        </div>
        <Button
          className="h-11 rounded-sm!"
          type="submit"
          disabled={busy || verified}
          startIcon={
            busy || verified ? (
              <span
                aria-hidden="true"
                className="size-4 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
              />
            ) : undefined
          }
        >
          {t("security.verify")}
        </Button>
      </form>
      <button
        type="button"
        disabled={busy}
        aria-haspopup="dialog"
        className="mt-3 h-8 text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
        onClick={() => {
          setError("");
          setCodeFailures(0);
          setCode("");
          setRecovery(true);
        }}
      >
        {t("security.cannotUseAuthenticator")}
      </button>
      {recovery && (
        <RecoveryDialog
          login={{ ticket, username, primaryPassword: password }}
          close={() => setRecovery(false)}
          complete={onSuccess}
        />
      )}
    </section>
  );
}
