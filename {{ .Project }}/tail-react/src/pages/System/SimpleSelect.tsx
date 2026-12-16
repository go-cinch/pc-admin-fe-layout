import { ChevronDownIcon, CloseLineIcon } from "@/icons";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface Option {
  label: string;
  value: number | string;
}

interface Props {
  ariaLabel?: string;
  testId?: string;
  className?: string;
  id?: string;
  name?: string;
  compact?: boolean;
  multiple?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  onChange: (value: number | string) => void;
  options: Option[];
  placeholder?: string;
  value: number | string;
}

export default function SimpleSelect({
  ariaLabel,
  testId,
  className = "",
  id,
  name,
  compact = false,
  multiple = false,
  clearable = false,
  disabled = false,
  onChange,
  options,
  placeholder,
  value,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const values = multiple
    ? String(value).split(",").filter(Boolean)
    : [String(value)];
  const selected = options.filter((option) =>
    values.includes(String(option.value)),
  );
  const showClear = clearable && !disabled && Boolean(value);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div
      data-testid={testId}
      className={`group relative ${className}`}
      ref={rootRef}
    >
      <div
        className={
          multiple
            ? "flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-gray-300 px-1 focus-within:border-brand-300 focus-within:ring-2 focus-within:ring-brand-500/10 dark:border-gray-700"
            : undefined
        }
      >
        {multiple &&
          selected.map((option) => (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded border border-gray-200 bg-gray-100 px-1.5 text-xs dark:border-gray-700 dark:bg-gray-800"
              key={option.value}
            >
              {option.label}
              <button
                aria-label={t("select.remove", { value: option.label })}
                className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                disabled={disabled}
                onClick={() =>
                  onChange(
                    values
                      .filter((item) => item !== String(option.value))
                      .join(","),
                  )
                }
                type="button"
              >
                <CloseLineIcon aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
        <button
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-expanded={open}
          aria-label={ariaLabel}
          className={`flex min-w-0 flex-1 items-center justify-between gap-2 text-start text-sm text-gray-800 transition focus:outline-hidden disabled:opacity-60 dark:text-white/90 ${
            multiple
              ? `min-h-7 px-1 ${showClear ? "pe-7" : ""}`
              : `w-full border border-gray-300 bg-white hover:border-brand-300 focus:border-brand-300 focus:ring-2 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 ${compact ? `h-8 rounded-md ps-2.5 ${showClear ? "pe-8" : "pe-2"}` : `h-11 rounded-lg py-2.5 ps-4 ${showClear ? "pe-9" : "pe-3"} shadow-theme-xs`}`
          }`}
          id={id}
          disabled={disabled}
          name={name}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              requestAnimationFrame(() =>
                rootRef.current
                  ?.querySelector<HTMLElement>("[role='option']")
                  ?.focus(),
              );
            }
          }}
          role="combobox"
          type="button"
        >
          <span
            className={
              selected.length
                ? "truncate"
                : "truncate text-gray-500 dark:text-gray-400"
            }
          >
            {multiple && selected.length
              ? ""
              : selected[0]?.label || placeholder}
          </span>
          {!showClear && (
            <ChevronDownIcon
              className={`size-4 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
            />
          )}
        </button>
      </div>
      {showClear && (
        <button
          aria-label={t("select.clear")}
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 transition hover:text-error-500 dark:text-gray-400 dark:hover:text-error-400"
          onClick={() => onChange("")}
          type="button"
        >
          <CloseLineIcon aria-hidden="true" className="size-4" />
        </button>
      )}
      {open && !disabled && (
        <div
          aria-multiselectable={multiple || undefined}
          className="absolute z-60 mt-1 max-h-60 w-full min-w-36 overflow-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900"
          id={listboxId}
          role="listbox"
        >
          {options.map((option) => {
            const checked = values.includes(String(option.value));
            return (
              <button
                aria-selected={checked}
                className={`block w-full rounded-lg px-3 py-2 text-start text-sm ${checked ? "bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300" : "text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"}`}
                key={String(option.value)}
                onClick={() => {
                  if (multiple) {
                    const value = String(option.value);
                    onChange(
                      (checked
                        ? values.filter((item) => item !== value)
                        : [...values, value]
                      ).join(","),
                    );
                  } else {
                    onChange(option.value);
                    setOpen(false);
                  }
                }}
                onKeyDown={(event) => {
                  const option = event.currentTarget;
                  if (event.key === "Escape") {
                    setOpen(false);
                    rootRef.current
                      ?.querySelector<HTMLElement>("[role='combobox']")
                      ?.focus();
                  } else if (
                    event.key === "ArrowDown" ||
                    event.key === "ArrowUp"
                  ) {
                    event.preventDefault();
                    const next =
                      event.key === "ArrowDown"
                        ? option.nextElementSibling
                        : option.previousElementSibling;
                    if (next instanceof HTMLElement) next.focus();
                  }
                }}
                role="option"
                type="button"
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
