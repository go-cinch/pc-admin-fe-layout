import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import TintedLogo from "@/components/common/TintedLogo";
import { useAuth } from "@/context/AuthContext";
import { destination } from "@/utils/authNavigation";
import { cn } from "@/utils";

export default function BrandLink({
  iconOnly = false,
  textOnly = false,
  className,
}: {
  iconOnly?: boolean;
  textOnly?: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const name = t("app.shortName");
  return (
    <Link
      aria-label={name}
      className={cn("flex min-w-0 items-center gap-2.5", className)}
      to={user ? destination(user.permission) : "/"}
    >
      {!textOnly && <TintedLogo className="size-7 shrink-0" />}
      {!iconOnly && (
        <span className="truncate text-base leading-tight font-semibold text-gray-800 dark:text-white">
          {name}
        </span>
      )}
    </Link>
  );
}
