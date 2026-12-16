import { useTranslation } from "react-i18next";
import Label from "@/components/form/Label";

export default function AuthCodeLabel({
  account,
  disabled,
  inputID,
  onChange,
}: {
  account: string;
  disabled?: boolean;
  inputID: string;
  onChange?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="code-label-row mb-2 flex items-baseline justify-between gap-4">
      <Label className="mb-0 shrink-0" htmlFor={inputID}>
        {t("security.code")}
      </Label>
      <div className="flex min-w-0 items-baseline gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <span className="shrink-0">{t("auth.accountLabel")}</span>
        <b className="min-w-0 font-medium wrap-anywhere text-gray-800 dark:text-gray-200">
          {account}
        </b>
        {onChange && (
          <button
            type="button"
            className="shrink-0 text-sm text-brand-500 hover:text-brand-600 disabled:opacity-50 dark:hover:text-brand-400"
            disabled={disabled}
            onClick={onChange}
          >
            {t("auth.changeAccount")}
          </button>
        )}
      </div>
    </div>
  );
}
