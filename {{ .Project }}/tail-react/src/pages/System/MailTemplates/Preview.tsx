import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MailLocale, MailTranslation } from "@/api/mailTemplates";
import { previewDocument, renderSubject, mailLocales } from "./content";
import Button from "@/components/ui/button/Button";
import { MonitorIcon, SmartphoneIcon } from "@/icons";

export function Languages({
  locale,
  onChange,
}: {
  locale: MailLocale;
  onChange: (locale: MailLocale) => void;
}) {
  return (
    <div className="flex gap-2">
      {mailLocales.map((lang) => (
        <Button
          key={lang}
          size="sm"
          variant={lang === locale ? "primary" : "outline"}
          onClick={() => onChange(lang)}
        >
          {lang === "zh-CN" ? "中文" : "English"}
        </Button>
      ))}
    </div>
  );
}
export default function Preview({
  item,
  locale,
  showDevices = false,
}: {
  item: MailTranslation;
  locale: MailLocale;
  showDevices?: boolean;
}) {
  const { t } = useTranslation();
  const doc = useMemo(() => previewDocument(item, locale), [item, locale]);
  const [narrow, setNarrow] = useState(false);
  return (
    <>
      {showDevices && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {locale === "zh-CN" ? "中文" : "English"} · {t("mail.preview")}
          </h2>
          <div className="flex gap-2">
            <Button
              size="sm"
              aria-label={t("mail.desktop")}
              variant={narrow ? "outline" : "primary"}
              onClick={() => setNarrow(false)}
            >
              <MonitorIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              aria-label={t("mail.narrow")}
              variant={narrow ? "primary" : "outline"}
              onClick={() => setNarrow(true)}
            >
              <SmartphoneIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      <div className="border-b border-gray-200 pb-3 text-sm dark:border-gray-800">
        {showDevices && (
          <span>
            {t("mail.previewTitle")}
            {": "}
          </span>
        )}
        <span data-testid="preview-subject" className="break-words">
          {renderSubject(item)}
        </span>
      </div>
      <iframe
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className={`min-h-80 w-full flex-1 self-center rounded-lg bg-white ${narrow ? "max-w-[375px]" : ""}`}
        title={t("mail.preview")}
        srcDoc={doc}
      />
    </>
  );
}
