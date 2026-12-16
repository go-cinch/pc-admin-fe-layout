import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getVersion,
  type MailTemplate,
  type MailVersion,
} from "@/api/mailTemplates";
import Switch from "@/components/form/switch/Switch";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { ArrowDownIcon, ArrowUpIcon } from "@/icons";
import { usePublicCatalog } from "@/i18n/catalog";
import {
  emptyTranslation,
  enabledMailLanguages,
  mailLanguageLabel,
  normalizeNames,
} from "./content";
import { compareLines } from "./line-diff";

function format(value: string | Record<string, string> | undefined) {
  if (typeof value === "string") return value;
  if (!value) return "";
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
    ),
    null,
    2,
  );
}

export default function Comparison({
  draft,
  dirty,
  onClose,
}: {
  draft: MailTemplate;
  dirty: boolean;
  onClose: () => void;
}) {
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
  const [previous, setPrevious] = useState<MailVersion | null>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState(-1);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [compact, setCompact] = useState(true);
  const focusRows = useRef<Array<HTMLDivElement | null>>([]);
  useEffect(() => {
    let active = true;
    setError("");
    setCurrent(-1);
    if (!draft.published_version) {
      setPrevious(null);
      return;
    }
    setPrevious(undefined);
    getVersion(draft.id, draft.published_version)
      .then((version) => {
        if (active) setPrevious(version);
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [draft.id, draft.published_version, attempt]);
  const fields = useMemo(() => {
    const allLocales = [
      ...new Set([
        ...locales,
        ...Object.keys(draft.names ?? {}),
        ...Object.keys(previous?.names ?? {}),
        ...Object.keys(draft.content ?? {}),
        ...Object.keys(previous?.content ?? {}),
      ]),
    ];
    const draftNames = normalizeNames(draft.names, allLocales, draft.name);
    const previousNames = previous
      ? normalizeNames(previous.names, allLocales, previous.name)
      : {};
    const candidates: Array<{
      name: string;
      locale: string;
      before: string;
      after: string;
    }> = [
      {
        name: "category",
        locale: "",
        before: previous?.category ?? "",
        after: draft.category,
      },
    ];
    for (const locale of allLocales) {
      candidates.push({
        name: "name",
        locale,
        before: previousNames[locale] ?? "",
        after: draftNames[locale] ?? "",
      });
      const prevItem = previous?.content?.[locale] ?? emptyTranslation();
      const nextItem = draft.content?.[locale] ?? emptyTranslation();
      for (const key of [
        "subject",
        "html",
        "text",
        "preview_values",
      ] as const) {
        candidates.push({
          name: key === "preview_values" ? "previewValues" : key,
          locale,
          before: previous ? format(prevItem[key]) : "",
          after: format(nextItem[key]),
        });
      }
    }
    let count = 0;
    const differences = candidates
      .filter(({ before, after }) => before !== after)
      .map((field) => ({
        ...field,
        lines: compareLines(field.before, field.after).map((line) => ({
          ...line,
          change: line.changed ? count++ : undefined,
        })),
      }));
    return { differences, count };
  }, [draft, previous, locales]);
  function navigate(direction: number) {
    if (!fields.count) return;
    const index =
      current < 0 && direction < 0
        ? fields.count - 1
        : (current + direction + fields.count) % fields.count;
    setCurrent(index);
    focusRows.current[index]?.scrollIntoView({ block: "center" });
  }
  const loading = !error && previous === undefined;
  return (
    <Modal
      isOpen
      ariaLabel={t("mail.compare")}
      onClose={onClose}
      closeLabel={t("mail.close")}
      className="mx-4 w-full max-w-[1200px]"
    >
      <div className="flex max-h-[85vh] flex-col">
        <h2 className="px-6 py-4 pe-14 text-xl font-semibold">{t("mail.compare")}</h2>
        {error ? (
          <div role="alert" className="flex items-center gap-3 p-6">
            {error}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {t("mail.retry")}
            </Button>
          </div>
        ) : (
          <div className="min-h-0 overflow-auto px-6 pb-6" aria-busy={loading}>
            <header className="sticky top-0 z-10 space-y-3 bg-white py-2 dark:bg-gray-900">
              <div className="flex flex-wrap justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t("mail.previousChange")}
                    disabled={loading || !fields.count}
                    onClick={() => navigate(-1)}
                  >
                    <ArrowUpIcon className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t("mail.nextChange")}
                    disabled={loading || !fields.count}
                    onClick={() => navigate(1)}
                  >
                    <ArrowDownIcon className="size-4" aria-hidden="true" />
                  </Button>
                  <span className="text-sm" role="status" aria-live="polite">
                    {t("mail.changePosition", {
                      current: current + 1,
                      total: fields.count,
                    })}
                  </span>
                  <span className="text-sm">
                    {t("mail.changedFields", {
                      count: fields.differences.length,
                    })}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Switch
                    label={t("mail.foldUnchangedContent")}
                    checked={compact}
                    onChange={setCompact}
                  />
                  <Switch
                    label={t("mail.showUnchangedLines")}
                    checked={showUnchanged}
                    onChange={setShowUnchanged}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={() => setAttempt((n) => n + 1)}
                  >
                    {t("mail.refreshDiff")}
                  </Button>
                </div>
              </div>
              {previous === null && (
                <p className="rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-500/10">
                  {t("mail.diffFirstPublish")}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 border-b border-gray-200 pb-2 text-sm font-medium dark:border-gray-700">
                <span>
                  {previous
                    ? t("mail.publishedBaseline", { version: previous.version })
                    : t("mail.noPublishedVersion")}
                </span>
                <span>
                  {t("mail.currentDraft")}
                  {dirty && (
                    <span className="ms-2 text-warning-600">
                      {t("mail.dirty")}
                    </span>
                  )}
                </span>
              </div>
            </header>
            {loading ? (
              <div
                className="space-y-4 py-3"
                role="status"
                aria-label={t("mail.loading")}
              >
                {[1, 2].map((section) => (
                  <div
                    key={section}
                    className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
                  >
                    <div className="bg-gray-50 px-3 py-2 dark:bg-gray-800">
                      <div className="h-4 w-36 rounded bg-gray-200 motion-safe:animate-pulse dark:bg-gray-700" />
                    </div>
                    <div className="divide-y divide-gray-100 dark:divide-gray-800">
                      {[1, 2, 3].map((row) => (
                        <div key={row} className="grid grid-cols-2 gap-2 px-2 py-2">
                          <div className="flex items-center gap-2">
                            <div className="h-3 w-6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            <div className="h-3 flex-1 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="h-3 w-6 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            <div className="h-3 flex-1 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {!fields.differences.length && (
                  <p className="py-8 text-center">
                    {t("mail.noContentDifferences")}
                  </p>
                )}
                {fields.differences.map(({ name, locale, lines }) => {
                  const caption = locale
                    ? mailLanguageLabel(locale, languages) +
                      " · " +
                      t("mail." + name)
                    : t("mail." + name);
                  return (
                    <section
                      key={locale + ":" + name}
                      aria-label={caption}
                      className="mb-4 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
                    >
                      <h3 className="bg-gray-50 px-3 py-2 text-sm font-semibold dark:bg-gray-800">
                        {caption}
                      </h3>
                      {lines
                        .filter((line) => showUnchanged || line.changed)
                        .map(({ before, after, change, changed }, index) => (
                          <div
                            key={index}
                            className={`font-mono grid grid-cols-2 text-xs ${change !== undefined && current === change ? "ring-1 ring-brand-500 ring-inset" : ""}`}
                            ref={
                              change === undefined
                                ? undefined
                                : (element) => {
                                    focusRows.current[change] = element;
                                  }
                            }
                          >
                            {(["removed", "added"] as const).map((side) => {
                              const value = side === "removed" ? before : after;
                              const tint =
                                changed && value
                                  ? side === "removed"
                                    ? "bg-error-50 dark:bg-error-500/10"
                                    : "bg-success-50 dark:bg-success-500/10"
                                  : "";
                              return (
                                <div
                                  key={side}
                                  data-diff-side={
                                    changed && value ? side : undefined
                                  }
                                  className={`grid min-w-0 grid-cols-[2rem_1rem_minmax(0,1fr)] gap-1 px-2 py-1 ${tint}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="text-right tabular-nums opacity-60"
                                  >
                                    {value?.number}
                                  </span>
                                  <span aria-hidden="true">
                                    {changed && value
                                      ? side === "removed"
                                        ? "−"
                                        : "+"
                                      : ""}
                                  </span>
                                  <code className="break-all whitespace-pre-wrap">
                                    {value ? (
                                      <DiffText
                                        text={value.text}
                                        other={
                                          side === "removed"
                                            ? after?.text
                                            : before?.text
                                        }
                                        compact={compact}
                                      />
                                    ) : (
                                      "—"
                                    )}
                                  </code>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                    </section>
                  );
                })}
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function DiffText({
  text,
  other,
  compact,
}: {
  text: string;
  other?: string;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (!compact || expanded || !other || text === other || text.length < 160)
    return text;
  let first = 0;
  const sharedLength = Math.min(text.length, other.length);
  while (first < sharedLength && text[first] === other[first]) first++;
  let last = 0;
  while (
    last < sharedLength - first &&
    text.at(-last - 1) === other.at(-last - 1)
  )
    last++;
  const prefix = first > 80 ? first - 24 : 0;
  const suffix = last > 80 ? last - 24 : 0;
  if (!prefix && !suffix) return text;
  return (
    <>
      {prefix > 0 && (
        <button
          type="button"
          className="px-1 text-brand-500"
          aria-label={t("mail.expandUnchangedCharacters", { count: prefix })}
          onClick={() => setExpanded(true)}
        >
          {t("mail.foldedCharacters", { count: prefix })}
        </button>
      )}
      {text.slice(prefix, text.length - suffix)}
      {suffix > 0 && (
        <button
          type="button"
          className="px-1 text-brand-500"
          aria-label={t("mail.expandUnchangedCharacters", { count: suffix })}
          onClick={() => setExpanded(true)}
        >
          {t("mail.foldedCharacters", { count: suffix })}
        </button>
      )}
    </>
  );
}
