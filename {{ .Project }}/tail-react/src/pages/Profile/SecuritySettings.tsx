import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/context/AuthContext";
import {
  ApiError,
  apiRequest,
  jsonRequest,
  acceptSession,
} from "@/api/client";
import { encryptedCredential } from "@/api/auth";
import { useSelectedTimezone } from "@/utils/admin/timezone";
import { adminDate } from "@/utils/admin/model";
import { browserID, type EmailTicket } from "@/api/onboarding";
import { emailRetryDeadline } from "@/utils/emailTicket";
import { useEmailClock } from "@/hooks/useEmailClock";
import {
  notifyRequestFailure,
  notifyRequestSuccess,
} from "@/utils/admin/request-error";
import EmailChangeDialog from "@/components/auth/EmailChangeDialog";
import RecoveryDialog from "@/components/auth/RecoveryDialog";
import AuthMethodCard from "@/components/auth/AuthMethodCard";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import AuthVerificationCodeInput from "@/components/auth/AuthVerificationCodeInput";
import {
  isVerificationCodeError,
  waitVerificationSuccessCue,
} from "@/components/auth/verificationCodeFeedback";
import VerifyAccount from "@/pages/AuthPages/VerifyAccount";
import Button from "@/components/ui/button/Button";
import Label from "@/components/form/Label";
import Badge from "@/components/ui/badge/Badge";
import { Modal } from "@/components/ui/modal";
import {
  AlertIcon,
  ArrowRightLeftIcon,
  CloseLineIcon,
  InfoIcon,
  LockKeyholeIcon,
  MailIcon,
  ShieldCheckIcon,
  Unlink2Icon,
} from "@/icons";
import PasswordSettings from "./password-settings";

type DialogMode = "test" | "recover" | "unlink";

const actionClass =
  "inline-flex h-8 items-center justify-center rounded-md border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800";

function SecuritySection({
  actions,
  children,
  icon,
  open = false,
  status,
  summary,
  testID,
  title,
}: {
  actions?: ReactNode;
  children?: ReactNode;
  icon: ReactNode;
  open?: boolean;
  status?: ReactNode;
  summary?: ReactNode;
  testID?: string;
  title: string;
}) {
  return (
    <section className="px-4.5 py-5 sm:px-6.5 sm:py-6" data-testid={testID}>
      <div className="flex items-start gap-3 max-lg:flex-wrap">
        <span className="grid size-8.5 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
          {icon}
        </span>
        <div className="min-w-0 flex-1 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[0.9375rem] font-semibold">{title}</h3>
            {status}
          </div>
          {summary && (
            <div className="mt-1.75 space-y-1 text-[0.8125rem] wrap-anywhere text-gray-500 dark:text-gray-400">
              {summary}
            </div>
          )}
        </div>
        {actions && (
          <div className="ms-auto flex flex-wrap items-center justify-end gap-3">
            {actions}
          </div>
        )}
      </div>
      {children && (
        <div className="mt-5 sm:ms-11.5" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}

export default function SecuritySettings() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const timezone = useSelectedTimezone();
  const address = auth.user?.email || "";
  const at = address.lastIndexOf("@");
  const masked =
    at > 0 ? address.slice(0, Math.min(2, at)) + "***" + address.slice(at) : "";

  const [emailOpen, setEmailOpen] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailFormKey, setEmailFormKey] = useState(0);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFormKey, setPasswordFormKey] = useState(0);

  const [totpOpen, setTotpOpen] = useState(false);
  const [totpStarted, setTotpStarted] = useState(false);
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpCompleting, setTotpCompleting] = useState(false);
  const [totpStage, setTotpStage] = useState<"password" | "scan" | "recovery">(
    "password",
  );

  const [dialog, setDialog] = useState<DialogMode>();
  const [bound, setBound] = useState<boolean>();
  const [totpError, setTotpError] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeFailures, setCodeFailures] = useState(0);
  const [testVerified, setTestVerified] = useState(false);
  const [unlinkVerified, setUnlinkVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);

  const [method, setMethod] = useState<
    "choice" | "email" | "totp" | "password" | "enroll"
  >("choice");
  const [showPassword, setShowPassword] = useState(false);
  const [unlinkRevision, retryUnlink] = useState(0);
  const [unlink, setUnlink] = useState<{ email: boolean; fallback: string }>();
  const [unlinkCooldown, setUnlinkCooldown] = useState(0);
  const now = useEmailClock(unlinkCooldown, 0);

  const allowed = useCallback(
    (key: string) => !!auth.user?.permission.profile_actions?.includes(key),
    [auth.user?.permission.profile_actions],
  );
  const canBind =
    allowed("bind_email") && auth.options?.email_enabled && !address;
  const canChangeEmail = allowed("change_email");
  const canChangePassword =
    auth.canButton("admin:btn:account:profile:change-password") &&
    allowed("change_password");
  const canUnlink = [
    "unlink_by_email",
    "unlink_by_factor",
    "unlink_by_password",
  ].some(allowed);
  const frozenUntil =
    (auth.user?.securityFrozenUntil ?? 0) > Date.now()
      ? auth.user!.securityFrozenUntil!
      : 0;
  const frozenTooltip = frozenUntil
    ? t("security.securityFrozenHint", {
        time: adminDate(frozenUntil, timezone),
      })
    : "";
  const savingRecovery = totpStarted && totpStage === "recovery";

  useEffect(() => {
    if (address) {
      setEmailOpen(false);
    } else {
      setUnlinkCooldown(0);
    }
  }, [address]);

  const applyUnlinkCooldown = useCallback((state: EmailTicket) => {
    setUnlinkCooldown(
      emailRetryDeadline(state.server_time, state.retry_at, Date.now()),
    );
  }, []);

  const refreshAfterUnlink = useCallback(
    async (returnAfterUnlink?: string) => {
      const info = await auth.reloadUser();
      setRevision((n) => n + 1);
      setDialog(undefined);
      if (returnAfterUnlink && info.email_binding_required === true) {
        navigate(await auth.continueLogin(returnAfterUnlink), {
          replace: true,
        });
      }
    },
    [auth, navigate],
  );

  useEffect(() => {
    if (!auth.options?.totp_enabled) return;
    let active = true;
    setTotpError("");
    apiRequest<{ totp: { bound: boolean } }>("/info?f=totp")
      .then((result) => {
        if (active) setBound(result.totp.bound);
      })
      .catch((err) => {
        if (active) {
          setBound(undefined);
          setTotpError(err instanceof Error ? err.message : t("errors.network"));
        }
      });
    return () => {
      active = false;
    };
  }, [auth.options?.totp_enabled, revision, t]);

  useEffect(() => {
    if (dialog !== "unlink") return;
    let active = true;
    apiRequest<{
      server_time: number;
      methods: { email: boolean; fallback: string };
      email_code: Omit<EmailTicket, "server_time">;
    }>(
      "/status?" +
        new URLSearchParams({
          purpose: "email_unbind",
          f: "methods,email_code",
          browser_uuid: browserID(),
        }),
    )
      .then((result) => {
        if (!active) return;
        setUnlink(result.methods);
        applyUnlinkCooldown({
          ...result.email_code,
          server_time: result.server_time,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : t("errors.network"));
      });
    return () => {
      active = false;
    };
  }, [dialog, unlinkRevision, applyUnlinkCooldown, t]);

  useEffect(() => {
    if (searchParams.get("focus") !== "email") return;
    if (canBind) setEmailOpen(true);
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete("focus");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, canBind]);

  useEffect(() => {
    if (searchParams.get("recover") !== "totp" || bound === undefined) return;
    if (bound && allowed("recover_totp")) setDialog("recover");
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete("recover");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, bound, allowed]);

  const fallback =
    unlink?.fallback === "password"
      ? "password"
      : unlink?.fallback === "enroll"
        ? "enroll"
        : "totp";
  const canUseFallback = allowed(
    fallback === "password" ? "unlink_by_password" : "unlink_by_factor",
  );

  const openDialog = (
    next: DialogMode,
    initialMethod: "choice" | "email" | "totp" | "password" | "enroll" = "choice",
  ) => {
    setValue("");
    setError("");
    setCodeError("");
    setCodeFailures(0);
    setTestVerified(false);
    setUnlinkVerified(false);
    setMethod(initialMethod);
    setShowPassword(false);
    if (next === "unlink" && initialMethod === "choice") setUnlink(undefined);
    setDialog(next);
  };

  const closeDialog = () => {
    if (!busy) {
      setValue("");
      setError("");
      setCodeError("");
      setCodeFailures(0);
      setTestVerified(false);
      setUnlinkVerified(false);
      setDialog(undefined);
    }
  };

  const completeEmailBinding = async () => {
    await auth.reloadUser();
    setEmailOpen(false);
    setEmailFormKey((n) => n + 1);
    setRevision((n) => n + 1);
  };

  const completeTotpBinding = async () => {
    if (totpCompleting) return;
    setTotpCompleting(true);
    try {
      await auth.reloadUser();
      const next = await apiRequest<{ totp: { bound: boolean } }>("/info?f=totp");
      setBound(next.totp.bound);
      setTotpOpen(false);
      setTotpStarted(false);
      setTotpStage("password");
      setRevision((n) => n + 1);
    } catch (err) {
      notifyRequestFailure(
        err instanceof Error ? err.message : t("errors.network"),
      );
    } finally {
      setTotpCompleting(false);
    }
  };

  const dialogTitle = t(
    dialog === "test" ? "security.testFactor" : "security.unlink",
  );
  const unlinkHint = t(
    fallback === "password"
      ? "security.unlinkUsePassword"
      : fallback === "enroll"
        ? "security.unlinkEnrollHint"
        : "security.unlinkUseTotp",
  );
  const fallbackIcon =
    method === "password" ||
    (method === "choice" && fallback === "password") ? (
      <LockKeyholeIcon aria-hidden="true" className="size-5" />
    ) : (
      <ShieldCheckIcon aria-hidden="true" className="size-5" />
    );
  const switchUnlink = (next: typeof method) => {
    setMethod(next);
    setValue("");
    setError("");
    setCodeError("");
    setCodeFailures(0);
    setUnlinkVerified(false);
    setShowPassword(false);
  };
  const collapseLabel = t("security.collapse");
  const noSecuritySettings =
    Boolean(auth.options) &&
    !auth.options?.email_enabled &&
    !auth.options?.totp_enabled &&
    !canChangePassword;

  return (
    <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white text-gray-800 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90">
      <header className="px-4.5 pt-5.5 pb-4.5 sm:px-6.5">
        <h2 className="text-lg font-semibold">
          {t("pc.profile-center.security")}
        </h2>
      </header>
      {noSecuritySettings && (
        <p className="px-6.5 py-6 text-sm text-gray-500 dark:text-gray-400">
          {t("security.noSecuritySettings")}
        </p>
      )}
      {auth.options?.email_enabled && (
        <SecuritySection
          actions={
            canBind ? (
              <button
                aria-expanded={emailOpen}
                className={actionClass}
                disabled={emailBusy}
                type="button"
                onClick={() => setEmailOpen((open) => !open)}
              >
                {emailOpen ? collapseLabel : t("security.bindEmail")}
              </button>
            ) : address && frozenUntil && (canChangeEmail || canUnlink) ? (
              <>
                {canChangeEmail && (
                  <span
                    className="group relative inline-flex cursor-not-allowed"
                    data-testid="profile-change-email-frozen"
                    title={frozenTooltip}
                  >
                    <button
                      className={actionClass}
                      disabled
                      type="button"
                    >
                      <ArrowRightLeftIcon
                        aria-hidden="true"
                        className="me-1.5 size-4"
                      />
                      {t("security.rebind")}
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute end-0 bottom-full z-20 mb-2 hidden w-max max-w-64 rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-theme-md group-hover:block dark:bg-gray-800"
                    >
                      {frozenTooltip}
                    </span>
                  </span>
                )}
                {canUnlink && (
                  <span
                    className="group relative inline-flex cursor-not-allowed"
                    data-testid="profile-unlink-email-frozen"
                    title={frozenTooltip}
                  >
                    <button
                      className={actionClass}
                      disabled
                      type="button"
                    >
                      <Unlink2Icon
                        aria-hidden="true"
                        className="me-1.5 size-4"
                      />
                      {t("security.unlink")}
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute end-0 bottom-full z-20 mb-2 hidden w-max max-w-64 rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-theme-md group-hover:block dark:bg-gray-800"
                    >
                      {frozenTooltip}
                    </span>
                  </span>
                )}
              </>
            ) : address && (canChangeEmail || canUnlink) ? (
              <>
                {canChangeEmail && (
                  <EmailChangeDialog
                    actionClass={actionClass}
                    disabled={busy}
                    email={address}
                    masked={masked}
                    onComplete={async () => {
                      await auth.reloadUser();
                      setRevision((n) => n + 1);
                    }}
                  />
                )}
                {canUnlink && (
                  <button
                    className={actionClass}
                    disabled={busy}
                    type="button"
                    onClick={() => openDialog("unlink", "choice")}
                  >
                    <Unlink2Icon aria-hidden="true" className="me-1.5 size-4" />
                    {t("security.unlink")}
                  </button>
                )}
              </>
            ) : undefined
          }
          icon={<MailIcon aria-hidden="true" className="size-4.5" />}
          open={emailOpen && Boolean(canBind)}
          status={
            <Badge color={address ? "success" : "warning"} size="sm">
              {t(address ? "security.emailVerified" : "security.emailUnbound")}
            </Badge>
          }
          summary={
            address && (
              <>
                <p className="font-medium">{masked}</p>
                {auth.user?.email_verified_at && (
                  <p>
                    {t("security.boundAt", {
                      time: adminDate(auth.user.email_verified_at, timezone),
                    })}
                  </p>
                )}
              </>
            )
          }
          testID="profile-email"
          title={t("security.emailBinding")}
        >
          {canBind && (
            <VerifyAccount
              key={`${auth.user?.id}:${emailFormKey}`}
              kind="email"
              onComplete={completeEmailBinding}
              onCancel={() => {
                setEmailOpen(false);
                setEmailFormKey((n) => n + 1);
              }}
              onBusy={setEmailBusy}
            />
          )}
        </SecuritySection>
      )}
      {canChangePassword && (
        <SecuritySection
          actions={
            <button
              aria-expanded={passwordOpen}
              className={actionClass}
              disabled={passwordBusy}
              type="button"
              onClick={() => setPasswordOpen((open) => !open)}
            >
              {passwordOpen ? collapseLabel : t("security.changePassword")}
            </button>
          }
          icon={<LockKeyholeIcon aria-hidden="true" className="size-4.5" />}
          open={passwordOpen}
          title={t("security.changePassword")}
        >
          <>
            <p className="mb-5 flex w-fit max-w-full items-start gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-500/10 dark:text-warning-300">
              <AlertIcon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              {t("pc.profile-center.passwordNotice")}
            </p>
            <PasswordSettings
              key={passwordFormKey}
              onCancel={() => {
                setPasswordOpen(false);
                setPasswordFormKey((n) => n + 1);
              }}
              onBusy={setPasswordBusy}
            />
          </>
        </SecuritySection>
      )}
      {auth.options?.totp_enabled && (
        <SecuritySection
          actions={
            !totpError && bound === false && !savingRecovery && allowed("enroll_totp") ? (
              <button
                aria-expanded={totpOpen}
                className={actionClass}
                disabled={totpBusy}
                type="button"
                onClick={() => {
                  if (!totpOpen) setTotpStarted(true);
                  setTotpOpen((open) => !open);
                }}
              >
                {totpOpen ? collapseLabel : t("security.bindTotp")}
              </button>
            ) : bound && !totpError && !savingRecovery ? (
              <>
                {allowed("test_totp") && (
                  <button
                    className={actionClass}
                    data-testid="totp-test"
                    disabled={busy}
                    type="button"
                    onClick={() => openDialog("test")}
                  >
                    {t("security.testFactor")}
                  </button>
                )}
                {allowed("recover_totp") && (
                  <button
                    className={actionClass}
                    data-testid="totp-restart-recovery"
                    disabled={busy}
                    type="button"
                    onClick={() => openDialog("recover")}
                  >
                    {t("security.recover")}
                  </button>
                )}
              </>
            ) : undefined
          }
          icon={<ShieldCheckIcon aria-hidden="true" className="size-4.5" />}
          open={totpOpen && (bound === false || savingRecovery)}
          status={
            !totpError && (bound !== undefined || savingRecovery) && (
              <Badge
                color={bound || savingRecovery ? "success" : "warning"}
                size="sm"
              >
                {t(bound || savingRecovery ? "security.bound" : "security.notBound")}
              </Badge>
            )
          }
          summary={
            totpError ? (
              <div className="flex items-center gap-2" role="alert">
                <span className="text-error-600 dark:text-error-400">
                  {totpError}
                </span>
                <button
                  type="button"
                  className={actionClass}
                  onClick={() => {
                    setTotpError("");
                    setRevision((n) => n + 1);
                  }}
                >
                  {t("security.retry")}
                </button>
              </div>
            ) : bound === undefined ? (
              <span
                aria-label={t("common.loading")}
                className="block h-4 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                role="status"
              />
            ) : undefined
          }
          testID="profile-totp"
          title={t("security.authenticator")}
        >
          {totpStarted && allowed("enroll_totp") && (
            <VerifyAccount
              kind="totp"
              completing={totpCompleting}
              onComplete={completeTotpBinding}
              onCancel={() => {
                setTotpOpen(false);
                setTotpStarted(false);
                setTotpStage("password");
              }}
              onBusy={setTotpBusy}
              onStage={setTotpStage}
            />
          )}
        </SecuritySection>
      )}
      {dialog === "recover" && (
        <RecoveryDialog
          allowEmail={allowed("recover_totp_by_email")}
          close={() => setDialog(undefined)}
          complete={async (result) => {
            acceptSession(result);
            setDialog(undefined);
            navigate(await auth.continueLogin("/profile?tab=security"), {
              replace: true,
            });
          }}
        />
      )}
      <Modal
        ariaLabel={dialogTitle}
        className={`mx-4 mt-24 mb-6 self-start overflow-hidden rounded-lg! ${dialog === "test" ? "max-w-md" : "max-w-123"}`}
        isOpen={dialog === "test" || dialog === "unlink"}
        onClose={closeDialog}
        showCloseButton={false}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
          <h2 className="flex items-center gap-3 text-lg font-semibold text-gray-800 dark:text-white">
            {dialog === "unlink" && (
              <span
                aria-hidden="true"
                className="grid size-9.5 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400"
              >
                <Unlink2Icon aria-hidden="true" className="size-5" />
              </span>
            )}
            {dialogTitle}
          </h2>
          <button
            aria-label={t("common.close")}
            className="grid size-8 shrink-0 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
            disabled={busy}
            onClick={closeDialog}
            type="button"
          >
            <CloseLineIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        {(dialog === "test" || dialog === "unlink") && (
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (dialog === "test" && testVerified) {
                closeDialog();
                return;
              }
              if (
                busy ||
                (dialog === "unlink" &&
                  (!unlink || method === "choice" || method === "enroll"))
              )
                return;
              if (method === "password" && !value.trim()) {
                setError(t("validation.currentPassword"));
                return;
              }
              if (
                (dialog === "test" || method === "totp") &&
                !/^\d{6}$/.test(value)
              ) {
                setError("");
                setCodeError(t("security.codeRequired"));
                setCodeFailures((n) => n + 1);
                return;
              }
              if (
                dialog === "unlink" &&
                method === "email" &&
                unlinkCooldown > now
              )
                return;
              setBusy(true);
              setError("");
              setCodeError("");
              try {
                if (dialog === "test") {
                  const response = await jsonRequest<{ verified: boolean }>(
                    "/totp/test",
                    "POST",
                    { verification_code: value },
                  );
                  if (!response.verified) {
                    setCodeError(t("security.invalidCode"));
                    setCodeFailures((n) => n + 1);
                    return;
                  }
                  setCodeFailures(0);
                  setTestVerified(true);
                } else if (method === "email") {
                  const result = await jsonRequest<EmailTicket>(
                    "/email/unbind/request",
                    "POST",
                    { browser_uuid: browserID() },
                  );
                  applyUnlinkCooldown(result);
                  setDialog(undefined);
                  notifyRequestSuccess(t("security.unlinkSent"));
                } else {
                  if (method === "password")
                    await jsonRequest(
                      "/email/unbind",
                      "POST",
                      await encryptedCredential("email_unbind", {
                        password: value,
                      }),
                    );
                  else {
                    await jsonRequest(
                      "/email/unbind",
                      "POST",
                      {},
                      { headers: { "X-TOTP-Code": value } },
                    );
                    setUnlinkVerified(true);
                    const controller = new AbortController();
                    cueAbort.current = controller;
                    await waitVerificationSuccessCue(controller.signal);
                    if (controller.signal.aborted) return;
                  }
                  notifyRequestSuccess(t("security.unlinked"));
                  await refreshAfterUnlink(
                    location.pathname + location.search + location.hash,
                  );
                }
                if (dialog !== "test") setValue("");
              } catch (err) {
                if (
                  dialog === "unlink" &&
                  method === "email" &&
                  err instanceof ApiError &&
                  typeof err.data.server_time === "number" &&
                  typeof err.data.retry_at === "number"
                ) {
                  setUnlinkCooldown(
                    emailRetryDeadline(
                      err.data.server_time,
                      err.data.retry_at,
                      Date.now(),
                    ),
                  );
                }
                const message =
                  err instanceof Error ? err.message : t("errors.network");
                if (
                  (dialog === "test" || method === "totp") &&
                  isVerificationCodeError(err)
                ) {
                  setCodeError(message);
                  setCodeFailures((n) => n + 1);
                } else {
                  setError(message);
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="grid gap-4 px-6 pb-5.5">
              {dialog === "test" && (
                <div
                  aria-hidden="true"
                  className={`mx-auto mt-2 mb-3 grid size-19 place-items-center rounded-full transition-colors ${
                    testVerified
                      ? "bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400"
                      : "bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400"
                  }`}
                >
                  <ShieldCheckIcon className="size-9" />
                </div>
              )}
              {dialog === "unlink" &&
                (!unlink ? (
                  <AuthMethodCard
                    description={masked}
                    icon={<MailIcon aria-hidden="true" className="size-5" />}
                    title={t("security.unlinkRecipient")}
                  />
                ) : method === "choice" ? (
                  <div className="grid gap-2.5">
                    <p className="text-[13px] text-gray-500 dark:text-gray-400">
                      {t("security.unlinkChooseMethod")}
                    </p>
                    {allowed("unlink_by_email") && (
                      <AuthMethodCard
                        description={t("security.unlinkEmailRecipient", {
                          email: masked,
                        })}
                        disabled={!unlink.email}
                        icon={<MailIcon aria-hidden="true" className="size-5" />}
                        onClick={() => switchUnlink("email")}
                        title={t("security.unlinkByEmail")}
                      />
                    )}
                    {canUseFallback && (
                      <AuthMethodCard
                        description={unlinkHint}
                        icon={fallbackIcon}
                        onClick={() => switchUnlink(fallback)}
                        title={t("security.cannotReceiveEmail")}
                      />
                    )}
                  </div>
                ) : method === "email" ? (
                  <>
                    <AuthMethodCard
                      description={t("security.unlinkEmailRecipient", {
                        email: masked,
                      })}
                      icon={<MailIcon aria-hidden="true" className="size-5" />}
                      title={t("security.unlinkByEmail")}
                    />
                    <p className="flex items-start gap-2 text-[13px] leading-5 text-gray-500 dark:text-gray-400">
                      <InfoIcon
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0"
                      />
                      <span>{t("security.unlinkMailHint")}</span>
                    </p>
                  </>
                ) : method === "enroll" ? (
                  <p
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2.5 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-500/10 dark:text-warning-300"
                  >
                    <AlertIcon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>{unlinkHint}</span>
                  </p>
                ) : (
                  <AuthMethodCard
                    description={t("security.unlinkEffect", { email: masked })}
                    icon={fallbackIcon}
                    title={t(
                      method === "password"
                        ? "security.unlinkVerifyPassword"
                        : "security.unlinkVerifyTotp",
                    )}
                  />
                ))}
              {dialog === "unlink" && method === "password" && (
                <div>
                  <Label htmlFor="unlink-proof">
                    {t("security.currentPassword")}
                  </Label>
                  <AuthPasswordInput
                    autoComplete="current-password"
                    autoFocus
                    disabled={busy}
                    error={!!error}
                    id="unlink-proof"
                    onChange={(e) => {
                      setValue(e.target.value);
                      setError("");
                    }}
                    toggleVisibility={() =>
                      setShowPassword((visible) => !visible)
                    }
                    value={value}
                    visible={showPassword}
                  />
                </div>
              )}
              {(dialog === "test" || method === "totp") && (
                <div>
                  <Label htmlFor="unlink-proof">{t("security.code")}</Label>
                  <AuthVerificationCodeInput
                    autoFocus
                    disabled={
                      busy ||
                      (dialog === "test" && testVerified) ||
                      (dialog === "unlink" && method === "totp" && unlinkVerified)
                    }
                    error={!!codeError}
                    success={
                      (dialog === "test" && testVerified) ||
                      (dialog === "unlink" && method === "totp" && unlinkVerified)
                    }
                    animationAttempt={codeFailures}
                    hiddenHint
                    hint={codeError}
                    id="unlink-proof"
                    onChange={(code) => {
                      setValue(code);
                      setError("");
                      setCodeError("");
                      setCodeFailures(0);
                      setTestVerified(false);
                      setUnlinkVerified(false);
                    }}
                    value={value}
                  />
                </div>
              )}
              {dialog === "test" && testVerified && (
                <p role="status" className="sr-only">
                  {t("security.verified")}
                </p>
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
              {!(dialog === "test" && testVerified) && (
                <Button
                  size="compact"
                  variant="outline"
                  className="h-9! rounded-sm!"
                  disabled={busy}
                  onClick={
                    dialog === "unlink" && method !== "choice"
                      ? () => switchUnlink("choice")
                      : closeDialog
                  }
                  type="button"
                >
                  {t(
                    dialog === "unlink" && method !== "choice"
                      ? "security.unlinkBack"
                      : "common.cancel",
                  )}
                </Button>
              )}
              {dialog === "unlink" && !unlink && error && (
                <Button
                  size="compact"
                  className="h-9! rounded-sm!"
                  type="button"
                  onClick={() => {
                    setError("");
                    retryUnlink((count) => count + 1);
                  }}
                >
                  {t("security.retry")}
                </Button>
              )}
              {(dialog === "test" ||
                (unlink &&
                  (method === "email" ||
                    method === "password" ||
                    method === "totp"))) && (
                <Button
                  size="compact"
                  variant={
                    dialog === "unlink" &&
                    (method === "password" || method === "totp")
                      ? "danger"
                      : "primary"
                  }
                  className="h-9! rounded-sm!"
                  disabled={
                    busy ||
                    (dialog === "unlink" &&
                      method === "email" &&
                      (!unlink?.email || unlinkCooldown > now))
                  }
                  type="submit"
                >
                  {dialog === "test"
                    ? t(testVerified ? "security.done" : "security.verify")
                    : method === "email"
                      ? unlinkCooldown > now
                        ? t("security.resendInSeconds", {
                            count: Math.ceil((unlinkCooldown - now) / 1000),
                          })
                        : t("security.unlinkSendMail")
                      : t("security.confirmUnlink")}
                </Button>
              )}
            </footer>
          </form>
        )}
      </Modal>
    </div>
  );
}
