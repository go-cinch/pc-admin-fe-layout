import { useTranslation } from "react-i18next";
import TintedLogo from "./TintedLogo";

export default function GlobalLoading({ label }: { label?: string }) {
  const { t } = useTranslation();
  const text = label ?? t("common.loading");
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="global-loading"
      className="fixed inset-0 z-999999 flex flex-col items-center justify-center gap-4 bg-white/95 dark:bg-gray-950/95"
    >
      <div className="relative flex size-16 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-brand-100 border-t-brand-500 motion-safe:animate-spin dark:border-gray-800 dark:border-t-brand-400"
        />
        <TintedLogo className="size-8" />
      </div>
      <p className="text-sm font-medium text-gray-600 dark:text-gray-300">
        {text}
      </p>
    </div>
  );
}
