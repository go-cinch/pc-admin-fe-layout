import { useState, type RefObject } from "react";
import { adminDate, type HeatCell } from "@/utils/admin/model";
import { useAdminText } from "@/pages/System/admin-ui";

const hours = Array.from({ length: 24 }, (_, index) => index);

export default function AuditLoginHeatmap({
  cells,
  days,
  drilledDay,
  loading,
  selected,
  timezone,
  result,
  root,
  onSelect,
}: {
  cells: HeatCell[];
  days: number;
  drilledDay?: HeatCell;
  loading: boolean;
  selected?: HeatCell;
  timezone: string;
  result: string;
  root: RefObject<HTMLDivElement | null>;
  onSelect: (cell: HeatCell) => void;
}) {
  const text = useAdminText();
  const firstEnabled = cells.findIndex(
    (cell) => cell.ended_at > cell.started_at,
  );
  const [focusIndex, setFocusIndex] = useState(firstEnabled);
  const focused = cells[focusIndex];
  const tabStop =
    focused && focused.ended_at > focused.started_at
      ? focusIndex
      : firstEnabled;
  const detailed = days === 7;
  const peak = cells.reduce<HeatCell | undefined>(
    (highest, cell) =>
      !highest || cell.count > highest.count ? cell : highest,
    undefined,
  );
  const maximum = Math.max(1, peak?.count ?? 0);
  const scaleColor =
    result === "failure"
      ? "var(--color-error-500)"
      : "var(--color-brand-chart-safe, var(--color-brand-chart, var(--color-brand-500)))";
  const weekday = (cell: HeatCell) => text(`audit.weekday${cell.weekday}`);
  const format = (time: number) => adminDate(time, timezone);
  const dates = new Map<
    string,
    { weekday: string; slots: Array<Array<{ cell: HeatCell; index: number }>> }
  >();
  const columns = detailed ? 24 : 6;
  if (detailed) {
    cells.forEach((cell, index) => {
      const date = format(cell.started_at).slice(0, 10);
      let row = dates.get(date);
      if (!row) {
        row = { weekday: weekday(cell), slots: hours.map(() => []) };
        dates.set(date, row);
      }
      row.slots[cell.hour]?.push({ cell, index });
    });
  }

  function renderCell(cell: HeatCell, index: number) {
    const abnormal = !result && cell.failed > cell.count - cell.failed;
    const color = abnormal ? "var(--color-error-500)" : scaleColor;
    const intensity = abnormal
      ? 28 + (cell.failed / cell.count - 0.5) * 120
      : 18 + Math.sqrt(cell.count / maximum) * 76;
    const localStart = format(cell.started_at);
    const label = text("audit.heatInterval", {
      start: localStart,
      end: format(cell.ended_at),
      count: cell.count,
      failed: cell.failed,
    });
    return (
      <button
        aria-label={loading ? text("audit.activityLoading") : label}
        aria-pressed={
          selected?.started_at === cell.started_at &&
          selected?.ended_at === cell.ended_at
        }
        className={`flex h-full w-full min-w-0 flex-col items-center justify-center rounded bg-gray-100 text-xs aria-pressed:ring-2 aria-pressed:ring-brand-500 dark:bg-white/6 ${loading ? "animate-pulse [&>*]:invisible" : "hover:ring-1 hover:ring-brand-400 disabled:opacity-30"}`}
        data-heat-index={index}
        disabled={loading || cell.ended_at <= cell.started_at}
        key={index}
        onClick={() => onSelect(cell)}
        onFocus={() => setFocusIndex(index)}
        onKeyDown={(event) => {
          const offset = (
            {
              ArrowLeft: -1,
              ArrowRight: 1,
              ArrowUp: -columns,
              ArrowDown: columns,
            } as Record<string, number>
          )[event.key];
          if (offset === undefined) return;
          event.preventDefault();
          let next = Math.max(0, Math.min(cells.length - 1, index + offset));
          while (
            next !== index &&
            cells[next].ended_at <= cells[next].started_at
          ) {
            next += next < index ? 1 : -1;
          }
          root.current
            ?.querySelector<HTMLButtonElement>(
              `button[data-heat-index="${next}"]`,
            )
            ?.focus();
        }}
        style={
          !loading && cell.count
            ? {
                backgroundColor: `color-mix(in srgb, ${color} ${intensity}%, transparent)`,
                color:
                  !abnormal && intensity > 78
                    ? "var(--color-brand-chart-safe-fg, var(--color-brand-chart-fg, #ffffff))"
                    : undefined,
              }
            : undefined
        }
        title={loading ? undefined : label}
        tabIndex={tabStop === index ? 0 : -1}
        type="button"
      >
        {!detailed && (
          <>
            <strong className="font-medium">
              {drilledDay
                ? String(cell.hour).padStart(2, "0") + ":00"
                : days === 1
                  ? localStart.slice(11, 16)
                  : localStart.slice(5, 10)}
            </strong>
            <small className="opacity-80">
              {drilledDay
                ? format(drilledDay.started_at).slice(5, 10)
                : days === 1
                  ? localStart.slice(5, 10)
                  : weekday(cell)}
            </small>
          </>
        )}
      </button>
    );
  }

  const grid = "grid grid-cols-[3rem_repeat(24,minmax(0,1fr))] gap-1";
  return (
    <div
      aria-busy={loading}
      aria-label={text("audit.heatmap")}
      className="flex min-h-100 flex-1 flex-col gap-3"
      ref={root}
      role="group"
    >
      {detailed ? (
        <div className="flex flex-1 flex-col gap-1">
          <div
            aria-hidden="true"
            className={`${grid} text-center text-xs text-gray-500 dark:text-gray-400`}
          >
            <span />
            {hours.map((hour) => (
              <span key={hour}>
                {hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}
              </span>
            ))}
          </div>
          {[...dates].map(([date, row]) => (
            <div className={`${grid} min-h-8.5 flex-1`} key={date}>
              <span className="text-xs" title={date}>
                {date.slice(5)}
                <small className="block opacity-70">{row.weekday}</small>
              </span>
              {row.slots.map((slot, hour) => (
                <div className="flex min-w-0 gap-0.5" key={hour}>
                  {slot.map(({ cell, index }) => renderCell(cell, index))}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div
          className={`grid flex-1 grid-cols-6 gap-1.5 ${days === 1 || drilledDay ? "auto-rows-[minmax(4rem,1fr)]" : "auto-rows-[minmax(3.25rem,1fr)]"}`}
        >
          {cells.map(renderCell)}
        </div>
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400 ${loading ? "opacity-50" : ""}`}
      >
        <span>
          {peak?.count
            ? text("audit.heatPeak", {
                time: format(peak.started_at).slice(
                  5,
                  days === 30 && !drilledDay ? 10 : 16,
                ),
                count: peak.count,
              })
            : text("audit.empty")}
        </span>
        <div className="flex items-center gap-1">
          <span>{text("audit.less")}</span>
          {[18, 36, 54, 72, 90].map((value) => (
            <span
              aria-hidden="true"
              className="size-2.5 rounded-xs"
              key={value}
              style={{
                backgroundColor: `color-mix(in srgb, ${scaleColor} ${value}%, transparent)`,
              }}
            />
          ))}
          <span>{text("audit.more")}</span>
          {!result && (
            <span className="ms-2 flex items-center gap-1">
              {[30, 60, 88].map((value) => (
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-xs"
                  key={value}
                  style={{
                    backgroundColor: `color-mix(in srgb, var(--color-error-500) ${value}%, transparent)`,
                  }}
                />
              ))}
              {text("audit.failureDominant")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
