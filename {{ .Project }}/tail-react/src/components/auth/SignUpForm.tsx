import { register, usernameAvailability } from "@/api/auth";
import { ApiError } from "@/api/client";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { isValidUsername, isValidUserPassword } from "@/utils/userValidation";
import { stageRegistrationLogin } from "@/utils/registrationLogin";
import {
  RegistrationChallenge,
  type RegistrationCandidate,
} from "@/utils/registrationChallenge";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import AuthPasswordInput from "./AuthPasswordInput";
import PasswordStrength from "./PasswordStrength";
import SliderCaptcha from "./SliderCaptcha";

export default function SignUpForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [challenge] = useState(
    () =>
      new RegistrationChallenge(
        async (name) => (await usernameAvailability(name)).available,
      ),
  );
  const [pending, setPending] = useState<RegistrationCandidate>();
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  useEffect(() => () => challenge.reset(), [challenge]);

  function changeForm() {
    challenge.reset();
    busy.current = false;
    setLoading(false);
    setPending(undefined);
    setError("");
  }

  const checkUsername = async () => {
    const normalized = username.trim();
    const revision = challenge.revision;
    if (!isValidUsername(normalized)) {
      setFieldErrors((value) => ({
        ...value,
        username: t("validation.username"),
      }));
      return;
    }
    try {
      const available = await challenge.available(normalized);
      if (revision !== challenge.revision) return;
      setFieldErrors((value) => ({
        ...value,
        username: available ? "" : t("auth.usernameExists"),
      }));
    } catch (caught) {
      if (revision === challenge.revision)
        setError(
          caught instanceof Error ? caught.message : t("errors.network"),
        );
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || pending) return;
    setError("");
    const next: Record<string, string> = {};
    if (!isValidUsername(username.trim()))
      next.username = t("validation.username");
    if (!isValidUserPassword(password))
      next.password = t("validation.password");
    if (!confirmation || password !== confirmation)
      next.confirmation = t("validation.passwordMismatch");
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    const revision = challenge.revision;
    busy.current = true;
    setLoading(true);
    try {
      const result = await challenge.prepare(username, password);
      if (revision !== challenge.revision) return;
      if (result.status === "ready") setPending(result.candidate);
      if (result.status === "duplicate")
        setFieldErrors({ username: t("auth.usernameExists") });
    } catch (caught) {
      if (revision === challenge.revision)
        setError(
          caught instanceof Error ? caught.message : t("errors.network"),
        );
    } finally {
      if (revision === challenge.revision) {
        busy.current = false;
        setLoading(false);
      }
    }
  };

  const verified = async (candidate: RegistrationCandidate, proof: string) => {
    if (!proof || busy.current || !challenge.consume(candidate)) return;
    const revision = challenge.revision;
    busy.current = true;
    setPending(undefined);
    setLoading(true);
    try {
      await register(candidate.username, candidate.password, proof);
      if (revision !== challenge.revision) return;
      stageRegistrationLogin(candidate);
      navigate(
        { pathname: "/auth/login", search },
        { replace: true, state: { registered: true } },
      );
    } catch (caught) {
      if (revision !== challenge.revision) return;
      challenge.clearAvailability();
      if (
        caught instanceof ApiError &&
        caught.data.error_code === "AUTH_USERNAME_EXISTS"
      )
        setFieldErrors({ username: t("auth.usernameExists") });
      else
        setError(
          caught instanceof Error ? caught.message : t("errors.network"),
        );
    } finally {
      if (revision === challenge.revision) {
        busy.current = false;
        setLoading(false);
      }
    }
  };

  return (
    <div className="mx-auto no-scrollbar flex w-full max-w-md flex-1 flex-col justify-center overflow-y-auto py-8">
      <div className="mb-6">
        <h1 className="mb-2 text-title-sm font-semibold text-gray-800 sm:text-title-md dark:text-white/90">
          {t("auth.signUp")} <span aria-hidden="true">🚀</span>
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("auth.signUpDescription")}
        </p>
      </div>
      <form noValidate onSubmit={submit}>
        <div className="space-y-6">
          <div>
            <Label className="sr-only" htmlFor="signup-username">
              {t("auth.username")}
            </Label>
            <Input
              autoComplete="username"
              disabled={loading}
              error={Boolean(fieldErrors.username)}
              hint={fieldErrors.username}
              id="signup-username"
              name="username"
              placeholder={t("auth.usernamePlaceholder")}
              className="rounded-sm!"
              onBlur={() => void checkUsername()}
              onChange={(event) => {
                changeForm();
                setUsername(event.target.value);
                setFieldErrors((value) => ({
                  ...value,
                  username: "",
                }));
              }}
              value={username}
            />
          </div>
          <div>
            <Label className="sr-only" htmlFor="signup-password">
              {t("auth.password")}
            </Label>
            <AuthPasswordInput
              autoComplete="new-password"
              disabled={loading}
              error={Boolean(fieldErrors.password)}
              hint={fieldErrors.password}
              id="signup-password"
              name="password"
              placeholder={t("auth.passwordPlaceholder")}
              onBlur={() =>
                setFieldErrors((value) => ({
                  ...value,
                  password: isValidUserPassword(password)
                    ? ""
                    : t("validation.password"),
                }))
              }
              onChange={(event) => {
                changeForm();
                setPassword(event.target.value);
                setFieldErrors((value) => ({ ...value, password: "" }));
              }}
              toggleVisibility={() => setShowPassword((current) => !current)}
              value={password}
              visible={showPassword}
            />
            <PasswordStrength password={password} />
          </div>
          <div>
            <Label className="sr-only" htmlFor="signup-confirm-password">
              {t("auth.confirmPassword")}
            </Label>
            <AuthPasswordInput
              autoComplete="new-password"
              disabled={loading}
              error={Boolean(fieldErrors.confirmation)}
              hint={fieldErrors.confirmation}
              id="signup-confirm-password"
              name="confirmPassword"
              placeholder={t("auth.confirmPassword")}
              onBlur={() =>
                setFieldErrors((value) => ({
                  ...value,
                  confirmation:
                    password === confirmation
                      ? ""
                      : t("validation.passwordMismatch"),
                }))
              }
              onChange={(event) => {
                changeForm();
                setConfirmation(event.target.value);
                setFieldErrors((value) => ({ ...value, confirmation: "" }));
              }}
              toggleVisibility={() =>
                setShowConfirmation((current) => !current)
              }
              value={confirmation}
              visible={showConfirmation}
            />
          </div>
          {error && (
            <p
              className="rounded-lg bg-error-50 p-3 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-400"
              role="alert"
            >
              {error}
            </p>
          )}
          {pending ? (
            <SliderCaptcha
              onVerified={(proof) => void verified(pending, proof)}
              purpose="register"
              username={pending.username}
            />
          ) : (
            <Button
              className="h-11 w-full rounded-sm!"
              type="submit"
              disabled={loading}
            >
              {loading ? t("common.loading") : t("auth.signUp")}
            </Button>
          )}
          <p className="flex min-h-8 items-center justify-center gap-1 text-sm text-gray-500 dark:text-gray-400">
            {t("auth.hasAccount")}{" "}
            <Link
              className="text-brand-500 hover:text-brand-600"
              to={{ pathname: "/auth/login", search }}
            >
              {t("auth.signIn")}
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
