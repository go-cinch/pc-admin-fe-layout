import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "@/context/AuthContext";
import Avatar from "@/components/ui/avatar/Avatar";
import { Dropdown } from "@/components/ui/dropdown/Dropdown";
import { UserStrokeIcon } from "@/icons";

export default function UserDropdown({
  accountActions,
  items,
}: {
  accountActions: (close: () => void) => ReactNode;
  items: (close: () => void) => ReactNode;
}) {
  const { t } = useTranslation(),
    { user } = useAuth();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={user?.username || t("header.account")}
        title={t("header.account")}
        data-testid="user-avatar"
        aria-expanded={open}
        className="dropdown-toggle ms-1 me-2 rounded-full p-1.5 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        onClick={() => setOpen((v) => !v)}
      >
        <Avatar alt={user?.username || ""} size="small" status="online" />
      </button>
      <Dropdown
        className="end-2 mt-1 flex min-w-60 flex-col rounded-lg p-0 pb-1"
        isOpen={open}
        onClose={() => setOpen(false)}
      >
        <div className="flex items-center gap-2 border-b border-gray-200 p-3 dark:border-gray-800">
          <Avatar alt={user?.username || ""} size="large" status="online" className="shrink-0" />
          <div className="min-w-0">
            <p className="mb-1 break-all text-sm font-medium">{user?.username}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("app.shortName")}</p>
          </div>
        </div>
        <Link
          to="/profile"
          className="mx-1 flex items-center gap-3 rounded-sm px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-white/5"
          onClick={() => setOpen(false)}
        >
          <UserStrokeIcon aria-hidden="true" className="size-4" />
          {t("nav.profile")}
        </Link>
        {accountActions(() => setOpen(false))}
        {items(() => setOpen(false))}
      </Dropdown>
    </div>
  );
}
