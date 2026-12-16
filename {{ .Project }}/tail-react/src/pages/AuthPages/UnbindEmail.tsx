import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import {
  confirmEmailUnlinkApi,
  inspectEmailUnlinkApi,
  publicOptions,
  type EmailUnlinkInspectResult,
} from "@/api/onboarding";
import PageMeta from "@/components/common/PageMeta";
import Button from "@/components/ui/button/Button";
import { useTheme } from "@/context/ThemeContext";
import { AlertIcon, CheckLineIcon, InfoIcon } from "@/icons";
import AuthLayout from "./AuthPageLayout";
import {
  extractAndStripHashToken,
  syncRemoteEmailPageAppearance,
} from "./remoteAppearance";

type PageState = "active" | "done" | "loading" | "retry" | "unavailable";

interface UnlinkReceipt {
  account?: string;
  email?: string;
  status: "done" | "unavailable";
}

function readReceipt(): UnlinkReceipt | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = window.history.state?.emailUnlinkResult;
  if (!raw || typeof raw !== "object") return undefined;
  const candidate = raw as Partial<UnlinkReceipt>;
  if (candidate.status === "done" || candidate.status === "unavailable") {
    return candidate as UnlinkReceipt;
  }
  return undefined;
}

function apiErrorCode(err: unknown): string {
  return err instanceof ApiError && typeof err.data?.error_code === "string"
    ? err.data.error_code
    : "";
}

export default function UnbindEmail() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { setTheme, setThemeColor } = useTheme();

  const [state, setState] = useState<PageState>("loading");
  const [details, setDetails] = useState<EmailUnlinkInspectResult>();
  const [doneInfo, setDoneInfo] = useState<{
    account: string;
    email: string;
  }>();
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const tokenRef = useRef("");
  const aliveRef = useRef(true);

  const recordReceipt = useCallback((receipt: UnlinkReceipt) => {
    tokenRef.current = "";
    setState(receipt.status);
    if (receipt.status === "done" && receipt.account && receipt.email) {
      setDoneInfo({
        account: receipt.account,
        email: receipt.email,
      });
    }
    if (typeof window !== "undefined") {
      window.history.replaceState(
        { ...window.history.state, emailUnlinkResult: receipt },
        "",
      );
    }
  }, []);

  const inspect = useCallback(async () => {
    if (!tokenRef.current) {
      const receipt = readReceipt();
      if (receipt?.status === "done") {
        if (receipt.account && receipt.email) {
          setDoneInfo({
            account: receipt.account,
            email: receipt.email,
          });
        }
        setState("done");
        return;
      }
      setState("unavailable");
      return;
    }
    setLoadError("");
    setState("loading");
    try {
      const result = await inspectEmailUnlinkApi(tokenRef.current);
      if (!aliveRef.current) return;
      await syncRemoteEmailPageAppearance(
        result,
        setTheme,
        setThemeColor,
        () => aliveRef.current,
      );
      if (!aliveRef.current) return;
      setDetails(result);
      if (result.status === "active") {
        setState("active");
        return;
      }
      recordReceipt({ status: "unavailable" });
    } catch (error) {
      if (!aliveRef.current) return;
      setLoadError(
        error instanceof Error && error.message
          ? error.message
          : t("errors.network"),
      );
      setState("retry");
    }
  }, [recordReceipt, setTheme, setThemeColor, t]);

  useEffect(() => {
    aliveRef.current = true;
    const hashToken = extractAndStripHashToken(location.pathname);
    if (hashToken) tokenRef.current = hashToken;

    let cancelled = false;
    void (async () => {
      try {
        const opts = await publicOptions();
        if (cancelled || !aliveRef.current) return;
        if (!opts.email_enabled) {
          navigate("/auth/login", { replace: true });
          return;
        }
      } catch {
        // Proceed to inspect so transient errors can be retried.
      }
      if (!cancelled && aliveRef.current) {
        await inspect();
      }
    })();

    return () => {
      cancelled = true;
      aliveRef.current = false;
    };
  }, [inspect, location.key, location.pathname, navigate]);

  const submit = async () => {
    if (submitting || !tokenRef.current) return;
    setSubmitError("");
    setSubmitting(true);
    try {
      const res = await confirmEmailUnlinkApi(tokenRef.current);
      if (!aliveRef.current) return;
      if (res.already_confirmed) {
        recordReceipt({ status: "unavailable" });
        return;
      }
      recordReceipt({
        account: details?.account,
        email: details?.email,
        status: "done",
      });
    } catch (error) {
      if (!aliveRef.current) return;
      if (apiErrorCode(error) === "AUTH_UNLINK_INVALID") {
        recordReceipt({ status: "unavailable" });
        return;
      }
      setSubmitError(
        error instanceof Error && error.message
          ? error.message
          : t("errors.network"),
      );
    } finally {
      if (aliveRef.current) setSubmitting(false);
    }
  };

  const title = t("security.unlink");
  const accountInitial = (
    details?.account?.trim().charAt(0) || "?"
  ).toUpperCase();

  return (
    <>
      <PageMeta showSuffix title={`${title} | TailAdmin`} description={title} />
      <AuthLayout>
        <section
          aria-busy={state === "loading"}
          className="mx-auto flex w-full max-w-100 flex-1 flex-col justify-center"
        >
          {state === "loading" ? (
            <div className="space-y-4" data-testid="unbind-loading">
              <div className="space-y-2">
                <div className="h-7 w-48 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
                <div className="flex items-center justify-between">
                  <div className="h-8 w-36 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-5 w-20 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
                <div className="h-10 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-10 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
              <div className="h-11 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
            </div>
          ) : state === "active" && details ? (
            <div>
              <h1 className="mb-2 text-[28px] leading-tight font-semibold tracking-tight text-gray-900 dark:text-white">
                {t("security.unlink")}
              </h1>
              <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
                {t("security.unlinkSubtitle")}
              </p>

              <div
                className="mb-6 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
                data-testid="unbind-summary"
              >
                <div className="mb-3.5 flex items-center justify-between gap-3 border-b border-gray-200 pb-3 dark:border-gray-800">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="grid size-7.5 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-400"
                    >
                      {accountInitial}
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[11px] leading-tight text-gray-500 dark:text-gray-400">
                        {t("security.account")}
                      </span>
                      <span className="text-sm font-semibold wrap-anywhere text-gray-900 dark:text-white">
                        {details.account}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                    {t("security.unlinkActionBadge")}
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">
                    <span className="shrink-0 text-xs">
                      {t("security.recoverCurrentEmail")}
                    </span>
                    <span className="font-mono text-end font-medium wrap-anywhere text-gray-900 dark:text-white">
                      {details.email}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="-my-1 text-center text-xs leading-none text-gray-400"
                  >
                    ↓
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-[13px] dark:border-warning-500/30 dark:bg-warning-500/10">
                    <span className="shrink-0 text-xs font-medium text-warning-700 dark:text-warning-400">
                      {t("security.unlinkAfterLabel")}
                    </span>
                    <span className="text-end font-semibold text-gray-900 dark:text-white">
                      {t("security.unlinkAfterValue")}
                    </span>
                  </div>
                </div>
              </div>

              {submitError && (
                <div
                  className="mb-4 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 px-3 py-2.5 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400"
                  role="alert"
                >
                  <AlertIcon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>{submitError}</span>
                </div>
              )}

              <Button
                className="h-11 w-full rounded-lg!"
                data-testid="unbind-confirm"
                disabled={submitting}
                type="button"
                startIcon={
                  submitting ? (
                    <span
                      aria-hidden="true"
                      className="size-4 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
                    />
                  ) : undefined
                }
                onClick={() => void submit()}
              >
                {t("security.confirmUnlink")}
              </Button>

              <p className="mt-3.5 flex items-start gap-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                <InfoIcon
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0 opacity-85"
                />
                <span>{t("security.unlinkConsequence")}</span>
              </p>
            </div>
          ) : state === "done" ? (
            <div className="py-3 text-center" data-testid="unbind-done">
              <div
                aria-hidden="true"
                className="mx-auto mb-4.5 grid size-14 place-items-center rounded-full border border-success-200 bg-success-50 text-success-600 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400"
              >
                <CheckLineIcon className="size-6.5" />
              </div>
              <h1 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">
                {t("security.unlinkDone")}
              </h1>
              <p className="mb-5.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                {t("security.unlinkDoneSub")}
              </p>
              {doneInfo && (
                <div className="mb-5.5 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-start text-[13px] dark:border-gray-800 dark:bg-gray-900">
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500 dark:text-gray-400">
                      {t("security.account")}
                    </span>
                    <span className="font-mono font-medium wrap-anywhere text-gray-900 dark:text-white">
                      {doneInfo.account}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500 dark:text-gray-400">
                      {t("security.unlinkRemovedEmail")}
                    </span>
                    <span className="font-mono font-medium wrap-anywhere text-gray-900 dark:text-white">
                      {doneInfo.email}
                    </span>
                  </div>
                </div>
              )}
              <Button
                className="h-11 w-full rounded-lg!"
                data-testid="unbind-sign-in"
                type="button"
                onClick={() => navigate("/auth/login", { replace: true })}
              >
                {t("security.recoverSignIn")}
              </Button>
            </div>
          ) : (
            <div className="py-3 text-center" data-testid="unbind-unavailable">
              <div
                aria-hidden="true"
                className="mx-auto mb-4.5 grid size-14 place-items-center rounded-full border border-warning-200 bg-warning-50 text-warning-600 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400"
              >
                <AlertIcon className="size-6.5" />
              </div>
              <h1 className="mb-4 text-xl font-semibold text-gray-900 dark:text-white">
                {state === "retry"
                  ? loadError || t("errors.network")
                  : t("security.unlinkUnavailable")}
              </h1>
              <div className="mt-4.5 flex flex-col gap-2.5">
                {state === "retry" && (
                  <Button
                    className="h-11 w-full rounded-lg!"
                    data-testid="unbind-retry"
                    type="button"
                    variant="outline"
                    onClick={() => void inspect()}
                  >
                    {t("security.retryUnlink")}
                  </Button>
                )}
                <Button
                  className="h-11 w-full rounded-lg!"
                  data-testid="unbind-sign-in"
                  type="button"
                  onClick={() => navigate("/auth/login", { replace: true })}
                >
                  {t("security.recoverSignIn")}
                </Button>
              </div>
            </div>
          )}
        </section>
      </AuthLayout>
    </>
  );
}
