import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "@/context/AuthContext";
import { destination } from "@/utils/authNavigation";
import { cn } from "@/utils";

export default function BrandLink({ iconOnly = false, short = false, className }: {
  iconOnly?: boolean;
  short?: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const name = t(short ? "app.shortName" : "app.name");
  return (
    <Link
      aria-label={name}
      className={cn("flex min-w-0 items-center gap-2.5", className)}
      to={user ? destination(user.permission) : "/"}
    >
      <img alt="" className="size-7 shrink-0 dark:hidden" src="/images/logo/go-cinch.svg" />
      <img alt="" className="hidden size-7 shrink-0 dark:block" src="/images/logo/go-cinch-white.svg" />
      {!iconOnly && <span className="text-base leading-tight font-semibold text-gray-800 dark:text-white">{name}</span>}
    </Link>
  );
}
