import { skipStep } from "@/api/onboarding";
import { resetPassword } from "@/api/auth";
import { ApiError } from "@/api/client";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import PasswordStrength from "@/components/auth/PasswordStrength";
import PageMeta from "@/components/common/PageMeta";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { useAuth } from "@/context/AuthContext";
import { isValidUserPassword } from "@/utils/userValidation";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import AuthLayout from "./AuthPageLayout";

export default function ResetPassword() {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const advance = async () =>
    navigate(await auth.continueLogin(params.get("redirect")), {
      replace: true,
    });
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!isValidUserPassword(password))
      next.password = t("validation.password");
    if (password !== confirmation)
      next.confirmation = t("validation.passwordMismatch");
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    setError("");
    try {
      await resetPassword(password);
      await advance();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : t("errors.network"),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageMeta
        title={`${t("auth.resetPassword")} | TailAdmin`}
        description={t("auth.resetDescription")}
      />
      <AuthLayout>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          <h1 className="mb-3 text-2xl font-bold text-gray-800 dark:text-white/90">
            {t("auth.resetPassword")}
          </h1>
          <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
            {t(
              auth.requirements?.password_reset_reason === "admin_reset"
                ? auth.requirements.password_reset_skip_allowed
                  ? "security.adminResetOptional"
                  : "security.adminResetRequired"
                : auth.requirements?.password_reset_skip_allowed
                  ? "auth.resetOptionalDescription"
                  : "auth.resetDescription",
            )}
          </p>
          <form
            aria-busy={loading}
            className="space-y-6"
            noValidate
            onSubmit={submit}
          >
            <div>
              <Label htmlFor="reset-password">{t("auth.newPassword")}</Label>
              <AuthPasswordInput
                autoComplete="new-password"
                disabled={loading}
                error={Boolean(fieldErrors.password)}
                hint={fieldErrors.password}
                id="reset-password"
                name="password"
                onChange={(event) => {
                  setPassword(event.target.value);
                  setFieldErrors((value) => ({ ...value, password: "" }));
                }}
                value={password}
                visible={showPassword}
                toggleVisibility={() => setShowPassword((visible) => !visible)}
              />
              <PasswordStrength password={password} />
            </div>
            <div>
              <Label htmlFor="reset-confirm-password">
                {t("auth.confirmPassword")}
              </Label>
              <AuthPasswordInput
                autoComplete="new-password"
                disabled={loading}
                error={Boolean(fieldErrors.confirmation)}
                hint={fieldErrors.confirmation}
                id="reset-confirm-password"
                name="confirmPassword"
                onChange={(event) => {
                  setConfirmation(event.target.value);
                  setFieldErrors((value) => ({ ...value, confirmation: "" }));
                }}
                value={confirmation}
                visible={showConfirmation}
                toggleVisibility={() =>
                  setShowConfirmation((visible) => !visible)
                }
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
            <Button
              className="h-11 w-full rounded-sm!"
              disabled={loading}
              type="submit"
            >
              {loading ? t("common.loading") : t("security.resetContinue")}
            </Button>
            {auth.requirements?.password_reset_skip_allowed && (
              <button
                type="button"
                className="h-11 w-full text-sm text-brand-500 hover:text-brand-600 disabled:opacity-50 dark:hover:text-brand-400"
                disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  try {
                    await skipStep("password");
                    await advance();
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : t("errors.network"),
                    );
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                {t("security.skip")}
              </button>
            )}
            <button
              className="h-8 w-full text-xs text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
              disabled={loading}
              onClick={async () => {
                await auth.logout();
                navigate("/auth/login", { replace: true });
              }}
              type="button"
            >
              {t("auth.logout")}
            </button>
          </form>
        </div>
      </AuthLayout>
    </>
  );
}
