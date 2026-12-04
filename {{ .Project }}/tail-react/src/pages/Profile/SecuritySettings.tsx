import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, jsonRequest, acceptSession } from "@/api/client";
import { encryptedCredential } from "@/api/auth";
import { useSelectedTimezone } from "@/utils/admin/timezone";
import { adminDate } from "@/utils/admin/model";
import { readEmailCode, browserID } from "@/api/onboarding";
import RecoveryDialog from "@/components/auth/RecoveryDialog";
import AuthMethodCard from "@/components/auth/AuthMethodCard";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import AuthVerificationCodeInput from "@/components/auth/AuthVerificationCodeInput";
import VerifyAccount from "@/pages/AuthPages/VerifyAccount";
import Button from "@/components/ui/button/Button";
import Label from "@/components/form/Label";
import Badge from "@/components/ui/badge/Badge";
import { Modal } from "@/components/ui/modal";
import {
  AlertIcon,
  CloseLineIcon,
  LockKeyholeIcon,
  MailIcon,
  ShieldCheckIcon,
  Unlink2Icon,
} from "@/icons";
import PasswordSettings from "./password-settings";

type Mode = "email" | "totp" | "password" | "test" | "recover" | "unlink";

const actionClass =
  "inline-flex h-8 items-center justify-center rounded-md border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800";

function SecuritySection({
  actions,
  children,
  icon,
  status,
  summary,
  testID,
  title,
}: {
  actions?: ReactNode;
  children?: ReactNode;
  icon: ReactNode;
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
      {children && <div className="mt-5 sm:ms-11.5">{children}</div>}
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
  const [mode, setMode] = useState<Mode>();
  const [bound, setBound] = useState<boolean>();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [inlineBusy, setInlineBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [method, setMethod] = useState<
    "choice" | "email" | "totp" | "password" | "enroll"
  >("choice");
  const [showPassword, setShowPassword] = useState(false);
  const [unlinkRevision, retryUnlink] = useState(0);
  const [unlink, setUnlink] = useState<{ email: boolean; fallback: string }>();
  const allowed = (key: string) =>
    !!auth.user?.permission.profile_actions?.includes(key);
  useEffect(() => {
    if (!auth.options?.totp_enabled) return;
    let active = true;
    apiRequest<{ totp: { bound: boolean } }>("/info?f=totp")
      .then((result) => {
        if (active) setBound(result.totp.bound);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [auth.options?.totp_enabled, revision]);
  useEffect(() => {
    if (mode !== "unlink") return;
    let active = true;
    apiRequest<{ methods: { email: boolean; fallback: string } }>(
      "/status?" +
        new URLSearchParams({
          purpose: "email_unbind",
          f: "methods,email_code",
          browser_uuid: browserID(),
        }),
    )
      .then(({ methods }) => {
        if (active) setUnlink(methods);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [mode, unlinkRevision]);
  const canBind =
    allowed("bind_email") && auth.options?.email_enabled && !address;
  useEffect(() => {
    if (!canBind) return;
    let active = true;
    readEmailCode("bind").catch((err) => {
      if (active) setError(err instanceof Error ? err.message : "");
    });
    return () => {
      active = false;
    };
  }, [canBind]);
  useEffect(() => {
    if (searchParams.get("focus") !== "email") return;
    if (canBind) {
      setMode("email");
      setValue("");
      setError("");
    }
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete("focus");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, canBind]);
  const open = (next: Mode) => {
    if (inlineBusy) return;
    setValue("");
    setError("");
    setNotice("");
    setUnlink(undefined);
    setMethod("choice");
    setShowPassword(false);
    setMode(next);
  };
  const close = () => {
    if (!busy) {
      setValue("");
      setMode(undefined);
    }
  };
  const refresh = async (returnAfterUnlink?: string) => {
    const info = await auth.reloadUser();
    setRevision((n) => n + 1);
    setMode(undefined);
    if (returnAfterUnlink && info.email_binding_required === true) {
      navigate(await auth.continueLogin(returnAfterUnlink), { replace: true });
    }
  };
  const emailOpen = mode === "email";
  const passwordOpen = mode === "password";
  const totpOpen = mode === "totp";
  const canChangePassword = allowed("change_password");
  const canUnlink = [
    "unlink_by_email",
    "unlink_by_factor",
    "unlink_by_password",
  ].some(allowed);
  const dialogTitle = t(
    mode === "test" ? "security.testFactor" : "security.unlink",
  );
  const fallback =
    unlink?.fallback === "password"
      ? "password"
      : unlink?.fallback === "enroll"
        ? "enroll"
        : "totp";
  const canUseFallback = allowed(
    fallback === "password" ? "unlink_by_password" : "unlink_by_factor",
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
    setShowPassword(false);
  };
  const collapseLabel = t("security.collapse");
  const toggle = (kind: "email" | "password" | "totp", expanded: boolean) =>
    expanded ? close() : open(kind);

  return (
    <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white text-gray-800 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90">
      <header className="px-4.5 pt-5.5 pb-4.5 sm:px-6.5">
        <h2 className="text-lg font-semibold">
          {t("pc.profile-center.security")}
        </h2>
      </header>
      {error && !mode && (
        <p
          className="px-6.5 py-3 text-sm text-error-600 dark:text-error-400"
          role="alert"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="px-6.5 py-3 text-sm text-success-600">
          {notice}
        </p>
      )}
      {auth.options?.email_enabled && (
        <SecuritySection
          actions={
            canBind ? (
              <button
                aria-expanded={emailOpen}
                className={actionClass}
                disabled={inlineBusy}
                type="button"
                onClick={() => toggle("email", emailOpen)}
              >
                {emailOpen ? collapseLabel : t("security.bindEmail")}
              </button>
            ) : address && canUnlink ? (
              <button
                className={actionClass}
                disabled={inlineBusy}
                type="button"
                onClick={() => open("unlink")}
              >
                <Unlink2Icon aria-hidden="true" className="me-1.5 size-4" />
                {t("security.unlink")}
              </button>
            ) : undefined
          }
          icon={<MailIcon aria-hidden="true" className="size-4.5" />}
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
          {emailOpen && (
            <VerifyAccount
              kind="email"
              onComplete={refresh}
              onCancel={close}
              onBusy={setInlineBusy}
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
              disabled={inlineBusy}
              type="button"
              onClick={() => toggle("password", passwordOpen)}
            >
              {passwordOpen ? collapseLabel : t("security.changePassword")}
            </button>
          }
          icon={<LockKeyholeIcon aria-hidden="true" className="size-4.5" />}
          title={t("security.changePassword")}
        >
          {passwordOpen && (
            <>
              <p className="mb-5 flex w-fit max-w-full items-start gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-500/10 dark:text-warning-300">
                <AlertIcon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                {t("pc.profile-center.passwordNotice")}
              </p>
              <PasswordSettings onCancel={close} onBusy={setInlineBusy} />
            </>
          )}
        </SecuritySection>
      )}
      {auth.options?.totp_enabled && (
        <SecuritySection
          actions={
            bound === false && allowed("enroll_totp") ? (
              <button
                aria-expanded={totpOpen}
                className={actionClass}
                disabled={inlineBusy}
                type="button"
                onClick={() => toggle("totp", totpOpen)}
              >
                {totpOpen ? collapseLabel : t("security.bindTotp")}
              </button>
            ) : bound ? (
              <>
                {allowed("test_totp") && (
                  <button
                    className={actionClass}
                    data-testid="totp-test"
                    disabled={inlineBusy}
                    type="button"
                    onClick={() => open("test")}
                  >
                    {t("security.testFactor")}
                  </button>
                )}
                {allowed("recover_totp") && (
                  <button
                    className={actionClass}
                    data-testid="totp-restart-recovery"
                    disabled={inlineBusy}
                    type="button"
                    onClick={() => open("recover")}
                  >
                    {t("security.recover")}
                  </button>
                )}
              </>
            ) : undefined
          }
          icon={<ShieldCheckIcon aria-hidden="true" className="size-4.5" />}
          status={
            bound !== undefined && (
              <Badge color={bound ? "success" : "warning"} size="sm">
                {t(bound ? "security.bound" : "security.notBound")}
              </Badge>
            )
          }
          summary={
            bound === undefined && (
              <span
                aria-label={t("common.loading")}
                className="block h-4 w-28 animate-pulse rounded bg-gray-100 motion-reduce:animate-none dark:bg-gray-800"
                role="status"
              />
            )
          }
          testID="profile-totp"
          title={t("security.authenticator")}
        >
          {totpOpen && (
            <VerifyAccount
              kind="totp"
              onComplete={refresh}
              onCancel={close}
              onBusy={setInlineBusy}
            />
          )}
        </SecuritySection>
      )}
      {mode === "recover" && (
        <RecoveryDialog
          allowEmail={allowed("recover_totp_by_email")}
          close={() => setMode(undefined)}
          complete={async (result) => {
            acceptSession(result);
            setMode(undefined);
            navigate(await auth.continueLogin("/profile?tab=security"), {
              replace: true,
            });
          }}
        />
      )}
      <Modal
        ariaLabel={dialogTitle}
        className="mx-4 mt-24 mb-6 max-w-123 self-start rounded-lg! p-6"
        isOpen={mode === "test" || mode === "unlink"}
        onClose={close}
        showCloseButton={false}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-3 text-lg font-semibold">
            {mode === "unlink" && (
              <span className="grid size-9.5 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
                <Unlink2Icon aria-hidden="true" className="size-5" />
              </span>
            )}
            {dialogTitle}
          </h2>
          <button
            aria-label={t("common.close")}
            className="grid size-8 shrink-0 place-items-center rounded-md text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800"
            disabled={busy}
            onClick={close}
            type="button"
          >
            <CloseLineIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        {(mode === "test" || mode === "unlink") && (
          <form
            className="grid gap-4"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                busy ||
                (mode === "unlink" &&
                  (!unlink || method === "choice" || method === "enroll"))
              )
                return;
              if (method === "password" && !value.trim()) {
                setError(t("validation.currentPassword"));
                return;
              }
              if (
                (mode === "test" || method === "totp") &&
                value.length !== 6
              ) {
                setError(t("security.codeRequired"));
                return;
              }
              setBusy(true);
              setError("");
              setNotice("");
              try {
                if (mode === "test") {
                  const response = await jsonRequest<{ verified: boolean }>(
                    "/totp/test",
                    "POST",
                    { verification_code: value },
                  );
                  if (!response.verified)
                    throw new Error(t("security.invalidCode"));
                  setNotice(t("security.verified"));
                  setMode(undefined);
                } else if (method === "email") {
                  await jsonRequest("/email/unbind/request", "POST", {
                    browser_uuid: browserID(),
                  });
                  setNotice(t("security.unlinkSent"));
                  setMode(undefined);
                } else {
                  if (method === "password")
                    await jsonRequest(
                      "/email/unbind",
                      "POST",
                      await encryptedCredential("email_unbind", {
                        password: value,
                      }),
                    );
                  else
                    await jsonRequest(
                      "/email/unbind",
                      "POST",
                      {},
                      { headers: { "X-TOTP-Code": value } },
                    );
                  await refresh(
                    location.pathname + location.search + location.hash,
                  );
                }
                setValue("");
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : t("errors.network"),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {mode === "unlink" &&
              (!unlink ? (
                <AuthMethodCard
                  description={masked}
                  icon={<MailIcon aria-hidden="true" className="size-5" />}
                  title={t("security.unlinkRecipient")}
                />
              ) : method === "choice" ? (
                <div className="grid gap-2.5">
                  <p className="text-sm text-gray-500 dark:text-gray-400">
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
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t("security.unlinkMailHint")}
                  </p>
                </>
              ) : method === "enroll" ? (
                <p
                  role="status"
                  className="text-sm text-warning-700 dark:text-warning-400"
                >
                  {unlinkHint}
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
            {mode === "unlink" && method === "password" && (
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
            {(mode === "test" || method === "totp") && (
              <div>
                <Label htmlFor="unlink-proof">{t("security.code")}</Label>
                <AuthVerificationCodeInput
                  autoFocus
                  disabled={busy}
                  error={!!error}
                  id="unlink-proof"
                  onChange={(code) => {
                    setValue(code);
                    setError("");
                  }}
                  value={value}
                />
              </div>
            )}
            {error && (
              <p
                role="alert"
                className="text-sm text-error-600 dark:text-error-400"
              >
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                className={actionClass}
                disabled={busy}
                onClick={
                  mode === "unlink" && method !== "choice"
                    ? () => switchUnlink("choice")
                    : close
                }
                type="button"
              >
                {t(
                  mode === "unlink" && method !== "choice"
                    ? "security.unlinkBack"
                    : "common.cancel",
                )}
              </button>
              {mode === "unlink" && !unlink && error && (
                <Button
                  className="h-8 rounded-md!"
                  type="button"
                  onClick={() => {
                    setError("");
                    retryUnlink((count) => count + 1);
                  }}
                >
                  {t("security.retry")}
                </Button>
              )}
              {(mode === "test" ||
                (unlink &&
                  (method === "email" ||
                    method === "password" ||
                    method === "totp"))) && (
                <Button
                  className="h-8 rounded-md!"
                  disabled={
                    busy ||
                    (mode === "unlink" && method === "email" && !unlink?.email)
                  }
                  type="submit"
                >
                  {t(
                    mode === "test"
                      ? "security.verify"
                      : method === "email"
                        ? "security.unlinkSendMail"
                        : "security.confirmUnlink",
                  )}
                </Button>
              )}
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
