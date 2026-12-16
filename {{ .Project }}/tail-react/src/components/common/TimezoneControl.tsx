import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeftIcon, GlobeIcon, SearchIcon } from "@/icons";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { clearUserInfoCache } from "@/api/auth";
import { jsonRequest } from "@/api/client";
import {
  TIMEZONE_REGIONS,
  formatTimezoneOffset,
  formatTimezoneTime,
  getCachedTimezones,
  getTimezoneName,
  loadTimezones,
  setAdminTimezone,
  useSelectedTimezone,
  type TimezoneChoice,
} from "@/utils/admin/timezone";
import { writeTailLoginPagePreferences } from "@/utils/pendingTheme";

export default function TimezoneControl({
  className = "",
  authenticated = false,
  caption = false,
  settingsEntry = false,
  onTriggerClick,
}: {
  className?: string;
  authenticated?: boolean;
  caption?: boolean;
  settingsEntry?: boolean;
  onTriggerClick?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const timezone = useSelectedTimezone();
  const id = useId();

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(timezone);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<string>("All");
  const [choices, setChoices] = useState<TimezoneChoice[]>(() =>
    getCachedTimezones(),
  );
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const requestVersion = useRef(0);

  const locale = i18n.language;

  const ensureCurrentIncluded = useCallback(
    (items: TimezoneChoice[], currentZone: string) => {
      if (!currentZone || items.some((item) => item.value === currentZone)) {
        return items;
      }
      return [
        ...items,
        {
          value: currentZone,
          name: { "en-US": currentZone, "zh-CN": currentZone },
          enabled: true,
          sort: 9999,
          region: "Other",
        },
      ];
    },
    [],
  );

  // Preload cached names for settingsEntry so it displays localized name + offset right away
  useEffect(() => {
    if (!settingsEntry || choices.length > 0) return;
    let active = true;
    void loadTimezones()
      .then((items) => {
        if (active) setChoices(ensureCurrentIncluded(items, timezone));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settingsEntry, choices.length, ensureCurrentIncluded, timezone]);

  const fetchOptions = useCallback(
    async (force = false) => {
      const version = ++requestVersion.current;
      setLoading(true);
      setFailed(false);
      setError("");
      try {
        const items = await loadTimezones(force);
        if (version === requestVersion.current) {
          setChoices(ensureCurrentIncluded(items, timezone));
        }
      } catch {
        if (version === requestVersion.current) {
          setFailed(true);
        }
      } finally {
        if (version === requestVersion.current) {
          setLoading(false);
        }
      }
    },
    [ensureCurrentIncluded, timezone],
  );

  useEffect(() => {
    if (!open) return;
    setSelected(timezone);
    setQuery("");
    setRegion("All");
    setError("");
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    void fetchOptions(false);
    const ref = requestVersion;
    return () => {
      ref.current++;
      window.clearInterval(timer);
    };
  }, [open, timezone, fetchOptions]);

  const currentItem = useMemo<Pick<TimezoneChoice, "value" | "name">>(
    () =>
      choices.find((item) => item.value === timezone) ?? {
        value: timezone,
        name: { "en-US": timezone, "zh-CN": timezone },
      },
    [choices, timezone],
  );

  const selectedItem = useMemo(
    () => choices.find((item) => item.value === selected),
    [choices, selected],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return choices.filter((item) => {
      const itemRegion = item.region || "Other";
      if (region !== "All" && itemRegion !== region) return false;
      if (!keyword) return true;
      return [
        item.value,
        ...Object.values(item.name || {}),
        itemRegion,
        formatTimezoneOffset(item.value, now),
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [choices, query, region, now]);

  const currentOffset = formatTimezoneOffset(currentItem.value, now);
  const currentName = getTimezoneName(currentItem, locale);

  const handleOpen = () => {
    onTriggerClick?.();
    setOpen(true);
  };

  const handleSave = async () => {
    if (!selected || loading || failed || selected === timezone) return;
    setSaving(true);
    setError("");
    try {
      if (authenticated) {
        await jsonRequest("/info", "PATCH", {
          metadata: { timezone: selected },
        });
        clearUserInfoCache();
      } else {
        localStorage.setItem("tail-react:anonymous-timezone", selected);
      }
      writeTailLoginPagePreferences({ timezone: selected });
      setAdminTimezone(selected);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.network"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {settingsEntry ? (
        <button
          type="button"
          data-testid="settings-timezone"
          aria-label={`${t("timezone.title")}: ${currentName} ${currentOffset}`}
          onClick={handleOpen}
          className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2.5 text-sm transition hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800/70"
        >
          <span className="font-medium text-gray-800 dark:text-gray-200">
            {t("timezone.label")}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 text-right">
              <span className="block truncate font-medium text-gray-900 dark:text-white">
                {currentName}
              </span>
              <span className="block text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {currentOffset}
              </span>
            </span>
            <ChevronLeftIcon
              aria-hidden="true"
              className="size-4 shrink-0 rotate-180 text-gray-400"
            />
          </span>
        </button>
      ) : (
        <button
          type="button"
          className={className}
          aria-label={t("header.timezone", {
            timezone: `${currentName} ${currentOffset}`.trim(),
          })}
          title={`${t("timezone.title")} · ${currentName} (${currentOffset})`}
          onClick={handleOpen}
        >
          <GlobeIcon aria-hidden="true" className="size-4 shrink-0" />
          {caption && <span>{t("timezone.title")}</span>}
        </button>
      )}

      <Modal
        isOpen={open}
        onClose={() => !saving && setOpen(false)}
        ariaLabel={t("timezone.title")}
        closeLabel={t("common.close")}
        className="w-[620px] max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 bg-white shadow-theme-xl dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="px-6 pt-6 pb-4">
          <h2 className="pr-10 text-lg font-semibold text-gray-900 dark:text-white">
            {t("timezone.title")}
          </h2>

          <div className="relative mt-4">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t("timezone.search")}
              placeholder={t("timezone.search")}
              className="h-10 w-full rounded-lg border border-gray-300 bg-transparent pr-3 pl-9 text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-gray-500"
            />
          </div>

          <div
            className="mt-3 flex flex-wrap gap-1"
            role="group"
            aria-label={t("timezone.region")}
          >
            {TIMEZONE_REGIONS.map((item) => {
              const active = region === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRegion(item)}
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    active
                      ? "bg-brand-500/10 font-medium text-brand-600 dark:bg-brand-500/20 dark:text-brand-300"
                      : "text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  }`}
                >
                  {t(`timezone.regions.${item}`)}
                </button>
              );
            })}
          </div>

          <div className="mt-3 mb-2 flex items-center justify-between gap-2 px-3 text-xs text-gray-500 dark:text-gray-400">
            <span>
              {t("timezone.common")}
              {!loading && !failed ? ` · ${filtered.length}` : ""}
            </span>
            <span>{t("timezone.offset")}</span>
          </div>

          <div
            className="h-[324px] overflow-y-auto pr-1"
            aria-busy={loading}
          >
            {loading ? (
              <div
                className="space-y-1.5"
                role="status"
                aria-label={t("common.loading")}
              >
                {Array.from({ length: 5 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex min-h-16 animate-pulse items-center gap-3 rounded-lg border border-transparent bg-gray-100/80 px-3 py-2 motion-reduce:animate-none dark:bg-gray-800/70"
                  >
                    <div className="size-4 shrink-0 rounded-full bg-gray-200 dark:bg-gray-700" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-32 rounded bg-gray-200 dark:bg-gray-700" />
                      <div className="h-3 w-44 rounded bg-gray-200/80 dark:bg-gray-700/80" />
                    </div>
                    <div className="h-3.5 w-20 rounded bg-gray-200 dark:bg-gray-700" />
                  </div>
                ))}
              </div>
            ) : failed ? (
              <div
                className="flex h-full flex-col items-center justify-center gap-3 text-sm text-gray-500 dark:text-gray-400"
                role="alert"
              >
                <span>{t("timezone.loadFailed")}</span>
                <button
                  type="button"
                  onClick={() => void fetchOptions(true)}
                  className="rounded-lg border border-brand-500/40 px-4 py-2 text-sm font-medium text-brand-600 transition hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                >
                  {t("timezone.retry")}
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div
                className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400"
                role="status"
              >
                {t("timezone.empty")}
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label={t("timezone.common")}
                className="space-y-1"
              >
                {filtered.map((item) => {
                  const isSelected = selected === item.value;
                  const itemOffset = formatTimezoneOffset(item.value, now);
                  const radioId = `${id}-${item.value}`;
                  return (
                    <label
                      key={item.value}
                      htmlFor={radioId}
                      className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 transition-colors ${
                        isSelected
                          ? "border-brand-500/40 bg-brand-500/8 dark:border-brand-400/40 dark:bg-brand-500/15"
                          : "border-transparent hover:bg-gray-100/80 dark:hover:bg-gray-800/70"
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name={`${id}-tz`}
                        value={item.value}
                        checked={isSelected}
                        onChange={() => setSelected(item.value)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          isSelected
                            ? "border-brand-500 bg-brand-500"
                            : "border-gray-300 bg-transparent dark:border-gray-600"
                        }`}
                      >
                        {isSelected && (
                          <span className="size-1.5 rounded-full bg-white" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                          {getTimezoneName(item, locale)}
                        </span>
                        <span className="block break-all text-xs text-gray-500 dark:text-gray-400">
                          {item.value}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-xs tabular-nums sm:text-sm ${
                          isSelected
                            ? "font-medium text-brand-600 dark:text-brand-300"
                            : "text-gray-600 dark:text-gray-300"
                        }`}
                      >
                        {itemOffset}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {selectedItem && !loading && !failed && (
            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-100/80 px-3.5 py-3 dark:bg-gray-800/70"
              aria-live="polite"
            >
              <div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  {t("timezone.selected")}
                </div>
                <div className="mt-0.5 text-sm font-medium text-gray-900 dark:text-white">
                  {getTimezoneName(selectedItem, locale)} ·{" "}
                  <span className="tabular-nums">
                    {formatTimezoneOffset(selected, now)}
                  </span>
                </div>
              </div>
              <span
                className="text-sm font-medium tabular-nums text-gray-700 dark:text-gray-200"
                aria-live="off"
              >
                {formatTimezoneTime(selected, now)}
              </span>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 text-sm text-error-600 dark:text-error-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {t("timezone.dst")}
          </span>
          <div className="ms-auto flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                saving || loading || failed || !selected || selected === timezone
              }
              onClick={() => void handleSave()}
            >
              {t("common.save")}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
