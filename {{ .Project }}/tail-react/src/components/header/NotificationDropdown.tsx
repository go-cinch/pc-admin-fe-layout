import { useAuth } from "@/context/AuthContext";
import { messagePermissions } from "@/utils/message-permissions";
import MessageTypeIcon from "@/components/common/MessageTypeIcon";
import { adminDate } from "@/utils/admin/model";
import { useSelectedTimezone, readAdminTimezone } from "@/utils/admin/timezone";
import { Dropdown } from "@/components/ui/dropdown/Dropdown";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { BellIcon, CircleCheckBigIcon, CircleXIcon, MailCheckIcon } from "@/icons";
import { useMessages, useUnreadCount } from "@/hooks/useMessages";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import MessagePage from "@/pages/System/MessagePage";
function date(value: number, zone = readAdminTimezone()) {
  return adminDate(value, zone);
}
export default function NotificationDropdown({ menu = false }: { menu?: boolean }) {
  const auth=useAuth();
  return messagePermissions(auth).canRead ? <AccountNotifications key={auth.user?.id} menu={menu} /> : null;
}
function AccountNotifications({ menu }: { menu: boolean }) {
  const { t } = useTranslation(),
    tr = (key: string) => t(`msg.${key}`);

  const { canRead, canControl } = messagePermissions(useAuth());
  const timezone = useSelectedTimezone();
  const [open, setOpen] = useState(false),
    [historyOpen, setHistoryOpen] = useState(false),
    [initialId, setInitialId] = useState<number>(),
    count = useUnreadCount(),
    m = useMessages(false, open && canRead, tr, (v) => new Date(v).valueOf(), undefined, 5);
  return (
    <div className="relative">
      <button
        data-testid="message-bell" aria-expanded={open} aria-label={tr("inbox")}
        aria-description={
          (count ?? 0) > 0 ? t("msg.count", { count }) : undefined
        }
        type="button"
        className={menu
          ? "relative flex w-full items-center gap-3 rounded-sm px-3 py-2 text-start text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
          : "relative flex size-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"}
        onClick={() => setOpen((v) => !v)}
        title={tr("inbox")}
      >
        <BellIcon aria-hidden="true" className="size-4 shrink-0" />
        {menu && <span>{tr("inbox")}</span>}
        {(count ?? 0) > 0 && (
          <span
            className={menu ? "ms-auto size-2 shrink-0 rounded-full bg-brand-500" : "absolute end-0.5 top-0.5 size-2 rounded-full bg-brand-500"}
            data-testid="message-unread-dot"
          />
        )}
      </button>
      <Dropdown
        className="absolute end-0 mt-2 w-max max-w-[min(25rem,calc(100vw-1.5rem))] min-w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-gray-200 bg-white p-0 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
        isOpen={open}
        onClose={() => setOpen(false)}
      >
        <section
          data-testid="notification-preview"
          role="region"
          aria-label={tr("notifications")}
        >
          <header className="flex min-h-14 items-center justify-between gap-4 px-4 py-3">
            <h2 className="text-base text-gray-800 dark:text-gray-100">
              {tr("notifications")}
            </h2>
            {canControl("read-all") && <button
              aria-label={tr("readAll")}
              title={tr("readAll")}
              className="flex size-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
              disabled={m.busy || m.loading || !m.total}
              onClick={() => void m.readAll()}
            >
              <MailCheckIcon aria-hidden="true" className="size-4" />
            </button>}
          </header>
          <ul className="max-h-90 overflow-y-auto">
            {m.loading && m.rows.length === 0 && (
              Array.from({ length: 4 }, (_, index) => (
                <li
                  key={index}
                  aria-hidden="true"
                  className="grid animate-pulse grid-cols-[40px_minmax(0,1fr)_24px] items-center gap-3 border-t border-gray-200 p-3 dark:border-gray-800"
                >
                  <span className="size-10 self-start rounded-lg bg-gray-100 dark:bg-gray-800" />
                  <span className="grid gap-1">
                    <span className="h-5 w-1/2 rounded bg-gray-100 dark:bg-gray-800" />
                    <span className="h-5 w-full rounded bg-gray-100 dark:bg-gray-800" />
                    <span className="h-5 w-2/3 rounded bg-gray-100 dark:bg-gray-800" />
                  </span>
                  <span className="size-6 rounded-md bg-gray-100 dark:bg-gray-800" />
                </li>
              ))
            )}
            {m.rows.map((row) => (
              <li
                className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-t border-gray-200 p-3 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800"
                aria-busy={m.busy || m.loading}
                key={row.id}
              >
                <div data-testid="notification-avatar" className="self-start">
                  <MessageTypeIcon type={row.type} label={tr(row.type)} />
                </div>
                <button
                  type="button"
                  aria-label={row.title}
                  disabled={m.busy || m.loading || !canControl("view-detail")}
                  className="flex min-w-0 flex-col gap-1 text-start"
                  onClick={() => {
                    setOpen(false);
                    setInitialId(row.id);
                    setHistoryOpen(true);
                  }}
                >
                  <span
                    data-testid="notification-title"
                    className="block w-full truncate text-sm leading-5 font-semibold text-gray-800 dark:text-gray-100"
                  >
                    {row.title}
                  </span>
                  <span
                    data-testid="notification-content"
                    className="block w-full truncate text-xs leading-5 text-gray-500 dark:text-gray-400"
                  >
                    {row.summary ?? row.content}
                  </span>
                  <time className="block w-full truncate text-xs leading-5 text-gray-500 dark:text-gray-400">
                    {date(row.published_at, timezone)}
                  </time>
                </button>
                {canControl(row.read_at ? "delete" : "mark-read") && <button
                  type="button"
                  className={
                    row.read_at
                      ? "flex size-6 items-center justify-center rounded text-error-500"
                      : "flex size-6 items-center justify-center rounded text-gray-500 dark:text-gray-400"
                  }
                  aria-label={tr(row.read_at ? "delete" : "markRead")}
                  title={tr(row.read_at ? "delete" : "markRead")}
                  disabled={m.busy || m.loading}
                  onClick={() =>
                    row.read_at ? m.remove(row) : void m.mark(row)
                  }
                >
                  {row.read_at ? (
                    <CircleXIcon aria-hidden="true" className="size-4" />
                  ) : (
                    <CircleCheckBigIcon aria-hidden="true" className="size-4" />
                  )}
                </button>}
              </li>
            ))}
          </ul>
          {!m.rows.length && !m.loading && (
            <div className="flex min-h-24 flex-col items-center justify-center gap-2 p-6 text-sm text-gray-500 dark:text-gray-400">
              {m.error ? (
                <div role="alert" className="grid justify-items-center gap-2 text-center">
                  <p>{m.error}</p>
                  <button type="button" onClick={() => void m.load()} className="text-brand-500 hover:underline">
                    {tr("retry")}
                  </button>
                </div>
              ) : tr("empty")}
            </div>
          )}
          <footer className="flex items-center justify-between gap-4 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
            {canControl("delete-selected") && <button
              className="h-8 rounded-md px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              disabled={m.busy || m.loading || !m.rows.length}
              onClick={m.clearPreview}
            >
              {tr("clear")}
            </button>}
            {canRead && <Button
              type="button"
              size="sm"
              className="ms-auto h-8 !rounded-md !px-3 !py-0"
              onClick={() => {
                setOpen(false);
                setInitialId(undefined);
                setHistoryOpen(true);
              }}
            >
              {tr("viewAll")}
            </Button>}
          </footer>
        </section>
      </Dropdown>
      <Modal
        ariaLabel={tr("confirm")}
        isOpen={!!m.confirmation}
        onClose={() => m.setConfirmation("")}
        showCloseButton={false}
        className="m-4 max-w-xl p-6"
      >
        <h2 className="mb-4 text-xl">{tr("confirm")}</h2>
        <p>
          {m.confirmation === "clear"
            ? t("msg.clearPreviewConfirm", { count: m.clearCount })
            : tr("deleteConfirm")}
        </p>
        {m.error && <p role="alert">{m.error}</p>}
        <div className="mt-4 flex gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={m.busy}
            onClick={() => m.setConfirmation("")}
          >
            {tr("cancel")}
          </Button>
          <Button
            type="button"
            disabled={m.busy}
            onClick={() => void m.confirm()}
          >
            {tr("confirm")}
          </Button>
        </div>
      </Modal>
      {historyOpen && (
        <MessagePage embedded initialId={initialId} onClose={() => setHistoryOpen(false)} />
      )}
    </div>
  );
}
