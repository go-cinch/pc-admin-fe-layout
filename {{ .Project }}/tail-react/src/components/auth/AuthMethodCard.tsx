import type { ReactNode } from "react";
import { ChevronLeftIcon } from "@/icons";

export default function AuthMethodCard({
  title,
  description,
  icon,
  disabled,
  onClick,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const className =
    "flex w-full items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 text-start dark:border-gray-700";
  const contents = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-400">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-gray-800 dark:text-gray-200">
          {title}
        </span>
        <span className="block text-xs wrap-anywhere text-gray-500 dark:text-gray-400">
          {description}
        </span>
      </span>
      {onClick && (
        <ChevronLeftIcon
          aria-hidden="true"
          className="size-4 shrink-0 rotate-180 text-gray-400 rtl:rotate-0"
        />
      )}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={`${className} hover:border-brand-300 hover:bg-brand-50/50 disabled:opacity-50 dark:hover:bg-brand-500/10`}
      disabled={disabled}
      onClick={onClick}
    >
      {contents}
    </button>
  ) : (
    <div className={className}>{contents}</div>
  );
}
