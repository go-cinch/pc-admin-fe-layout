import {
  changePassword,
  refreshPasswordCaptcha,
  verifyPasswordCaptcha,
  type CaptchaPoint,
  type PointCaptchaChallenge,
} from "@/api/auth";
import { ApiError } from "@/api/client";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import PasswordStrength from "@/components/auth/PasswordStrength";
import PointCaptcha from "@/components/auth/PointCaptcha";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { useAuth } from "@/context/AuthContext";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { isValidUserPassword } from "@/utils/userValidation";
import { notifyRequestSuccess } from "@/utils/admin/request-error";

export default function PasswordSettings({
  onCancel,
  onBusy,
}: {
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [oldVisible, setOldVisible] = useState(false);
  const [newVisible, setNewVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [captcha, setCaptcha] = useState<PointCaptchaChallenge>();
  const [points, setPoints] = useState<CaptchaPoint[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!isValidUserPassword(oldPassword))
      next.oldPassword = t("validation.password");
    if (!isValidUserPassword(newPassword))
      next.newPassword = t("validation.password");
    if (!confirmation.trim())
      next.confirmation = t("auth.confirmPassword");
    else if (newPassword !== confirmation)
      next.confirmation = t("validation.passwordMismatch");
    if (captcha && points.length !== captcha.target_count)
      next.captcha = t("auth.pointRequired");
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    onBusy(true);
    setError("");
    try {
      await changePassword(
        oldPassword,
        newPassword,
        captcha ? { id: captcha.captcha_id, points } : undefined,
      );
      notifyRequestSuccess(t("security.passwordChanged"));
      await auth.logout(false);
      navigate("/auth/login", { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        const nextCaptcha = caught.data.captcha as
          PointCaptchaChallenge | undefined;
        if (caught.data.captcha_required && nextCaptcha)
          setCaptcha(nextCaptcha);
        else if (!caught.data.captcha_required) setCaptcha(undefined);
        setError(caught.message);
      } else setError(t("errors.network"));
    } finally {
      setLoading(false);
      onBusy(false);
    }
  };

  return (
    <form
      data-testid="profile-password"
      className="max-w-110 space-y-5"
      noValidate
      onSubmit={submit}
    >
      <div>
        <Label htmlFor="current-password">{t("profile.currentPassword")}</Label>
        <AuthPasswordInput
          autoComplete="current-password"
          disabled={loading}
          error={Boolean(fieldErrors.oldPassword)}
          hint={fieldErrors.oldPassword}
          id="current-password"
          name="currentPassword"
          placeholder={t("profile.currentPassword")}
          onChange={(event) => {
            setOldPassword(event.target.value);
            setFieldErrors((value) => ({ ...value, oldPassword: "" }));
          }}
          toggleVisibility={() => setOldVisible((value) => !value)}
          value={oldPassword}
          visible={oldVisible}
        />
      </div>
      <div>
        <Label htmlFor="new-password">{t("auth.newPassword")}</Label>
        <AuthPasswordInput
          autoComplete="new-password"
          disabled={loading}
          error={Boolean(fieldErrors.newPassword)}
          hint={fieldErrors.newPassword}
          id="new-password"
          name="newPassword"
          placeholder={t("auth.newPassword")}
          onChange={(event) => {
            setNewPassword(event.target.value);
            setFieldErrors((value) => ({ ...value, newPassword: "" }));
          }}
          toggleVisibility={() => setNewVisible((value) => !value)}
          value={newPassword}
          visible={newVisible}
        />
        <PasswordStrength password={newPassword} />
      </div>
      <div>
        <Label htmlFor="confirm-new-password">
          {t("auth.confirmPassword")}
        </Label>
        <AuthPasswordInput
          autoComplete="new-password"
          disabled={loading}
          error={Boolean(fieldErrors.confirmation)}
          hint={fieldErrors.confirmation}
          id="confirm-new-password"
          name="confirmPassword"
          placeholder={t("auth.confirmPassword")}
          onChange={(event) => {
            setConfirmation(event.target.value);
            setFieldErrors((value) => ({ ...value, confirmation: "" }));
          }}
          toggleVisibility={() => setConfirmationVisible((value) => !value)}
          value={confirmation}
          visible={confirmationVisible}
        />
      </div>
      {captcha && (
        <PointCaptcha
          captcha={captcha}
          onChange={(value) => {
            setPoints(value);
            setFieldErrors((errors) => ({ ...errors, captcha: "" }));
          }}
          onRefresh={async () =>
            setCaptcha(await refreshPasswordCaptcha(captcha.captcha_id))
          }
          onVerify={async (selected) => {
            const result = await verifyPasswordCaptcha(
              captcha.captcha_id,
              selected,
            );
            if (result.captcha) setCaptcha(result.captcha);
            return result;
          }}
        />
      )}
      {fieldErrors.captcha && (
        <p className="text-xs text-error-500">{fieldErrors.captcha}</p>
      )}
      {error && (
        <p className="rounded-lg bg-error-50 p-3 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button size="compact" disabled={loading} type="submit">
          {loading ? t("common.loading") : t("security.updatePassword")}
        </Button>
        <button
          className="h-8 rounded-md px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800"
          disabled={loading}
          onClick={onCancel}
          type="button"
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
