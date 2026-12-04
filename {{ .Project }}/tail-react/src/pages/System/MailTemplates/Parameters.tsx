import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type MailContent, type MailLocale } from "@/api/mailTemplates";
import { MailDialog } from "./Dialog";
import { correspondingRange, parameterNamePattern } from "./content";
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
  const [name, setName] = useState(original);
  const [zh, setZh] = useState(content["zh-CN"].preview_values[original] ?? "");
  const [en, setEn] = useState(content["en-US"].preview_values[original] ?? "");
  const [error, setError] = useState("");
  function apply() {
    const key = name.trim();
    if (!parameterNamePattern.test(key)) {
      setError(t("mail.parameterNameInvalid"));
      return;
    }
    if (!zh.trim() || !en.trim()) {
      setError(t("mail.previewValueRequired"));
      return;
    }
    const next = structuredClone(content);
    if (!original) {
      const other = locale === "zh-CN" ? "en-US" : "zh-CN";
      const current = content[locale][slot.field],
        target = content[other][slot.field];
      const range = correspondingRange(
        current,
        target,
        slot.start,
        slot.end,
        locale === "zh-CN" ? zh : en,
        locale === "zh-CN" ? en : zh,
      );
      if (!range) {
        setError(t("mail.parameterPositionMismatch"));
        return;
      }
      const tag = "{{" + key + "}}";
      next[locale][slot.field] =
        current.slice(0, slot.start) + tag + current.slice(slot.end);
      next[other][slot.field] =
        target.slice(0, range.start) + tag + target.slice(range.end);
    }
    next["zh-CN"].preview_values[key] = zh;
    next["en-US"].preview_values[key] = en;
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
      <label>
        {t("mail.previewValueZh")}
        <Input value={zh} onChange={(e) => setZh(e.target.value)} />
      </label>
      <label>
        {t("mail.previewValueEn")}
        <Input value={en} onChange={(e) => setEn(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="text-error-600">
          {error}
        </p>
      )}
    </MailDialog>
  );
}
