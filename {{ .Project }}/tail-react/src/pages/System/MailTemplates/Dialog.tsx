import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";

export function MailDialog({
  title,
  children,
  footer,
  close,
}: {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  close: () => void;
}) {
  return (
    <Modal
      isOpen
      ariaLabel={title}
      onClose={close}
      showCloseButton={false}
      className="w-full max-w-2xl"
    >
      <div className="grid max-h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] text-gray-800 dark:text-gray-100">
        <h2 className="border-b border-gray-200 p-5 text-lg font-semibold dark:border-gray-700">
          {title}
        </h2>
        <div className="grid gap-4 overflow-auto p-5">{children}</div>
        <div className="flex justify-end gap-2 border-t border-gray-200 p-4 dark:border-gray-700">
          {footer}
        </div>
      </div>
    </Modal>
  );
}
export function ConfirmAction({
  title,
  action,
  onConfirm,
  onCancel,
}: {
  title: string;
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <MailDialog
      title={title}
      close={onCancel}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            {t("mail.cancel")}
          </Button>
          <Button onClick={onConfirm}>{action}</Button>
        </>
      }
    >
      {null}
    </MailDialog>
  );
}
