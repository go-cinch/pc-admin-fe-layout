import type { ReactNode } from "react";
import { ChevronLeftIcon } from "@/icons";

export default function AuthMethodCard({
  title,
  description,
  icon,
  disabled,
  onClick,
  "data-testid": testId,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  "data-testid"?: string;
}) {
  const className =
    "flex w-full items-center gap-3 rounded-lg border border-brand-500/15 bg-brand-500/[0.04] px-3.5 py-3 text-start transition-colors dark:border-brand-400/20 dark:bg-brand-500/[0.06]";
  const contents = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-500/10 text-brand-500 dark:bg-brand-400/15 dark:text-brand-400">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-5.5 font-semibold text-gray-800 dark:text-gray-200">
          {title}
        </span>
        <span className="mt-0.5 block text-[13px] leading-5 wrap-anywhere text-gray-500 dark:text-gray-400">
          {description}
        </span>
      </span>
      {onClick && (
        <ChevronLeftIcon
          aria-hidden="true"
          className="size-4 shrink-0 rotate-180 text-brand-500 dark:text-brand-400 rtl:rotate-0"
        />
      )}
    </>
  );
  return onClick ? (
    <button
      type="button"
      data-testid={testId}
      className={`${className} cursor-pointer hover:border-brand-500/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:border-brand-400/60`}
      disabled={disabled}
      onClick={onClick}
    >
      {contents}
    </button>
  ) : (
    <div data-testid={testId} className={className}>
      {contents}
    </div>
  );
}
