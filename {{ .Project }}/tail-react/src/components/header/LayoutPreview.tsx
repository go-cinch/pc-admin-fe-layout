import { cn } from "@/utils";
import type { LayoutMode } from "@/layout/layoutModes";

export default function LayoutPreview({ mode }: { mode: LayoutMode }) {
  const fullContent = mode === "full-content";
  const fullHeader = mode === "header-nav" || mode === "header-sidebar-nav" || mode === "mixed-nav";
  const rail = mode === "sidebar-mixed-nav" || mode === "header-mixed-nav";
  const sidebar = mode !== "header-nav" && !fullContent;
  const horizontalMenu = mode === "header-nav" || mode === "mixed-nav" || mode === "header-mixed-nav";
  return (
    <span aria-hidden="true" className="flex h-16 w-full flex-col overflow-hidden rounded border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-950">
      {fullHeader && <span className={cn("h-2.5 shrink-0", horizontalMenu ? "bg-brand-500/65" : "bg-gray-200 dark:bg-gray-700")} />}
      <span className="flex min-h-0 flex-1">
        {sidebar && (
          <span className="flex shrink-0">
            {rail && <span className="w-2.5 border-e border-white/25 bg-brand-500/80" />}
            <span className={cn("w-4 border-e border-gray-200 dark:border-gray-700", rail ? "bg-gray-200 dark:bg-gray-800" : "bg-brand-500/60")} />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          {!fullHeader && !fullContent && (
            <span className={cn("h-2.5 shrink-0", horizontalMenu ? "bg-brand-500/65" : "bg-gray-200 dark:bg-gray-700")} />
          )}
          <span className="grid min-h-0 flex-1 grid-cols-2 gap-1 p-1">
            <span className="rounded-sm bg-gray-300/50 dark:bg-gray-700/80" />
            <span className="rounded-sm bg-gray-300/50 dark:bg-gray-700/80" />
            <span className="col-span-2 rounded-sm bg-gray-300/50 dark:bg-gray-700/80" />
          </span>
        </span>
      </span>
    </span>
  );
}
