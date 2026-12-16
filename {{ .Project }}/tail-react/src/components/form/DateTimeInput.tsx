import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CalenderIcon,
  ChevronLeftIcon,
  CloseLineIcon,
} from "@/icons";

interface DateTimeInputProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: boolean;
  hint?: string;
  placeholder?: string;
  className?: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseLocalDateTime(raw: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} | null {
  const m = raw
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
    hour: Number(m[4]),
    minute: Number(m[5]),
    second: Number(m[6] ?? "0"),
  };
}

function formatIsoLocal(parts: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}): string {
  return `${parts.year}-${pad2(parts.month + 1)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`;
}

function formatDisplay(raw: string): string {
  const parsed = parseLocalDateTime(raw);
  if (!parsed) return "";
  return `${parsed.year}-${pad2(parsed.month + 1)}-${pad2(parsed.day)} ${pad2(parsed.hour)}:${pad2(parsed.minute)}:${pad2(parsed.second)}`;
}

export default function DateTimeInput({
  id,
  value,
  onChange,
  min,
  max,
  disabled = false,
  error = false,
  hint,
  placeholder,
  className = "",
}: DateTimeInputProps) {
  const { i18n } = useTranslation();
  const isZh = i18n.language.startsWith("zh");
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);

  const parsed = useMemo(() => parseLocalDateTime(value), [value]);
  const fallbackNow = useMemo(() => {
    const d = new Date();
    return {
      year: d.getFullYear(),
      month: d.getMonth(),
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: 0,
    };
  }, []);

  const [viewYear, setViewYear] = useState(
    () => parsed?.year ?? fallbackNow.year,
  );
  const [viewMonth, setViewMonth] = useState(
    () => parsed?.month ?? fallbackNow.month,
  );

  useEffect(() => {
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [parsed]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const active = parsed ?? fallbackNow;
  const displayValue = formatDisplay(value);
  const defaultPlaceholder =
    placeholder ?? (isZh ? "请选择日期和时间" : "Select date and time");
  const weekdays = isZh
    ? ["日", "一", "二", "三", "四", "五", "六"]
    : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const commit = (next: Partial<typeof active>) => {
    onChange(formatIsoLocal({ ...active, ...next }));
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <div
        className={`relative flex h-11 w-full items-center rounded-lg border bg-white text-sm shadow-theme-xs transition dark:bg-gray-900 ${
          error
            ? "border-error-500 focus-within:border-error-500 focus-within:ring-3 focus-within:ring-error-500/15"
            : "border-gray-300 hover:border-brand-300 focus-within:border-brand-300 focus-within:ring-3 focus-within:ring-brand-500/15 dark:border-gray-700"
        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        {/* Synchronized native input keeps automated form fill & label association intact */}
        <input
          id={id}
          type="datetime-local"
          step={1}
          min={min}
          max={max}
          disabled={disabled}
          aria-invalid={error || undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
        <button
          type="button"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => {
            if (!open && rootRef.current) {
              const rect = rootRef.current.getBoundingClientRect();
              const spaceBelow = window.innerHeight - rect.bottom;
              setOpenAbove(spaceBelow < 390 && rect.top > 360);
            }
            setOpen((prev) => !prev);
          }}
          className="flex h-full min-w-0 flex-1 items-center justify-between gap-2 px-4 text-start focus:outline-hidden"
        >
          <span
            className={
              displayValue
                ? "truncate tabular-nums text-gray-800 dark:text-white/90"
                : "truncate text-gray-500 dark:text-gray-400"
            }
          >
            {displayValue || defaultPlaceholder}
          </span>
          <CalenderIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-gray-500 dark:text-gray-400"
          />
        </button>
        {displayValue && !disabled && (
          <button
            type="button"
            aria-label={isZh ? "清空时间" : "Clear date"}
            onClick={() => onChange("")}
            className="me-2 grid size-6 shrink-0 place-items-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-gray-200"
          >
            <CloseLineIcon aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          role="dialog"
          aria-label={isZh ? "选择日期和时间" : "Choose date and time"}
          className={`absolute start-0 z-70 w-80 rounded-xl border border-gray-200 bg-white p-3.5 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900 ${
            openAbove ? "bottom-full mb-2" : "mt-2"
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              aria-label={isZh ? "上个月" : "Previous month"}
              onClick={() => shiftMonth(-1)}
              className="grid size-7 place-items-center rounded-md text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <ChevronLeftIcon aria-hidden="true" className="size-4" />
            </button>
            <strong className="text-sm font-semibold tabular-nums text-gray-800 dark:text-white">
              {isZh
                ? `${viewYear}年 ${pad2(viewMonth + 1)}月`
                : `${viewYear}-${pad2(viewMonth + 1)}`}
            </strong>
            <button
              type="button"
              aria-label={isZh ? "下个月" : "Next month"}
              onClick={() => shiftMonth(1)}
              className="grid size-7 place-items-center rounded-md text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
            >
              <ChevronLeftIcon aria-hidden="true" className="size-4 rotate-180" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-xs text-gray-500 dark:text-gray-400">
            {weekdays.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {calendarDays.map((day, idx) => {
              if (!day) return <span key={`empty-${idx}`} />;
              const isSelected =
                parsed &&
                parsed.year === viewYear &&
                parsed.month === viewMonth &&
                parsed.day === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() =>
                    commit({ year: viewYear, month: viewMonth, day })
                  }
                  className={`grid h-8 w-full place-items-center rounded-md tabular-nums transition ${
                    isSelected
                      ? "bg-brand-500 font-semibold text-white"
                      : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-gray-200 pt-3 text-xs dark:border-gray-800">
            <span className="shrink-0 text-gray-500 dark:text-gray-400">
              {isZh ? "时间" : "Time"}
            </span>
            <input
              type="number"
              min={0}
              max={23}
              aria-label={isZh ? "时" : "Hour"}
              value={pad2(active.hour)}
              onChange={(e) =>
                commit({
                  hour: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                })
              }
              className="h-8 w-14 rounded-md border border-gray-300 bg-white px-2 text-center tabular-nums text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <span>:</span>
            <input
              type="number"
              min={0}
              max={59}
              aria-label={isZh ? "分" : "Minute"}
              value={pad2(active.minute)}
              onChange={(e) =>
                commit({
                  minute: Math.max(
                    0,
                    Math.min(59, Number(e.target.value) || 0),
                  ),
                })
              }
              className="h-8 w-14 rounded-md border border-gray-300 bg-white px-2 text-center tabular-nums text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <span>:</span>
            <input
              type="number"
              min={0}
              max={59}
              aria-label={isZh ? "秒" : "Second"}
              value={pad2(active.second)}
              onChange={(e) =>
                commit({
                  second: Math.max(
                    0,
                    Math.min(59, Number(e.target.value) || 0),
                  ),
                })
              }
              className="h-8 w-14 rounded-md border border-gray-300 bg-white px-2 text-center tabular-nums text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-200 pt-2.5 dark:border-gray-800">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="rounded-md px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
            >
              {isZh ? "清空" : "Clear"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!value) commit({});
                setOpen(false);
              }}
              className="rounded-md bg-brand-500 px-3 py-1 text-xs font-medium text-white"
            >
              {isZh ? "确定" : "Done"}
            </button>
          </div>
        </div>
      )}

      {hint && (
        <p
          className={`mt-1.5 text-xs ${
            error ? "text-error-500" : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
