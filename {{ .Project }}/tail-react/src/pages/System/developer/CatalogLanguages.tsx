import { useTranslation } from "react-i18next";
import { InfoIcon } from "@/icons";
import SimpleSelect from "../SimpleSelect";
import type { Catalog } from "./catalog-model";
import { fieldClass } from "./ResourceEditor";

interface Props {
  catalog: Catalog;
  disabled: boolean;
  onChange: (mutate: (document: Catalog) => void) => void;
}

export default function CatalogLanguages({ catalog, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const localeOptions = catalog.locales
    .filter((locale) => locale.enabled)
    .map((locale) => ({
      value: locale.tag,
      label: `${locale.name} (${locale.tag})`,
    }));

  return (
    <section className="mx-auto max-w-[1200px] pt-1 pb-3" aria-label={d("languages")}>
      <header className="mb-6">
        <h2 className="text-lg font-semibold leading-6 text-gray-900 dark:text-white/95">
          {d("languages")}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
          {d("languagesDescription")}
        </p>
      </header>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-6 border-b border-gray-200 pb-6 dark:border-gray-800">
        <div className="min-w-0">
          <label
            htmlFor="catalog-default-locale"
            className="block text-sm font-medium text-gray-900 dark:text-white/90"
          >
            {d("defaultLocale")}
          </label>
          <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
            {d("defaultLocaleHint")}
          </p>
        </div>
        <div className="w-full min-w-0 sm:w-[280px] sm:shrink-0">
          <SimpleSelect
            id="catalog-default-locale"
            ariaLabel={d("defaultLocale")}
            disabled={disabled}
            value={catalog.default_locale}
            options={localeOptions}
            onChange={(value) =>
              onChange((document) => {
                document.default_locale = String(value);
              })
            }
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {catalog.locales.map((locale, index) => {
          const isDefault = catalog.default_locale === locale.tag;
          return (
            <article
              key={locale.tag}
              className={`min-w-0 rounded-xl border p-6 transition-colors ${
                isDefault
                  ? "border-[var(--color-brand-solid)] bg-white dark:border-[var(--color-brand-text)] dark:bg-gray-900"
                  : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
              }`}
            >
              <header className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-tint-bg)] text-[22px] font-medium text-[var(--color-brand-text)]"
                  >
                    {locale.tag === "zh-CN" ? "文" : "Aa"}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold leading-6 text-gray-900 dark:text-white/90">
                      {locale.tag === "zh-CN" ? d("zh") : "English"}
                    </h3>
                    <code className="text-xs whitespace-nowrap text-gray-500 dark:text-gray-400">
                      {locale.tag}
                    </code>
                  </div>
                </div>
                {isDefault && (
                  <span className="inline-flex shrink-0 items-center rounded-md border border-[var(--color-brand-tint-border)] bg-[var(--color-brand-tint-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-brand-text)]">
                    {d("defaultLocale")}
                  </span>
                )}
              </header>

              <div className="mt-6">
                <label
                  htmlFor={`catalog-language-name-${locale.tag}`}
                  className="mb-2 block text-[13px] font-medium text-gray-800 dark:text-gray-200"
                >
                  {d("languageName")}
                </label>
                <input
                  id={`catalog-language-name-${locale.tag}`}
                  type="text"
                  disabled={disabled}
                  aria-label={`${d("languageName")} ${locale.tag}`}
                  className={fieldClass}
                  value={locale.name}
                  onChange={(event) =>
                    onChange((document) => {
                      document.locales[index].name = event.target.value;
                    })
                  }
                />
              </div>
            </article>
          );
        })}
      </div>

      <p className="mt-5 flex items-start gap-2 text-[13px] text-gray-500 dark:text-gray-400">
        <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{d("languageHint")}</span>
      </p>
    </section>
  );
}
