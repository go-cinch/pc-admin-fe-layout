import Input from "@/components/form/input/InputField";
import { CircleXIcon, CloseLineIcon } from "@/icons";
import {
  readLoginAccountHistory,
  writeLoginAccountHistory,
} from "@/utils/loginAccountHistory";
import { useEffect, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

interface LoginAccountInputProps {
  disabled?: boolean;
  error?: string;
  onBlur: () => void;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}

export default function LoginAccountInput({
  disabled,
  error,
  onBlur,
  onChange,
  placeholder,
  value,
}: LoginAccountInputProps) {
  const { t } = useTranslation();
  const [history, setHistory] = useState(readLoginAccountHistory);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = value.trim().toLowerCase();
  const options = history.filter((item) => item.toLowerCase().includes(query));
  const showHistory = open && history.length > 0;
  useEffect(() => {
    if (open && activeIndex >= 0)
      document
        .getElementById(`login-account-option-${activeIndex}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);
  const select = (account: string) => {
    onChange(account);
    setOpen(false);
    setActiveIndex(-1);
  };
  const updateHistory = (accounts: string[]) => {
    setHistory(writeLoginAccountHistory(accounts));
    setActiveIndex(-1);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length)
        setActiveIndex((index) =>
          event.key === "ArrowDown"
            ? (index + 1) % options.length
            : index <= 0
              ? options.length - 1
              : index - 1,
        );
    } else if (event.key === "Enter" && open && options[activeIndex]) {
      event.preventDefault();
      select(options[activeIndex]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActiveIndex(-1);
          onBlur();
        }
      }}
    >
      <Input
        id="signin-username"
        className="rounded-sm! ps-2.75! pe-10!"
        disabled={disabled}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showHistory}
        aria-controls={showHistory ? "login-account-options" : undefined}
        aria-activedescendant={
          showHistory && options[activeIndex]
            ? `login-account-option-${activeIndex}`
            : undefined
        }
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "signin-username-error" : undefined}
        error={Boolean(error)}
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          setHistory(readLoginAccountHistory());
          setOpen(true);
          setActiveIndex(-1);
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
      />
      {value && (
        <button
          type="button"
          disabled={disabled}
          aria-label={t("auth.clearLoginIdentifier")}
          aria-controls="signin-username"
          className="absolute end-0.25 top-1 grid size-9 place-items-center rounded-md text-gray-500 hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-400"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            onChange("");
            setOpen(true);
            setActiveIndex(-1);
            event.currentTarget.parentElement?.querySelector("input")?.focus();
          }}
        >
          <CircleXIcon aria-hidden="true" className="size-3.5" />
        </button>
      )}
      {showHistory && (
        <div className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
              {t("auth.accountHistory")}
            </p>
            {history.length > 0 && (
              <button
                className="rounded px-1 text-xs text-gray-500 hover:text-error-500 dark:text-gray-400"
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateHistory([])}
              >
                {t("auth.clearAccountHistory")}
              </button>
            )}
          </div>
          <div
            id="login-account-options"
            role="listbox"
            aria-label={t("auth.accountHistory")}
          >
            {options.map((item, index) => (
              <div
                id={`login-account-option-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                key={item}
                className={`flex items-center justify-between gap-2 rounded-lg px-1 py-0.5 hover:bg-gray-100 dark:hover:bg-white/5 ${index === activeIndex ? "bg-gray-100 dark:bg-white/5" : ""}`}
              >
                <button
                  className="min-w-0 rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-start text-sm wrap-anywhere text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(item)}
                >
                  <Highlighted value={item} query={query} />
                </button>
                <button
                  aria-label={t("auth.removeAccountHistory", { value: item })}
                  className="me-1 rounded p-1 text-gray-400 hover:text-error-500"
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() =>
                    updateHistory(history.filter((account) => account !== item))
                  }
                >
                  <CloseLineIcon className="size-4" />
                </button>
              </div>
            ))}
          </div>
          {options.length === 0 && (
            <p
              role="status"
              className="px-2 py-3 text-sm text-gray-500 dark:text-gray-400"
            >
              {t("auth.noMatchingAccounts")}
            </p>
          )}
        </div>
      )}
      {error && (
        <p
          id="signin-username-error"
          role="alert"
          className="mt-1.5 text-xs text-error-500"
        >
          {error}
        </p>
      )}
    </div>
  );
}

function Highlighted({ query, value }: { query: string; value: string }) {
  const index = value.toLowerCase().indexOf(query);
  if (!query || index < 0) return value;
  return (
    <>
      {value.slice(0, index)}
      <mark className="bg-transparent font-semibold text-brand-500">
        {value.slice(index, index + query.length)}
      </mark>
      {value.slice(index + query.length)}
    </>
  );
}
