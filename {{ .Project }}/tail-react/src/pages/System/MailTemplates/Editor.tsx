import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import PageMeta from "@/components/common/PageMeta";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  CompareArrowsIcon,
  SendIcon,
  UndoIcon,
} from "@/icons";
import { ApiError } from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import {
  getTemplate,
  discardTemplate,
  getVersion,
  getVersions,
  publishTemplate,
  saveTemplate,
  type MailLocale,
  type MailTemplate,
  type MailVersion,
} from "@/api/mailTemplates";
import {
  allParameters,
  cleanContent,
  cleanNames,
  emptyTranslation,
  mailLanguageLabel,
  normalizeContent,
  normalizeNames,
  resolveTemplateName,
  validParameters,
  matchesPublication,
} from "./content";
import {
  clearMailTemplateEditorLocalePreference,
  normalizeSystemMailLocale,
  readMailTemplateEditorViewPreferences,
  writeMailTemplateEditorViewPreferences,
  type PreviewViewport,
} from "./editor-view-preferences";
import { panelClass } from "../admin-ui";
import SimpleSelect from "../SimpleSelect";
import Comparison from "./Comparison";
import Preview, { Languages } from "./Preview";
import { ConfirmAction, MailDialog } from "./Dialog";
import TestSend from "./TestSend";
import { Parameters, type Slot } from "./Parameters";
import { useDraft } from "./useDraft";

interface Props {
  id: number;
  editable: boolean;
  publishable: boolean;
  back: () => void;
  previous?: number;
  next?: number;
  navigate: (target: number) => void;
  navigationError: boolean;
  retryNavigation: () => void;
}
type Action =
  "publish" | "discardDraft" | "restore" | "back" | "reload" | "navigate";
const skeletonClass =
  "rounded-md bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800";

export default function Editor({
  id,
  editable,
  publishable,
  back,
  previous,
  next,
  navigate,
  navigationError,
  retryNavigation,
}: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const owner = user?.id;
  const systemLocale = normalizeSystemMailLocale(i18n.language);
  const state = useDraft(id, editable, publishable);
  const {
    languages,
    locales,
    defaultLocale,
    draft,
    record,
    dirty,
    canEditTemplateID,
    publishedTemplateIDChanged,
    saving,
    update,
    accept,
    setError,
  } = state;
  const initialView = readMailTemplateEditorViewPreferences(
    locales,
    systemLocale,
    owner,
    defaultLocale,
  );
  const [locale, setLocale] = useState<MailLocale>(initialView.locale);
  const [viewport, setViewport] = useState<PreviewViewport>(
    initialView.viewport,
  );
  const [nameError, setNameError] = useState("");
  const prevSystemLocale = useRef(systemLocale);
  useEffect(() => {
    if (!locales.includes(locale)) {
      const nextLocale = locales.includes(systemLocale)
        ? systemLocale
        : (locales[0] ?? "zh-CN");
      setLocale(nextLocale);
    }
  }, [locales, locale, systemLocale]);
  useEffect(() => {
    if (prevSystemLocale.current === systemLocale) return;
    prevSystemLocale.current = systemLocale;
    clearMailTemplateEditorLocalePreference(owner);
    if (locales.includes(systemLocale) && locale !== systemLocale) {
      setLocale(systemLocale);
      setNameError("");
    }
  }, [systemLocale, owner, locales, locale]);
  function changeLocale(nextLocale: MailLocale) {
    setLocale(nextLocale);
    setNameError("");
    writeMailTemplateEditorViewPreferences(
      { locale: nextLocale, systemLocale },
      owner,
    );
  }
  function changeViewport(nextViewport: PreviewViewport) {
    setViewport(nextViewport);
    writeMailTemplateEditorViewPreferences({ viewport: nextViewport }, owner);
  }
  const [sourceMode, setSourceMode] = useState<"html" | "text">("html");
  const [versions, setVersions] = useState<Omit<MailVersion, "content">[]>();
  const [version, setVersion] = useState<MailVersion>(),
    [versionLocale, setVersionLocale] = useState<MailLocale>(locale);
  const [restore, setRestore] = useState<number>(),
    [action, setAction] = useState<Action>();
  const [comparing, setComparing] = useState(false),
    [sending, setSending] = useState(false),
    [busy, setBusy] = useState(false);
  const [param, setParam] = useState<{ original: string; slot: Slot }>(),
    [notice, setNotice] = useState("");
  const slot = useRef<Slot>({ field: "html", start: 0, end: 0 });
  const pending = useRef({ signature: "", key: "" });
  const [target, setTarget] = useState<number>();
  const [uncertain, setUncertain] = useState<MailTemplate>();
  async function reconcile(submitted: MailTemplate) {
    const latest = await getTemplate(id);
    const latestVersion = latest.published_version
      ? await getVersion(id, latest.published_version)
      : undefined;
    accept(latest);
    setUncertain(undefined);
    if (
      latestVersion &&
      latestVersion.version === submitted.published_version + 1 &&
      matchesPublication(submitted, latestVersion, locales)
    ) {
      setNotice(
        t("mail.publicationActive", { version: latestVersion.version }),
      );
    } else {
      setError(
        latestVersion
          ? t("mail.publicationDifferent", { version: latestVersion.version })
          : t("mail.publicationNotLive"),
      );
    }
  }
  const title = draft
    ? draft.names[locale]?.trim() ||
      resolveTemplateName(draft, defaultLocale, defaultLocale, locales) ||
      t("mail.untitled")
    : t("mail.title");
  function edit(next: MailTemplate) {
    if (editable) {
      setError("");
      setNameError("");
      update(next);
      setNotice("");
    }
  }
  function textChange(field: Slot["field"], value: string) {
    if (draft) {
      const currentItem = draft.content[locale] ?? emptyTranslation();
      edit({
        ...draft,
        content: {
          ...draft.content,
          [locale]: { ...currentItem, [field]: value },
        },
      });
    }
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? t("mail.conflict")
          : err instanceof Error
            ? err.message
            : t("mail.loadFailed"),
      );
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!draft || !publishable) return;
    for (const l of locales) {
      if (!draft.names[l]?.trim()) {
        setVersions(undefined);
        setLocale(l);
        setNameError(t("mail.nameRequired"));
        setError(t("mail.nameRequiredAllLocales"));
        return;
      }
    }
    for (const l of locales) {
      const item = draft.content[l] ?? emptyTranslation();
      const problem = !item.subject.trim()
        ? "subjectRequired"
        : !item.html.trim()
          ? "htmlRequired"
          : !validParameters(item)
            ? "parameterInvalid"
            : "";
      if (problem) {
        setVersions(undefined);
        setLocale(l);
        setError(t("mail." + problem));
        return;
      }
    }
    if (dirty && !(await state.save(true))) return;
    setAction("publish");
  }
  async function confirm() {
    const which = action;
    setAction(undefined);
    if (which === "navigate" && target !== undefined) {
      navigate(target);
      return;
    }
    if (which === "back") {
      back();
      return;
    }
    if (which === "reload") {
      state.reload();
      return;
    }
    if (!record || !draft) return;
    await run(async () => {
      if (which === "publish" && publishable) {
        const signature = String(record.revision);
        if (pending.current.signature !== signature)
          pending.current = { signature, key: crypto.randomUUID() };
        try {
          accept(
            await publishTemplate(id, record.revision, pending.current.key),
          );
          setNotice(t("mail.publishedSuccess"));
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (err instanceof ApiError && err.status < 500) throw err;
          setUncertain(record);
          try {
            await reconcile(record);
          } catch {
            setError(t("mail.publicationUnknown"));
          }
        }
      } else if (which === "discardDraft" && editable) {
        accept(await discardTemplate(id, record.revision));
        setNotice(t("mail.draftDiscarded"));
      } else if (which === "restore" && editable && restore !== undefined) {
        const snapshot = await getVersion(id, restore);
        accept(
          await saveTemplate(id, record.revision, {
            names: cleanNames(
              normalizeNames(snapshot.names, locales, snapshot.name, defaultLocale),
              locales,
            ),
            category: snapshot.category,
            content: cleanContent(
              normalizeContent(snapshot.content, locales),
              locales,
            ),
          }),
        );
        setNotice(t("mail.restored"));
      }
      setVersions(undefined);
    });
  }
  const item = draft ? (draft.content[locale] ?? emptyTranslation()) : undefined;
  const blocked = busy || saving || !!uncertain;
  return (
    <>
      <PageMeta title={title} description={t("mail.title")} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-500"
          onClick={() => (dirty ? setAction("back") : back())}
        >
          <ArrowRightIcon className="size-4 rotate-180" aria-hidden="true" />
          {t("mail.back")}
        </button>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["previous", previous],
              ["next", next],
            ] as const
          ).map(([label, target]) => (
            <Button
              size="sm"
              key={label}
              variant="outline"
              startIcon={
                label === "previous" ? (
                  <ChevronLeftIcon className="size-4" aria-hidden="true" />
                ) : undefined
              }
              endIcon={
                label === "next" ? (
                  <ChevronLeftIcon
                    className="size-4 rotate-180"
                    aria-hidden="true"
                  />
                ) : undefined
              }
              disabled={target === undefined || blocked}
              onClick={() => {
                if (target === undefined) return;
                if (dirty) {
                  setTarget(target);
                  setAction("navigate");
                } else navigate(target);
              }}
            >
              {t("mail." + label)}
            </Button>
          ))}
        </div>
      </div>
      {navigationError && (
        <button
          type="button"
          className="mb-4 text-sm text-error-600"
          onClick={retryNavigation}
        >
          {t("mail.navigationFailed")} {t("mail.retry")}
        </button>
      )}
      {state.error && (
        <div role="alert" className="mb-3 flex gap-3 text-error-600">
          <span>{state.error}</span>
          <button
            type="button"
            onClick={() => (dirty ? setAction("reload") : state.reload())}
          >
            {t("mail.retry")}
          </button>
        </div>
      )}
      {uncertain && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void run(() => reconcile(uncertain))}
        >
          {t("mail.publicationRecheck")}
        </Button>
      )}
      {notice && (
        <p role="status" className="mb-3 text-success-600">
          {notice}
        </p>
      )}
      {draft && record && item ? (
        <>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-title-sm font-semibold break-words dark:text-white">
                  {title}
                </h1>
                <span
                  className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${dirty || record.has_draft ? "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"}`}
                >
                  {t(
                    dirty
                      ? "mail.dirty"
                      : record.has_draft
                        ? "mail.draft"
                        : "mail.published",
                  )}
                </span>
                {!editable && (
                  <span className="text-sm">{t("mail.readonly")}</span>
                )}
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                {record.published_version
                  ? t("mail.liveVersion", { version: record.published_version })
                  : t("mail.unpublished")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {editable && (
                <Button
                  size="compact"
                  variant="outline"
                  disabled={blocked}
                  startIcon={
                    <SendIcon className="size-4" aria-hidden="true" />
                  }
                  onClick={() => setSending(true)}
                >
                  {t("mail.testSend")}
                </Button>
              )}
              <Button
                size="compact"
                variant="outline"
                disabled={blocked}
                startIcon={
                  <CompareArrowsIcon className="size-4" aria-hidden="true" />
                }
                onClick={() => setComparing(true)}
              >
                {t("mail.compare")}
              </Button>
              {editable && (
                <Button
                  size="compact"
                  variant="outline"
                  disabled={blocked || !dirty}
                  onClick={() => void state.save(true)}
                >
                  {t("mail.save")}
                </Button>
              )}
              {editable && (
                <Button
                  size="compact"
                  variant="danger"
                  disabled={
                    blocked ||
                    !record.published_version ||
                    (!record.has_draft && !dirty)
                  }
                  startIcon={<UndoIcon className="size-4" aria-hidden="true" />}
                  onClick={() => setAction("discardDraft")}
                >
                  {t("mail.discardDraft")}
                </Button>
              )}
              {publishable && (
                <Button
                  size="compact"
                  disabled={blocked || (!dirty && !record.has_draft)}
                  onClick={publish}
                >
                  {t("mail.publish")}
                </Button>
              )}
            </div>
          </div>
          <div className="mb-4 flex gap-6 border-b border-gray-200 dark:border-gray-700">
            <button
              type="button"
              aria-pressed={!versions}
              className={`border-b-2 px-1 pb-2 text-sm font-medium ${!versions ? "border-brand-500 text-brand-500" : "border-transparent"}`}
              onClick={() => setVersions(undefined)}
            >
              {t("mail.content")}
            </button>
            <button
              type="button"
              aria-pressed={Boolean(versions)}
              className={`border-b-2 px-1 pb-2 text-sm font-medium ${versions ? "border-brand-500 text-brand-500" : "border-transparent"}`}
              disabled={blocked}
              onClick={() =>
                void run(async () => setVersions(await getVersions(id)))
              }
            >
              {t("mail.versions")}
            </button>
          </div>
          {versions ? (
            <section className={panelClass}>
              <h2 className="mb-3 font-semibold">{t("mail.versions")}</h2>
              {!versions.length && <p>{t("mail.noVersions")}</p>}
              {versions.map((v) => (
                <div
                  key={v.version}
                  data-testid="mail-version-row"
                  className="flex flex-wrap items-center gap-3 border-b border-gray-200 py-3 dark:border-gray-700"
                >
                  <strong>v{v.version}</strong>
                  <span className="flex-1">
                    {resolveTemplateName(v, systemLocale, defaultLocale, locales)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void run(async () => {
                        setVersion(await getVersion(id, v.version));
                        setVersionLocale(locale);
                      })
                    }
                  >
                    {t("mail.view")}
                  </Button>
                  {editable && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setRestore(v.version);
                        setAction("restore");
                      }}
                    >
                      {t("mail.restore")}
                    </Button>
                  )}
                </div>
              ))}
            </section>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <section className={panelClass + " grid gap-4"}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold">{t("mail.content")}</h2>
                  <Languages locale={locale} onChange={changeLocale} />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(8rem,35%)] gap-4">
                  <div className="grid gap-1">
                    <label htmlFor="mail-template-name" className="text-sm">
                      {t("mail.name")}
                    </label>
                    <Input
                      id="mail-template-name"
                      value={draft.names[locale] ?? ""}
                      error={!!nameError}
                      hint={nameError}
                      disabled={!editable || busy || !!uncertain}
                      onChange={(event) =>
                        edit({
                          ...draft,
                          names: {
                            ...draft.names,
                            [locale]: event.target.value,
                          },
                        })
                      }
                    />
                  </div>
                  <div className="grid gap-1">
                    <span className="text-sm">{t("mail.category")}</span>
                    <SimpleSelect
                      ariaLabel={t("mail.category")}
                      disabled={!editable || busy || !!uncertain}
                      value={draft.category}
                      onChange={(nextValue) =>
                        edit({
                          ...draft,
                          category: String(nextValue) as MailTemplate["category"],
                        })
                      }
                      options={[
                        "verification",
                        "confirmation",
                        "security",
                        "recovery",
                        "notification",
                      ].map((category) => ({
                        value: category,
                        label: t("mail." + category),
                      }))}
                    />
                  </div>
                </div>
                <div className="grid gap-1">
                  <label htmlFor="mail-template-id" className="text-sm">
                    {t("mail.templateID")}
                  </label>
                  <Input
                    id="mail-template-id"
                    value={draft.template_id}
                    disabled={!canEditTemplateID || busy || !!uncertain}
                    hint={
                      record.published_version && !publishable
                        ? t("mail.templateIDPublishRequired")
                        : publishedTemplateIDChanged
                          ? t("mail.templateIDPublishedChangeHint")
                          : undefined
                    }
                    onChange={(event) =>
                      edit({ ...draft, template_id: event.target.value })
                    }
                  />
                </div>
                <div className="grid gap-1">
                  <label htmlFor="mail-template-subject" className="text-sm">
                    {t("mail.subject")}
                  </label>
                  <Input
                    id="mail-template-subject"
                    value={item.subject}
                    disabled={!editable || busy || !!uncertain}
                    onChange={(e) => textChange("subject", e.target.value)}
                    onSelect={(e) => {
                      slot.current = {
                        field: "subject",
                        start: e.currentTarget.selectionStart ?? 0,
                        end: e.currentTarget.selectionEnd ?? 0,
                      };
                    }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  {(["html", "text"] as const).map((mode) => (
                    <Button
                      size="sm"
                      key={mode}
                      variant={sourceMode === mode ? "primary" : "outline"}
                      onClick={() => setSourceMode(mode)}
                    >
                      {t("mail." + mode)}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`mail-source-${sourceMode}`}
                    className="text-sm font-medium"
                  >
                    {mailLanguageLabel(locale, languages)} ·{" "}
                    {t("mail." + sourceMode)}
                  </label>
                  {editable && sourceMode === "html" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={blocked || !item.html.trim()}
                        onClick={() =>
                          void run(async () => {
                            const [{ format }, html] = await Promise.all([
                              import("prettier/standalone"),
                              import("prettier/plugins/html"),
                            ]);
                            textChange(
                              "html",
                              await format(item.html, {
                                parser: "html",
                                plugins: [html],
                                printWidth: 100,
                              }),
                            );
                          })
                        }
                      >
                        {t("mail.formatHTML")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={blocked}
                        onClick={() =>
                          setParam({
                            original: "",
                            slot:
                              slot.current.field === "html"
                                ? { ...slot.current }
                                : { field: "html", start: 0, end: 0 },
                          })
                        }
                      >
                        {t("mail.insertParameter")}
                      </Button>
                    </div>
                  )}
                </div>
                {(["html", "text"] as const).map((f) => (
                  <textarea
                    key={f}
                    id={`mail-source-${f}`}
                    aria-label={t("mail." + f)}
                    className={
                      sourceMode === f
                        ? "font-mono w-full rounded-lg border border-gray-300 bg-transparent p-3 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                        : "sr-only"
                    }
                    rows={18}
                    spellCheck={false}
                    tabIndex={sourceMode === f ? undefined : -1}
                    value={item[f]}
                    readOnly={!editable || busy || !!uncertain}
                    onFocus={() => setSourceMode(f)}
                    onSelect={(e) => {
                      slot.current = {
                        field: f,
                        start: e.currentTarget.selectionStart,
                        end: e.currentTarget.selectionEnd,
                      };
                    }}
                    onChange={(e) => textChange(f, e.target.value)}
                  />
                ))}
                {editable && sourceMode === "html" && (
                  <div className="flex flex-wrap gap-2">
                    {allParameters(item).map((key) => (
                      <Button
                        key={key}
                        size="sm"
                        variant="outline"
                        aria-label={t("mail.locate", { name: key })}
                        onClick={() =>
                          setParam({ original: key, slot: { ...slot.current } })
                        }
                      >
                        <code>{key}</code>
                        <span className="text-gray-500 dark:text-gray-400">
                          ·{" "}
                          {item.preview_values[key] ?? t("mail.missingPreview")}
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </section>
              <section className={panelClass + " flex min-w-0 flex-col gap-4"}>
                <Preview
                  item={item}
                  locale={locale}
                  showDevices
                  viewport={viewport}
                  onViewportChange={changeViewport}
                />
              </section>
            </div>
          )}
          {comparing && (
            <Comparison
              draft={draft}
              dirty={dirty}
              onClose={() => setComparing(false)}
            />
          )}
          {editable && sending && (
            <TestSend
              id={id}
              content={draft.content}
              initial={locale}
              close={() => setSending(false)}
            />
          )}
          {editable && param !== undefined && (
            <Parameters
              content={draft.content}
              locale={locale}
              original={param.original}
              slot={param.slot}
              save={(content) => edit({ ...draft, content })}
              close={() => setParam(undefined)}
            />
          )}
          {version && (
            <MailDialog
              title={
                resolveTemplateName(
                  version,
                  versionLocale,
                  defaultLocale,
                  locales,
                ) +
                " · v" +
                version.version
              }
              close={() => setVersion(undefined)}
              footer={
                <Button variant="outline" onClick={() => setVersion(undefined)}>
                  {t("mail.close")}
                </Button>
              }
            >
              <Languages locale={versionLocale} onChange={setVersionLocale} />
              <Preview
                item={version.content[versionLocale] ?? emptyTranslation()}
                locale={versionLocale}
              />
            </MailDialog>
          )}
        </>
      ) : (
        !state.error && (
          <div aria-busy="true" aria-label={t("mail.loading")}>
            <div
              className="mb-5 flex flex-wrap justify-between gap-4"
              aria-hidden="true"
            >
              <div className="grid gap-2">
                <div className={skeletonClass + " h-7 w-52"} />
                <div className={skeletonClass + " h-4 w-28"} />
              </div>
              <div className="flex gap-2">
                {(editable
                  ? ["testSend", "compare", "save", "discardDraft"]
                  : ["compare"]
                )
                  .concat(publishable ? ["publish"] : [])
                  .map((control) => (
                    <div
                      key={control}
                      className={skeletonClass + " h-11 w-24"}
                    />
                  ))}
              </div>
            </div>
            <div
              className="mb-4 flex gap-6 border-b border-gray-200 pb-2 dark:border-gray-700"
              aria-hidden="true"
            >
              <div className={skeletonClass + " h-5 w-20"} />
              <div className={skeletonClass + " h-5 w-20"} />
            </div>
            <div className="grid gap-4 xl:grid-cols-2" aria-hidden="true">
              <div className={panelClass + " grid gap-4"}>
                <div className="flex items-center justify-between">
                  <div className={skeletonClass + " h-5 w-24"} />
                  <div className={skeletonClass + " h-11 w-40"} />
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(8rem,35%)] gap-4">
                  <div className={skeletonClass + " h-16"} />
                  <div className={skeletonClass + " h-16"} />
                </div>
                <div className={skeletonClass + " h-16"} />
                <div className={skeletonClass + " h-16"} />
                <div className={skeletonClass + " h-11 w-44"} />
                <div className={skeletonClass + " h-8 w-32"} />
                <div className={skeletonClass + " h-[24rem]"} />
              </div>
              <div className={panelClass + " flex flex-col gap-4"}>
                <div className="flex items-center justify-between">
                  <div className={skeletonClass + " h-5 w-36"} />
                  <div className={skeletonClass + " h-11 w-26"} />
                </div>
                <div className={skeletonClass + " h-7 w-40"} />
                <div className={skeletonClass + " min-h-80 flex-1"} />
              </div>
            </div>
          </div>
        )
      )}
      {action && (
        <ConfirmAction
          title={t(
            "mail." +
              {
                publish: "publishConfirm",
                discardDraft: "discardDraftConfirm",
                restore: "restoreConfirm",
                back: "unsaved",
                reload: "unsaved",
                navigate: "unsaved",
              }[action],
          )}
          action={t(
            "mail." +
              (action === "back" || action === "reload" || action === "navigate"
                ? "discard"
                : action),
          )}
          onConfirm={() => void confirm()}
          onCancel={() => setAction(undefined)}
        />
      )}
    </>
  );
}
