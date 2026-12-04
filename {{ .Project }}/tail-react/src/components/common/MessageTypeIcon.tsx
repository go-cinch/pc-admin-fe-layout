import { BellIcon, MegaphoneIcon } from "@/icons";
export default function MessageTypeIcon({
  type,
  label,
}: {
  type: "notice" | "system";
  label: string;
}) {
  const Icon = type === "notice" ? MegaphoneIcon : BellIcon;
  return (
    <span
      role="img"
      aria-label={label}
      className="flex h-9.5 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-500 dark:bg-brand-500/10"
    >
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}
