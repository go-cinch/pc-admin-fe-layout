import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ApiError } from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import {
  getMailRecipient,
  sendTest,
  type MailContent,
  type MailLocale,
} from "@/api/mailTemplates";
import { usePublicCatalog } from "@/i18n/catalog";
import TextArea from "@/components/form/input/TextArea";
import Button from "@/components/ui/button/Button";
import { MailDialog } from "./Dialog";
import { Languages } from "./Preview";
import {
  allParameters,
  emptyTranslation,
  enabledMailLocales,
  validParameters,
} from "./content";

export default function TestSend({
  id,
  content,
  initial,
  close,
}: {
  id: number;
  content: MailContent;
  initial: MailLocale;
  close: () => void;
}) {
  const { t } = useTranslation(),
    auth = useAuth(),
    navigate = useNavigate();
  const publicCatalog = usePublicCatalog();
  const locales = useMemo(
    () => enabledMailLocales(publicCatalog?.locales),
    [publicCatalog?.locales],
  );
  const enabled = auth.options?.email_enabled === true;
  const [locale, setLocale] = useState<MailLocale>(
    locales.includes(initial) ? initial : (locales[0] ?? initial),
  );
  const [address, setAddress] = useState<string>();
  const [recipientError, setRecipientError] = useState("");
  const [recipientAttempt, setRecipientAttempt] = useState(0);
  const [values, setValues] = useState<Record<string, Record<string, string>>>(
    () =>
      Object.fromEntries(
        [...new Set([...locales, ...Object.keys(content)])].map((tag) => [
          tag,
          structuredClone(content[tag]?.preview_values ?? {}),
        ]),
      ),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [attemptedLocale, setAttemptedLocale] = useState<MailLocale>();
  const key = useRef({ signature: "", value: "" });

  useEffect(() => {
    if (!locales.includes(locale) && locales[0]) setLocale(locales[0]);
  }, [locales, locale]);

  useEffect(() => {
    let active = true;
    if (enabled)
      getMailRecipient()
        .then((info) => {
          if (active)
            setAddress(info.email_verified_at ? (info.email ?? "") : "");
        })
        .catch((err) => {
          if (active) setRecipientError(err.message);
        });
    return () => {
      active = false;
    };
  }, [enabled, recipientAttempt]);

  const item = content[locale] ?? emptyTranslation(),
    params = allParameters(item),
    currentValues = values[locale] ?? {};

  async function send() {
    if (!address || busy) return;
    setAttemptedLocale(locale);
    if (!item.subject.trim() || !item.html.trim() || !validParameters(item)) {
      setError(t("mail.testContentInvalid"));
      return;
    }
    if (params.some((p) => !currentValues[p]?.trim())) {
      setError("");
      return;
    }
    const samples = Object.fromEntries(
      params.map((p) => [p, currentValues[p] ?? ""]),
    );
    const outgoing = { ...item, preview_values: samples };
    const signature = JSON.stringify([locale, outgoing]);
    if (key.current.signature !== signature)
      key.current = { signature, value: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      await sendTest(id, locale, outgoing, key.current.value);
      close();
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.data.error_code === "MAIL_TEMPLATE_EMAIL_REQUIRED"
      )
        setAddress("");
      else
        setError(
          err instanceof ApiError &&
            err.data.error_code === "MAIL_TEMPLATE_DELIVERY_UNAVAILABLE"
            ? t("mail.testUnavailable")
            : err instanceof Error
              ? err.message
              : t("mail.testFailed"),
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <MailDialog
      title={t("mail.testSend")}
      close={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            {t("mail.cancel")}
          </Button>
          <Button disabled={busy || !address} onClick={() => void send()}>
            {t("mail.sendTest")}
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="text-error-600">
          {error}
        </p>
      )}
      <fieldset disabled={busy} className="grid gap-4">
        <div className="grid gap-2">
          <span className="text-sm font-medium">{t("mail.testLanguage")}</span>
          <Languages
            locale={locale}
            onChange={(next) => {
              setError("");
              setLocale(next);
            }}
          />
        </div>
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">{t("mail.recipient")}</h3>
          {!enabled ? (
            <p>{t("mail.testUnavailable")}</p>
          ) : recipientError ? (
            <div className="flex items-center gap-3">
              <p role="alert" className="text-error-600">
                {recipientError}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRecipientError("");
                  setRecipientAttempt((value) => value + 1);
                }}
              >
                {t("mail.retry")}
              </Button>
            </div>
          ) : address === undefined ? (
            <div
              role="status"
              aria-label={t("mail.loading")}
              className="h-6 w-36 animate-pulse rounded bg-gray-100 dark:bg-gray-800"
            />
          ) : address ? (
            <p data-testid="mail-test-recipient" className="break-all">
              {address}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>{t("mail.bindEmailRequired")}</p>
              {auth.user?.permission.profile_actions?.includes(
                "bind_email",
              ) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("/profile?tab=security&focus=email")}
                >
                  {t("mail.bindEmail")}
                </Button>
              )}
            </div>
          )}
        </section>
        {params.length > 0 && (
          <h3 className="text-sm font-medium">{t("mail.testParameters")}</h3>
        )}
        {params.map((name, index) => {
          const value = currentValues[name] ?? "";
          const invalid = attemptedLocale === locale && !value.trim();
          const inputId = `mail-test-parameter-${index}`;
          return (
            <div key={name} className="grid gap-1">
              <label htmlFor={inputId} className="text-sm">
                {name}
              </label>
              <TextArea
                id={inputId}
                rows={1}
                placeholder=""
                value={value}
                error={invalid}
                hint={invalid ? t("mail.testValueRequired") : ""}
                onChange={(next) =>
                  setValues((old) => ({
                    ...old,
                    [locale]: { ...(old[locale] ?? {}), [name]: next },
                  }))
                }
              />
            </div>
          );
        })}
      </fieldset>
    </MailDialog>
  );
}
