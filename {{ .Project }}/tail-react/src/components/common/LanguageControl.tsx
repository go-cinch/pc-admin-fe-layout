import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { writeTailLoginPagePreferences } from "@/utils/pendingTheme";
import { ChevronLeftIcon, LanguagesIcon } from "@/icons";
import { clearUserInfoCache } from "@/api/auth";
import { jsonRequest } from "@/api/client";

const defaults = [
  { tag: "zh-CN", name: "简体中文", enabled: true },
  { tag: "en-US", name: "English", enabled: true },
];
export default function LanguageControl({
  className,
  authenticated = false,
  caption = false,
}: {
  className: string;
  authenticated?: boolean;
  caption?: boolean;
}) {
  const { t } = useTranslation(),
    { options } = useAuth(),
    { language, setLanguage } = useLanguage();
  const menu = useRef<HTMLDetailsElement>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const choices = (options?.locales ?? defaults).filter(
    (x) => x.enabled && (x.tag === "zh-CN" || x.tag === "en-US"),
  );
  const currentChoice =
    choices.find((item) => language === item.tag.split("-")[0]) ?? choices[0];
  return (
    <details
      className="relative"
      ref={menu}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && menu.current) {
          menu.current.open = false;
          menu.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        className={className + " cursor-pointer list-none"}
        role="button"
        aria-haspopup="menu"
        aria-label={t(
          authenticated ? "header.language" : "authControls.language",
        )}
      >
        {caption ? (
          <>
            <span>{t("header.language")}</span>
            <span className="flex items-center gap-1.5 text-sm font-normal text-gray-500 dark:text-gray-400">
              <span>{currentChoice?.name ?? language}</span>
              <ChevronLeftIcon aria-hidden="true" className="size-4 rotate-180" />
            </span>
          </>
        ) : (
          <LanguagesIcon aria-hidden="true" className={authenticated ? "size-4.5" : "size-4"} />
        )}
      </summary>
      <div
        role="menu"
        className="absolute end-0 z-9999 mt-2 min-w-36 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900"
      >
        {choices.map((item) => (
          <button
            type="button"
            role="menuitem"
            key={item.tag}
            lang={item.tag}
            disabled={busy}
            aria-current={
              language === item.tag.split("-")[0] ? "true" : undefined
            }
            onClick={async () => {
              setBusy(true);
              setError("");
              const next = item.tag === "zh-CN" ? "zh" : "en";
              try {
                if (authenticated) {
                  await jsonRequest("/info", "PATCH", {
                    metadata: { language: item.tag },
                  });
                  clearUserInfoCache();
                } else
                  localStorage.setItem("tail-react:anonymous-language", next);
                writeTailLoginPagePreferences({ language: item.tag });
                setLanguage(next);
                if (menu.current) menu.current.open = false;
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : t("errors.network"),
                );
              } finally {
                setBusy(false);
              }
            }}
            className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-gray-100 aria-current:bg-[var(--color-brand-tint-bg)] aria-current:font-medium aria-current:text-[var(--color-brand-text)] dark:hover:bg-gray-800"
          >
            {item.name}
          </button>
        ))}
        {error && (
          <p role="alert" className="p-2 text-sm text-error-600">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
