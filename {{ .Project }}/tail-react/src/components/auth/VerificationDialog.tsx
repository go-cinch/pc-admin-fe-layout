import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  subscribeVerification,
  type VerificationRequest,
} from "@/api/verificationPrompt";
import { browserID, type EmailTicket } from "@/api/onboarding";
import { apiRequest, ApiError, jsonRequest } from "@/api/client";
import { encryptedCredential } from "@/api/auth";
import { emailRetryDeadline } from "@/utils/emailTicket";
import { Modal } from "@/components/ui/modal";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import {
  ChevronDownIcon,
  CloseLineIcon,
  MailIcon,
  ShieldCheckIcon,
} from "@/icons";
import AuthMethodCard from "./AuthMethodCard";
import AuthVerificationCodeInput from "./AuthVerificationCodeInput";

export default function VerificationDialog() {
  const [request, setRequest] = useState<VerificationRequest | null>(null);
  useEffect(() => subscribeVerification(setRequest), []);
  return request && <Prompt request={request} />;
}
function Prompt({ request }: { request: VerificationRequest }) {
  const { t } = useTranslation();
  const [byEmail, setByEmail] = useState(!request.methods.totp),
    [ticket, setTicket] = useState<EmailTicket>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [error, setError] = useState("");
  const [until, setUntil] = useState(0),
    [now, setNow] = useState(Date.now);
  const title = t("security.stepUp");
  function apply(state: EmailTicket) {
    const now = Date.now();
    setNow(now);
    setUntil(emailRetryDeadline(state.server_time, state.retry_at, now));
    setTicket(
      state.verification_id &&
        (!state.expired_at || state.expired_at > state.server_time)
        ? state
        : undefined,
    );
  }
  useEffect(() => {
    if (!byEmail) return;
    const signal = new AbortController();
    setChecking(true);
    const params = new URLSearchParams({
      purpose: "sensitive",
      f: "email_code",
      browser_uuid: browserID(),
    });
    apiRequest<{
      server_time: number;
      email_code: Omit<EmailTicket, "server_time">;
    }>("/status?" + params, { signal: signal.signal })
      .then((state) => {
        if (!signal.signal.aborted)
          apply({ ...state.email_code, server_time: state.server_time });
      })
      .catch((err) => {
        if (!signal.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!signal.signal.aborted) setChecking(false);
      });
    return () => signal.abort();
  }, [byEmail]);
  useEffect(() => {
    if (until <= Date.now()) return;
    const clock = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(clock);
    }, 250);
    return () => clearInterval(clock);
  }, [until]);
  const address = request.methods.address ?? "";
  const at = address.lastIndexOf("@");
  const maskedAddress =
    at > 0 && !address.slice(0, at).includes("*")
      ? address.slice(0, Math.min(2, at)) + "***" + address.slice(at)
      : address;
  const confirmSend = byEmail && !ticket?.verification_id;
  const resendLabel =
    until > now
      ? t("security.resendInSeconds", {
          count: Math.ceil((until - now) / 1000),
        })
      : t("security.resend");
  async function send() {
    if (busy || checking || until > now) return;
    setBusy(true);
    setError("");
    try {
      apply(
        await jsonRequest<EmailTicket>("/email/sensitive-code", "POST", {
          browser_uuid: browserID(),
        }),
      );
      setCode("");
    } catch (err) {
      if (
        err instanceof ApiError &&
        typeof err.data.retry_at === "number" &&
        typeof err.data.server_time === "number"
      ) {
        apply({
          retry_at: err.data.retry_at,
          server_time: err.data.server_time,
        });
      }
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setBusy(false);
    }
  }

  function selectChannel(email: boolean) {
    setByEmail(email);
    setHelpOpen(false);
    setCode("");
    setError("");
  }
  return (
    <Modal
      isOpen
      onClose={() => {
        if (!busy) request.cancel();
      }}
      ariaLabel={title}
      className="mx-4 mt-24 mb-6 max-w-md self-start rounded-lg!"
      showCloseButton={false}
    >
      <form
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          if (confirmSend) return send();
          if (busy || !/^\d{6}$/.test(code)) return;
          setBusy(true);
          setError("");
          try {
            if (byEmail) {
              if (!ticket?.verification_id) return;
              const proof = await encryptedCredential("sensitive", {
                method: "email",
                browser_uuid: browserID(),
                verification_id: ticket.verification_id,
                verification_code: code,
              });
              await request.confirm({
                "X-Step-Up-Challenge": proof.challenge_id,
                "X-Step-Up-Credential": proof.credential,
              });
            } else await request.confirm({ "X-TOTP-Code": code });
          } catch (err) {
            setError(err instanceof Error ? err.message : t("errors.network"));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-4 pb-3">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            aria-label={t("common.close")}
            disabled={busy}
            className="grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
            onClick={request.cancel}
          >
            <CloseLineIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="px-6 pb-5">
          <div
            aria-hidden="true"
            className="mx-auto mt-2 mb-7 grid size-19 place-items-center rounded-full bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400"
          >
            <ShieldCheckIcon className="size-9" />
          </div>
          {confirmSend ? (
            <AuthMethodCard
              title={t("security.linkedEmail")}
              description={maskedAddress || t("security.sendToLinkedEmail")}
              icon={<MailIcon aria-hidden="true" className="size-5" />}
            />
          ) : (
            <div>
              <Label htmlFor="sensitive-code" className="mb-2.5">
                {t("security.code")}
              </Label>
              <AuthVerificationCodeInput
                id="sensitive-code"
                autoFocus
                disabled={busy}
                error={!!error}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setError("");
                }}
              />
              {byEmail && (
                <div className="mt-2 flex items-baseline justify-between gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <span>
                    {maskedAddress
                      ? t("security.sentToRecoveryEmail", {
                          email: maskedAddress,
                        })
                      : t("security.sentToLinkedEmail")}
                  </span>
                  <button
                    type="button"
                    aria-label={t("security.confirmSend")}
                    className="shrink-0 text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
                    disabled={busy || checking || until > now}
                    onClick={() => void send()}
                  >
                    {resendLabel}
                  </button>
                </div>
              )}
            </div>
          )}
          {helpOpen && (
            <div id="sensitive-methods" className="mt-4">
              <AuthMethodCard
                title={t("security.email")}
                description={
                  maskedAddress
                    ? t("security.sendToRecoveryEmail", {
                        email: maskedAddress,
                      })
                    : t("security.sendToLinkedEmail")
                }
                icon={<MailIcon aria-hidden="true" className="size-5" />}
                disabled={busy}
                onClick={() => selectChannel(true)}
              />
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="mt-3 text-sm text-error-600 dark:text-error-400"
            >
              {error}
            </p>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-700">
          {request.methods.totp &&
            request.methods.email &&
            (byEmail ? (
              <button
                type="button"
                disabled={busy}
                className="text-sm text-gray-500 hover:text-brand-500 disabled:opacity-50 dark:text-gray-400"
                onClick={() => selectChannel(false)}
              >
                {t("security.authenticator")}
              </button>
            ) : (
              <button
                type="button"
                data-testid="sensitive-help"
                aria-expanded={helpOpen}
                aria-controls="sensitive-methods"
                disabled={busy}
                className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-500 disabled:opacity-50 dark:text-gray-400"
                onClick={() => setHelpOpen((open) => !open)}
              >
                {t("security.cannotUseAuthenticator")}
                <ChevronDownIcon
                  aria-hidden="true"
                  className={`size-3.5 ${helpOpen ? "rotate-180" : ""}`}
                />
              </button>
            ))}
          <div className="ms-auto flex items-center gap-2">
            <Button
              className="h-9 rounded-sm!"
              data-testid="sensitive-cancel"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={request.cancel}
            >
              {t("common.cancel")}
            </Button>
            <Button
              aria-label={confirmSend ? t("security.confirmSend") : undefined}
              className="h-9 min-w-30 rounded-sm!"
              data-testid="sensitive-submit"
              disabled={
                busy ||
                (confirmSend ? checking || until > now : code.length !== 6)
              }
              type="submit"
            >
              {t(
                confirmSend
                  ? "security.confirmSend"
                  : "security.verifyContinue",
              )}
            </Button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
