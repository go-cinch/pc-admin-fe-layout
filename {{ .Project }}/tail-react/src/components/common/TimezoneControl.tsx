import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ClockIcon, GlobeIcon } from "@/icons";
import SearchableSelect from "@/pages/System/SearchableSelect";
import {
  setAdminTimezone,
  searchTimezones,
  useSelectedTimezone,
} from "@/utils/admin/timezone";
import { jsonRequest } from "@/api/client";

export default function TimezoneControl({
  className,
  authenticated = false,
  caption = false,
}: {
  className: string;
  authenticated?: boolean;
  caption?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const timezone = useSelectedTimezone();
  const [error, setError] = useState("");
  const id = authenticated ? "account-timezone" : "login-timezone";
  const Icon = authenticated ? ClockIcon : GlobeIcon;
  return (
    <details className="relative">
      <summary
        role="button"
        className={className + " cursor-pointer list-none"}
        aria-label={t("header.timezone", { timezone })}
      >
        <Icon aria-hidden="true" className={authenticated ? "size-5" : "size-4"} />
        {caption && t("header.chooseTimezone")}
      </summary>
      <div className="absolute end-0 z-9999 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-4 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
        <label
          htmlFor={id}
          className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          {t("header.chooseTimezone")}
        </label>
        <SearchableSelect
          id={id}
          name={id}
          value={timezone}
          initialOptions={[{ value: timezone, label: timezone }]}
          onSearch={async (query) => {
            try {
              const choices = await searchTimezones(
                query,
                i18n.language.startsWith("zh") ? "zh-CN" : "en-US",
              );
              setError("");
              return choices;
            } catch (err) {
              setError(
                err instanceof Error ? err.message : t("errors.network"),
              );
              return [];
            }
          }}
          onChange={async (value) => {
            const zone = typeof value === "string" ? value : "local";
            try {
              if (authenticated)
                await jsonRequest("/info", "PATCH", {
                  metadata: { timezone: zone },
                });
              else localStorage.setItem("tail-react:anonymous-timezone", zone);
              setAdminTimezone(zone);
              setError("");
            } catch (err) {
              setError(
                err instanceof Error ? err.message : t("errors.network"),
              );
            }
          }}
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-error-500">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
