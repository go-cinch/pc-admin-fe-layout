import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import {
  getTemplate,
  saveTemplate,
  type MailTemplate,
} from "@/api/mailTemplates";
import {
  cleanContent,
  mailLocales,
  templateIDPattern,
  validParameters,
} from "./content";

function editableFields(item: MailTemplate) {
  return {
    name: item.name.trim(),
    template_id: item.template_id.trim(),
    category: item.category,
    content: cleanContent(item.content),
  };
}
export function useDraft(id: number, editable: boolean) {
  const { t } = useTranslation();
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
  const update = useCallback((next: MailTemplate) => {
    current.current = next;
    setDraftState(next);
  }, []);
  const accept = useCallback(
    (next: MailTemplate) => {
      server.current = next;
      setRecord(next);
      update(next);
      attempted.current = "";
      setError("");
    },
    [update],
  );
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
  const dirty =
    !!draft &&
    !!record &&
    JSON.stringify(editableFields(draft)) !==
      JSON.stringify(editableFields(record));
  const save = useCallback(
    async (manual = false) => {
      const item = current.current,
        base = server.current;
      if (!editable || !item || !base || inFlight.current) return false;
      const next = editableFields(item),
        signature = JSON.stringify([base.revision, next]);
      if (JSON.stringify(next) === JSON.stringify(editableFields(base)))
        return true;
      if (!manual && attempted.current === signature) return false;
      const issue = !next.name
        ? "nameRequired"
        : !templateIDPattern.test(next.template_id)
          ? "idInvalid"
          : mailLocales.some((l) => !validParameters(next.content[l]))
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
        const saved = await saveTemplate(id, base.revision, next);
        if (run !== generation.current) return;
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
                : t("mail.saveFailed"),
          );
        return false;
      } finally {
        inFlight.current = false;
        if (run === generation.current) setSaving(false);
      }
    },
    [id, editable, t, update],
  );
  useEffect(() => {
    if (!editable || !dirty || saving) return;
    const timer = setTimeout(() => void save(), 500);
    return () => clearTimeout(timer);
  }, [dirty, draft, record, editable, saving, save]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  return {
    record,
    draft,
    dirty,
    error,
    setError,
    saving,
    save,
    update,
    accept,
    reload: () => setReload((n) => n + 1),
  };
}
