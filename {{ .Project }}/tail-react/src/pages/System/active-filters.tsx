"use client";
import { useTranslation } from "react-i18next";
import { CloseLineIcon } from "@/icons";
import { useAdminText, useAdminTimezone } from "./admin-ui";
import { adminFilterChips, type AdminQuery } from "@/utils/admin/model";
export default function ActiveFilters({
  filters,
  onChange,
}: {
  filters: AdminQuery;
  onChange: (changes: AdminQuery) => void;
}) {
  const { t } = useTranslation();
  const text = useAdminText(),
    zone = useAdminTimezone();
  const summaryFilters = {
    created_from: filters.created_from,
    created_to: filters.created_to,
    last_logged_in_from: filters.last_logged_in_from,
    last_logged_in_to: filters.last_logged_in_to,
    groups_all: filters.groups_all,
    groups_exact: filters.groups_exact,
    group_exact: filters.group_exact,
    has_permissions: filters.has_permissions,
    has_members: String(filters.has_members) === "false" ? false : undefined,
  };
  const chips = adminFilterChips(summaryFilters, zone, text, (word) =>
    String(t(`groups.${word}`, { defaultValue: word, returnEmptyString: false })),
  );
  return chips.length ? (
    <div className="mb-3 flex flex-wrap gap-2" data-testid="active-filters">
      {chips.map((chip) => (
        <span
          className="inline-flex min-w-0 items-center gap-1 rounded bg-brand-50 px-2 py-1 text-xs text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
          data-testid={chip.key === "created" || chip.key === "last_logged_in" ? "management-day-filter" : undefined}
          key={chip.key}
        >
          <span className="wrap-anywhere">{chip.label}</span>
          <button
            aria-label={text("system-insights.clearFilter", { filter: chip.label })}
            className="shrink-0 rounded hover:bg-brand-100 dark:hover:bg-white/10"
            onClick={() => onChange(chip.clear)}
            type="button"
          >
            <CloseLineIcon aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      ))}
    </div>
  ) : null;
}
