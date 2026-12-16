import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MailLocale, MailTranslation } from "@/api/mailTemplates";
import { useTheme } from "@/context/ThemeContext";
import { usePublicCatalog } from "@/i18n/catalog";
import {
  enabledMailLanguages,
  mailLanguageLabel,
  previewDocument,
  renderSubject,
} from "./content";
import type { PreviewViewport } from "./editor-view-preferences";
import Button from "@/components/ui/button/Button";
import { MonitorIcon, SmartphoneIcon } from "@/icons";

export function Languages({
  locale,
  onChange,
}: {
  locale: MailLocale;
  onChange: (locale: MailLocale) => void;
}) {
  const publicCatalog = usePublicCatalog();
  const languages = useMemo(
    () => enabledMailLanguages(publicCatalog?.locales),
    [publicCatalog?.locales],
  );
  return (
    <div className="flex flex-wrap gap-2">
      {languages.map((lang) => (
        <Button
          key={lang.tag}
          size="sm"
          variant={lang.tag === locale ? "primary" : "outline"}
          onClick={() => onChange(lang.tag)}
        >
          {lang.name}
        </Button>
      ))}
    </div>
  );
}

export default function Preview({
  item,
  locale,
  showDevices = false,
  viewport,
  onViewportChange,
}: {
  item: MailTranslation;
  locale: MailLocale;
  showDevices?: boolean;
  viewport?: PreviewViewport;
  onViewportChange?: (viewport: PreviewViewport) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const publicCatalog = usePublicCatalog();
  const languages = useMemo(
    () => enabledMailLanguages(publicCatalog?.locales),
    [publicCatalog?.locales],
  );
  const doc = useMemo(() => {
    const raw = previewDocument(item, locale);
    const isDark = theme === "dark";
    const styleTag = `<style>html,body{margin:0;padding:20px 24px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;line-height:1.65;${
      isDark
        ? "color-scheme:dark;background-color:#161e2e;color:#e4e7ec;}a{color:#93c5fd;"
        : "color-scheme:light;background-color:#ffffff;color:#1d2939;}a{color:#3641f5;"
    }}p:first-child{margin-top:0;}</style>`;
    if (/<head[^>]*>/i.test(raw)) {
      return raw.replace(/<head([^>]*)>/i, `<head$1>${styleTag}`);
    }
    return `<!doctype html><html><head>${styleTag}</head><body>${raw}</body></html>`;
  }, [item, locale, theme]);
  const [internalNarrow, setInternalNarrow] = useState(false);
  const narrow = viewport ? viewport === "narrow" : internalNarrow;
  const setNarrow = (next: boolean) => {
    if (onViewportChange) onViewportChange(next ? "narrow" : "desktop");
    else setInternalNarrow(next);
  };
  return (
    <>
      {showDevices && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {mailLanguageLabel(locale, languages)} · {t("mail.preview")}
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
        className={`min-h-80 w-full flex-1 self-center rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-[#161e2e] ${narrow ? "max-w-[375px]" : ""}`}
        title={t("mail.preview")}
        srcDoc={doc}
      />
    </>
  );
}
