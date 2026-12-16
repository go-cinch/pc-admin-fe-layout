import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import {
  getTemplate,
  saveTemplate,
  type MailLocale,
  type MailTemplate,
} from "@/api/mailTemplates";
import { catalogDefaultLocale, usePublicCatalog } from "@/i18n/catalog";
import {
  cleanContent,
  cleanNames,
  enabledMailLanguages,
  normalizeContent,
  normalizeNames,
  templateIDPattern,
  validParameters,
} from "./content";

function editableFields(
  item: MailTemplate,
  locales: MailLocale[],
  includeTemplateID: boolean,
) {
  return {
    names: cleanNames(item.names, locales),
    ...(includeTemplateID ? { template_id: item.template_id.trim() } : {}),
    category: item.category,
    content: cleanContent(item.content, locales),
  };
}

function normalizeTemplate(
  value: MailTemplate,
  locales: MailLocale[],
  defaultLocale: string,
): MailTemplate {
  return {
    ...value,
    names: normalizeNames(value.names, locales, value.name, defaultLocale),
    content: normalizeContent(value.content, locales),
  };
}

export function useDraft(id: number, editable: boolean, publishable: boolean) {
  const { t } = useTranslation();
  const publicCatalog = usePublicCatalog();
  const languages = useMemo(
    () => enabledMailLanguages(publicCatalog?.locales),
    [publicCatalog?.locales],
  );
  const locales = useMemo(
    () => languages.map((item) => item.tag),
    [languages],
  );
  const defaultLocale = publicCatalog?.default_locale || catalogDefaultLocale();
  const [record, setRecord] = useState<MailTemplate>();
  const [draft, setDraftState] = useState<MailTemplate>();
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [reload, setReload] = useState(0);
  const current = useRef<MailTemplate>(undefined),
    server = useRef<MailTemplate>(undefined),
    inFlight = useRef(false);
  const attempted = useRef(""),
    generation = useRef(0);
  const localesRef = useRef(locales);
  localesRef.current = locales;
  const defaultLocaleRef = useRef(defaultLocale);
  defaultLocaleRef.current = defaultLocale;

  const update = useCallback((next: MailTemplate) => {
    current.current = next;
    setDraftState(next);
  }, []);

  const accept = useCallback(
    (next: MailTemplate) => {
      const normalized = normalizeTemplate(
        next,
        localesRef.current,
        defaultLocaleRef.current,
      );
      server.current = normalized;
      setRecord(normalized);
      update(normalized);
      attempted.current = "";
      setError("");
    },
    [update],
  );

  useEffect(() => {
    if (!current.current || !server.current) return;
    const nextServer = normalizeTemplate(server.current, locales, defaultLocale);
    const nextCurrent = normalizeTemplate(current.current, locales, defaultLocale);
    server.current = nextServer;
    setRecord(nextServer);
    update(nextCurrent);
  }, [locales, defaultLocale, update]);

  useEffect(() => {
    const controller = new AbortController();
    const run = ++generation.current;
    setError("");
    setRecord(undefined);
    server.current = undefined;
    current.current = undefined;
    setDraftState(undefined);
    const timer = setTimeout(
      () =>
        getTemplate(id, controller.signal)
          .then((data) => {
            if (!controller.signal.aborted) accept(data);
          })
          .catch((e) => {
            if (!controller.signal.aborted) setError(e.message);
          }),
      0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
      generation.current = run + 1;
    };
  }, [id, reload, accept]);

  const canEditTemplateID =
    editable && (!record?.published_version || publishable);

  const publishedTemplateIDChanged = Boolean(
    record?.published_version &&
      draft &&
      draft.template_id.trim() !== record.template_id.trim(),
  );

  const dirty =
    !!draft &&
    !!record &&
    JSON.stringify(editableFields(draft, locales, canEditTemplateID)) !==
      JSON.stringify(editableFields(record, locales, canEditTemplateID));

  const save = useCallback(
    async (manual = false) => {
      const item = current.current,
        base = server.current;
      if (!editable || !item || !base || inFlight.current) return false;
      const activeLocales = localesRef.current;
      const allowTemplateID =
        editable && (!base.published_version || publishable);
      const publishedIDChanged = Boolean(
        base.published_version &&
          item.template_id.trim() !== base.template_id.trim(),
      );
      if (!manual && publishedIDChanged) return false;
      const next = editableFields(item, activeLocales, allowTemplateID),
        signature = JSON.stringify([base.revision, next]);
      if (
        JSON.stringify(next) ===
        JSON.stringify(editableFields(base, activeLocales, allowTemplateID))
      )
        return true;
      if (!manual && attempted.current === signature) return false;
      const hasAnyName = activeLocales.some((l) => Boolean(next.names[l]?.trim()));
      const issue = !hasAnyName
        ? "nameRequired"
        : allowTemplateID && !templateIDPattern.test(next.template_id ?? "")
          ? "idInvalid"
          : activeLocales.some((l) => !validParameters(next.content[l]))
            ? "parameterInvalid"
            : undefined;
      if (issue) {
        if (manual) setError(t("mail." + issue));
        return false;
      }
      attempted.current = signature;
      const run = generation.current;
      inFlight.current = true;
      setSaving(true);
      setError("");
      try {
        const saved = normalizeTemplate(
          await saveTemplate(id, base.revision, next),
          activeLocales,
          defaultLocaleRef.current,
        );
        if (run !== generation.current) return false;
        server.current = saved;
        setRecord(saved);
        if (current.current === item) update(saved);
        return true;
      } catch (err) {
        if (run === generation.current)
          setError(
            err instanceof ApiError &&
              err.data.error_code === "MAIL_TEMPLATE_DUPLICATE"
              ? t("mail.duplicate")
              : err instanceof ApiError && err.status === 409
                ? t("mail.conflict")
                : err instanceof Error
                  ? err.message
                  : t("mail.saveFailed"),
          );
        return false;
      } finally {
        inFlight.current = false;
        if (run === generation.current) setSaving(false);
      }
    },
    [id, editable, publishable, t, update],
  );

  useEffect(() => {
    if (!editable || !dirty || saving || publishedTemplateIDChanged) return;
    const timer = setTimeout(() => void save(false), 500);
    return () => clearTimeout(timer);
  }, [dirty, draft, record, editable, saving, publishedTemplateIDChanged, save]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  return {
    languages,
    locales,
    defaultLocale,
    record,
    draft,
    dirty,
    canEditTemplateID,
    publishedTemplateIDChanged,
    error,
    setError,
    saving,
    save,
    update,
    accept,
    reload: () => setReload((n) => n + 1),
  };
}
