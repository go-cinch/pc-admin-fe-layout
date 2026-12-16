import { useEmailClock } from "@/hooks/useEmailClock";
import { emailRetryDeadline } from "@/utils/emailTicket";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import {
  loginVerification,
  refreshLoginCaptcha,
  verifyLoginCaptcha,
  type CaptchaPoint,
  type PointCaptchaChallenge,
} from "@/api/auth";
import { ApiError, acceptSession } from "@/api/client";
import {
  browserID,
  readEmailCode,
  sendEmailCode,
  type EmailTicket,
} from "@/api/onboarding";
import Label from "@/components/form/Label";
import GlobalLoading from "@/components/common/GlobalLoading";
import Button from "@/components/ui/button/Button";
import { useAuth } from "@/context/AuthContext";
import { consumeRegistrationLogin } from "@/utils/registrationLogin";
import AuthCodeLabel from "./AuthCodeLabel";
import AuthPasswordInput from "./AuthPasswordInput";
import AuthVerificationCodeInput from "./AuthVerificationCodeInput";
import {
  isVerificationCodeError,
  waitVerificationSuccessCue,
} from "./verificationCodeFeedback";
import LoginAccountInput from "./LoginAccountInput";
import SliderCaptcha from "./SliderCaptcha";
import PointCaptcha from "./PointCaptcha";
import MfaLogin from "./MfaLogin";

type Stage = "identifier" | "challenge" | "code";
export default function SignInForm() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const redirect = new URLSearchParams(search).get("redirect");
  const [registered, setRegistered] = useState(false);
  const [email, setEmail] = useState(false);
  const [editingIdentifier, setEditingIdentifier] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [stage, setStage] = useState<Stage>("identifier");
  const [captcha, setCaptcha] = useState<PointCaptchaChallenge>();
  const [ticket, setTicket] = useState<EmailTicket>();
  const [code, setCode] = useState("");
  const [mfa, setMfa] = useState("");
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [codeFailures, setCodeFailures] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);
  const [passwordRejected, setPasswordRejected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [entering, setEntering] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const now = useEmailClock(retryUntil, expiresAt);
  const expired = !!expiresAt && expiresAt <= now;
  const showCode = stage === "code" || (stage === "challenge" && !!ticket);
  const turn = useRef(0);
  const working = useRef(false);
  const initialized = useRef(false);
  const cueAbort = useRef<AbortController | null>(null);
  useEffect(() => () => cueAbort.current?.abort(), []);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const registration = consumeRegistrationLogin();
    if (registration) {
      setRegistered(true);
      setUsername(registration.username);
      setPassword(registration.password);
    }
  }, []);
  function remember(issued: EmailTicket) {
    const now = Date.now();
    setExpiresAt(
      issued.verification_id
        ? emailRetryDeadline(issued.server_time, issued.expired_at, now)
        : 0,
    );
    setRetryUntil(emailRetryDeadline(issued.server_time, issued.retry_at, now));
    if (
      issued.verification_id &&
      (!issued.expired_at || issued.expired_at > issued.server_time)
    ) {
      setTicket(issued);
      setStage("code");
    }
  }
  useEffect(() => {
    if (
      !email ||
      !username.trim() ||
      stage !== "identifier" ||
      editingIdentifier
    )
      return;
    let active = true;
    const timer = window.setTimeout(() => {
      readEmailCode("login", username)
        .then((state) => {
          if (active && !working.current) remember(state);
        })
        .catch(() => {});
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [email, username, stage, editingIdentifier]);

  function reset() {
    ++turn.current;
    setShowPassword(false);
    setRegistered(false);
    working.current = false;
    setBusy(false);
    setError("");
    setErrors({});
    setCodeFailures(0);
    setCodeVerified(false);
    setPasswordRejected(false);
    setCaptcha(undefined);
    setCode("");
    setTicket(undefined);
    setRetryUntil(0);
    setExpiresAt(0);
    setMfa("");
    setStage("identifier");
  }
  function fail(err: unknown) {
    if (
      email &&
      err instanceof ApiError &&
      typeof err.data.server_time === "number" &&
      typeof err.data.retry_at === "number"
    ) {
      const current = Date.now();
      setRetryUntil(
        emailRetryDeadline(err.data.server_time, err.data.retry_at, current),
      );
    }
    if (err instanceof ApiError && err.mfaTicket) {
      setMfa(err.mfaTicket);
      setCode("");
      return;
    }
    setError(err instanceof Error ? err.message : t("errors.network"));
    if (
      err instanceof ApiError &&
      err.data.error_code === "AUTH_LOGIN_FAILED"
    ) {
      setPassword("");
      setShowPassword(false);
      setPasswordRejected(true);
    }
    if (email && stage === "code" && isVerificationCodeError(err)) {
      setErrors({
        code: err instanceof Error ? err.message : t("errors.network"),
      });
      setCodeFailures((n) => n + 1);
      setError("");
    }
  }
  async function action(operation: (current: () => boolean) => Promise<void>) {
    if (working.current) return;
    const owner = ++turn.current;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await operation(() => owner === turn.current);
    } catch (err) {
      if (owner === turn.current) fail(err);
    } finally {
      if (owner === turn.current) {
        working.current = false;
        setBusy(false);
      }
    }
  }
  function beginChallenge() {
    setRegistered(false);
    const invalid: Record<string, string> = {};
    if (!username.trim()) invalid.username = t("validation.username");
    else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username.trim()))
      invalid.username = t("mail.recipientInvalid");
    if (!email && !password.trim()) invalid.password = t("validation.password");
    setErrors(invalid);
    if (Object.keys(invalid).length) return;
    void action(async (current) => {
      const verification = await loginVerification(username.trim());
      if (current()) {
        setCaptcha(
          verification.captcha_required ? verification.captcha : undefined,
        );
        setStage("challenge");
      }
    });
  }
  async function afterChallenge(proof: {
    slider_proof?: string;
    captcha_id?: string;
    captcha_points?: CaptchaPoint[];
  }) {
    if (stage !== "challenge") return;
    await action(async (current) => {
      try {
        if (email) {
          const issued = await sendEmailCode("login", {
            username: username.trim(),
            ...proof,
          });
          if (current()) {
            setCode("");
            remember(issued);
          }
        } else {
          setEntering(true);
          try {
            const home = await auth.login(
              {
                method: "password",
                username: username.trim(),
                password,
                ...proof,
              },
              redirect,
            );
            if (current()) navigate(home, { replace: true });
          } catch (err) {
            if (current()) setEntering(false);
            throw err;
          }
        }
      } finally {
        if (current())
          setStage((previous) =>
            previous === "challenge"
              ? email && ticket
                ? "code"
                : "identifier"
              : previous,
          );
      }
    });
  }
  function submit(pin = code) {
    if (stage === "identifier") {
      beginChallenge();
      return;
    }
    if (
      stage !== "code" ||
      !ticket?.verification_id ||
      (expiresAt > 0 && expiresAt <= Date.now())
    )
      return;
    if (!/^\d{6}$/.test(pin)) {
      setErrors({ code: t("security.codeRequired") });
      setCodeFailures((n) => n + 1);
      return;
    }
    void action(async (current) => {
      const home = await auth.login(
        {
          method: "email_code",
          username: username.trim(),
          browser_uuid: browserID(),
          verification_id: ticket.verification_id,
          verification_code: pin,
        },
        redirect,
      );
      if (!current()) return;
      setCodeVerified(true);
      const controller = new AbortController();
      cueAbort.current = controller;
      await waitVerificationSuccessCue(controller.signal);
      if (current() && !controller.signal.aborted)
        navigate(home, { replace: true });
    });
  }
  if (mfa)
    return (
      <>
        {entering && <GlobalLoading />}
        <MfaLogin
        ticket={mfa}
        username={username.trim()}
        password={email ? undefined : password}
        onCancel={() => {
          reset();
          setPassword("");
        }}
        onSuccess={async (session) => {
          setEntering(true);
          try {
            acceptSession(session);
            navigate(await auth.continueLogin(redirect), { replace: true });
          } catch (err) {
            setEntering(false);
            throw err;
          }
        }}
      />
      </>
    );
  return (
    <>
      {entering && <GlobalLoading />}
      <section
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center lg:pt-6"
      aria-labelledby="sign-in-heading"
    >
      <h1
        id="sign-in-heading"
        className="mb-8.5 text-3xl leading-[1.4] font-[650] tracking-tight text-gray-800 dark:text-white"
      >
        {t("auth.welcome")} 👋🏻
      </h1>
      {registered && (
        <p
          className="mb-6 rounded-lg bg-success-50 p-3 text-sm text-success-700 dark:bg-success-500/10 dark:text-success-300"
          role="status"
        >
          {t("auth.registrationSubmitted")}
        </p>
      )}
      <form
        noValidate
        className="grid gap-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {!showCode && (
          <>
            <div>
              <Label
                className="mb-2 leading-[1.375rem] font-normal"
                htmlFor="signin-username"
              >
                {t(
                  email
                    ? "security.email"
                    : auth.options?.email_enabled
                      ? "security.identifier"
                      : "auth.username",
                )}
              </Label>
              <LoginAccountInput
                disabled={busy}
                value={username}
                error={errors.username}
                onBlur={() => {
                  if (
                    email &&
                    username.trim() &&
                    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username.trim())
                  )
                    setErrors((current) => ({
                      ...current,
                      username: t("mail.recipientInvalid"),
                    }));
                }}
                placeholder={
                  email
                    ? "name@example.com"
                    : t(
                        auth.options?.email_enabled
                          ? "auth.identifierPlaceholder"
                          : "auth.usernamePlaceholder",
                      )
                }
                onChange={(v) => {
                  reset();
                  setEditingIdentifier(false);
                  setUsername(v);
                  setPassword("");
                }}
              />
            </div>
            {!email && (
              <div>
                <Label
                  className="mb-2 leading-[1.375rem] font-normal"
                  htmlFor="signin-password"
                >
                  {t("auth.password")}
                </Label>
                <AuthPasswordInput
                  disabled={busy}
                  id="signin-password"
                  name="password"
                  autoComplete="current-password"
                  placeholder={t("auth.passwordPlaceholder")}
                  value={password}
                  visible={showPassword}
                  toggleVisibility={() =>
                    setShowPassword((visible) => !visible)
                  }
                  error={!!errors.password || passwordRejected}
                  hint={errors.password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrors({});
                    setPasswordRejected(false);
                    setError("");
                    if (stage === "challenge") reset();
                  }}
                />
              </div>
            )}
          </>
        )}
        {showCode && (
          <div>
            <AuthCodeLabel
              account={username}
              inputID="email-code"
              disabled={busy}
              onChange={() => {
                reset();
                setEditingIdentifier(true);
              }}
            />
            <AuthVerificationCodeInput
              id="email-code"
              autoFocus
              disabled={expired || busy || codeVerified || stage === "challenge"}
              value={code}
              error={!!errors.code}
              success={codeVerified}
              animationAttempt={codeFailures}
              hiddenHint
              hint={errors.code}
              onChange={(next) => {
                setCode(next);
                setErrors({});
                setCodeFailures(0);
                setCodeVerified(false);
                setError("");
                if (next.length === 6) submit(next);
              }}
            />
          </div>
        )}
        {stage === "challenge" &&
          (captcha ? (
            <PointCaptcha
              autoOpen
              captcha={captcha}
              onChange={(points) => {
                if (points.length === captcha.target_count)
                  void afterChallenge({
                    captcha_id: captcha.captcha_id,
                    captcha_points: points,
                  });
              }}
              onRefresh={async () => {
                const owner = turn.current;
                const refreshed = await refreshLoginCaptcha(captcha.captcha_id);
                if (owner === turn.current) setCaptcha(refreshed);
              }}
              onVerify={async (points) => {
                const owner = turn.current;
                const response = await verifyLoginCaptcha(
                  username.trim(),
                  captcha.captcha_id,
                  points,
                );
                if (owner === turn.current && response.captcha)
                  setCaptcha(response.captcha);
                return response;
              }}
            />
          ) : (
            <SliderCaptcha
              purpose={email ? "email_login" : "login"}
              username={username}
              onVerified={(proof) => {
                if (proof) void afterChallenge({ slider_proof: proof });
              }}
            />
          ))}
        {stage === "code" && (
          <button
            className="-mt-2 h-8 justify-self-end text-sm text-brand-500 hover:text-brand-600 disabled:text-gray-400 dark:hover:text-brand-400"
            disabled={busy || retryUntil > now}
            type="button"
            onClick={() => {
              setCode("");
              beginChallenge();
            }}
          >
            {retryUntil > now
              ? t("security.resendInSeconds", {
                  count: Math.ceil((retryUntil - now) / 1000),
                })
              : t("security.resend")}
          </button>
        )}
        {email && stage === "code" && expired && (
          <p role="status" className="sr-only">
            {t("security.codeExpired")}
          </p>
        )}
        {stage !== "challenge" && (
          <Button
            size="sm"
            className="h-11 rounded-sm!"
            disabled={
              busy || (email && (showCode ? expired : retryUntil > now))
            }
            type="submit"
            startIcon={
              busy ? (
                <span
                  aria-hidden="true"
                  className="size-4 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
                />
              ) : undefined
            }
          >
            {email && !showCode && retryUntil > now
              ? t("security.resendInSeconds", {
                  count: Math.ceil((retryUntil - now) / 1000),
                })
              : t(
                  email
                    ? showCode
                      ? "security.continueCode"
                      : "security.send"
                    : "auth.signIn",
                )}
          </Button>
        )}
        {error && (
          <p
            role="alert"
            className="-mt-3 text-xs leading-5 wrap-anywhere text-error-600 dark:text-error-400"
          >
            {error}
          </p>
        )}
        {auth.options?.email_enabled && (
          <button
            className="-mt-2 h-8 w-full text-[0.8125rem] text-brand-500 hover:text-brand-600 disabled:opacity-50 dark:hover:text-brand-400"
            disabled={busy}
            type="button"
            onClick={() => {
              reset();
              setEditingIdentifier(false);
              setEmail(!email);
              setPassword("");
            }}
          >
            {t(email ? "security.passwordLogin" : "security.emailLogin")}
          </button>
        )}
      </form>
      {auth.options?.registration_enabled && stage === "identifier" && (
        <div className="mt-5 flex min-h-8 items-center justify-center gap-1 text-sm text-gray-800 dark:text-gray-200">
          {t("auth.noAccount")}
          <Link
            className="text-brand-500 hover:text-brand-600 dark:hover:text-brand-400"
            to={{ pathname: "/auth/register", search }}
          >
            {t("auth.signUp")}
          </Link>
        </div>
      )}
      </section>
    </>
  );
}
