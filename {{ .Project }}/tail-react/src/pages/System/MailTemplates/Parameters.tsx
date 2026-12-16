import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type MailContent, type MailLocale } from "@/api/mailTemplates";
import { usePublicCatalog } from "@/i18n/catalog";
import { MailDialog } from "./Dialog";
import {
  correspondingRange,
  emptyTranslation,
  enabledMailLanguages,
  parameterNamePattern,
} from "./content";
import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";

export type Slot = {
  field: "html" | "text" | "subject";
  start: number;
  end: number;
};

export function Parameters({
  content,
  locale,
  original,
  slot,
  save,
  close,
}: {
  content: MailContent;
  locale: MailLocale;
  original: string;
  slot: Slot;
  save: (content: MailContent) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const publicCatalog = usePublicCatalog();
  const languages = useMemo(
    () => enabledMailLanguages(publicCatalog?.locales),
    [publicCatalog?.locales],
  );
  const [name, setName] = useState(original);
  const [samples, setSamples] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      languages.map((lang) => [
        lang.tag,
        content[lang.tag]?.preview_values?.[original] ?? "",
      ]),
    ),
  );
  const [error, setError] = useState("");

  function labelFor(tag: string, languageName: string) {
    if (tag === "zh-CN") return t("mail.previewValueZh");
    if (tag === "en-US") return t("mail.previewValueEn");
    return t("mail.previewValueFor", { language: languageName });
  }

  function apply() {
    const key = name.trim();
    if (!parameterNamePattern.test(key)) {
      setError(t("mail.parameterNameInvalid"));
      return;
    }
    if (languages.some((lang) => !(samples[lang.tag] ?? "").trim())) {
      setError(t("mail.previewValueRequired"));
      return;
    }
    const next = structuredClone(content);
    for (const lang of languages) {
      if (!next[lang.tag]) next[lang.tag] = emptyTranslation();
    }
    if (!original) {
      const current = next[locale][slot.field];
      const sourceSample = samples[locale] ?? "";
      const mapped = new Map<string, { start: number; end: number }>();
      for (const lang of languages) {
        if (lang.tag === locale) continue;
        const target = next[lang.tag][slot.field];
        const range = correspondingRange(
          current,
          target,
          slot.start,
          slot.end,
          sourceSample,
          samples[lang.tag] ?? "",
        );
        if (!range) {
          setError(t("mail.parameterPositionMismatch"));
          return;
        }
        mapped.set(lang.tag, range);
      }
      const tag = "{{" + key + "}}";
      next[locale][slot.field] =
        current.slice(0, slot.start) + tag + current.slice(slot.end);
      for (const [otherTag, range] of mapped.entries()) {
        const target = next[otherTag][slot.field];
        next[otherTag][slot.field] =
          target.slice(0, range.start) + tag + target.slice(range.end);
      }
    }
    for (const lang of languages) {
      next[lang.tag].preview_values[key] = samples[lang.tag] ?? "";
    }
    save(next);
    close();
  }

  return (
    <MailDialog
      title={t(original ? "mail.setPreview" : "mail.insertParameter")}
      close={close}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            {t("mail.cancel")}
          </Button>
          <Button onClick={apply}>
            {t(original ? "mail.confirm" : "mail.insert")}
          </Button>
        </>
      }
    >
      <label>
        {t("mail.parameterName")}
        <Input
          disabled={!!original}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {languages.map((lang) => (
        <label key={lang.tag}>
          {labelFor(lang.tag, lang.name)}
          <Input
            value={samples[lang.tag] ?? ""}
            onChange={(e) =>
              setSamples((prev) => ({ ...prev, [lang.tag]: e.target.value }))
            }
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="text-error-600">
          {error}
        </p>
      )}
    </MailDialog>
  );
}
