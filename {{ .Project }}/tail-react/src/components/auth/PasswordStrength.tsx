import { useTranslation } from "react-i18next";

const strengthColors = [
  "",
  "bg-error-600",
  "bg-error-400",
  "bg-warning-400",
  "bg-success-400",
  "bg-success-600",
];

export default function PasswordStrength({ password }: { password: string }) {
  const { t } = useTranslation();
  if (!password) return null;
  const strength = [
    password.length >= 8,
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^\da-z]/i.test(password),
  ].filter(Boolean).length;

  return (
    <div
      aria-label={t("auth.passwordStrength")}
      aria-valuemax={5}
      aria-valuemin={0}
      aria-valuenow={strength}
      className="mt-2 grid grid-cols-5 gap-1"
      data-testid="password-strength"
      role="meter"
    >
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={`h-1.5 rounded-sm transition-colors motion-reduce:transition-none ${index < strength ? strengthColors[strength] : "bg-gray-200 dark:bg-gray-700"}`}
        />
      ))}
    </div>
  );
}
