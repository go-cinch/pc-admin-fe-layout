import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from "@floating-ui/react";
import { CircleAlertIcon } from "@/icons";
import { useAdminText } from "./admin-ui";

export default function RecordOperationConfirm({
  anchor,
  title,
  busy,
  onClose,
  onConfirm,
}: {
  anchor: HTMLElement;
  title: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const text = useAdminText();
  const { context, floatingStyles, refs } = useFloating({
    elements: { reference: anchor },
    middleware: [offset(8), flip(), shift({ padding: 8 })],
    onOpenChange: (open) => {
      if (!open && !busy) onClose();
    },
    open: true,
    placement: "top",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
  });
  const dismiss = useDismiss(context, { enabled: !busy });
  const { getFloatingProps } = useInteractions([dismiss]);
  const buttonClass = "h-6 rounded px-2 text-sm whitespace-nowrap disabled:opacity-50";
  return (
    <FloatingPortal>
      <FloatingFocusManager context={context} initialFocus={0} modal={false}>
        <div
          {...getFloatingProps({
            role: "dialog",
            "aria-label": title,
            "aria-busy": busy,
          })}
          className="z-999999 w-max max-w-72 rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-800 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          ref={refs.setFloating}
          style={floatingStyles}
        >
          <div className="flex items-start gap-2">
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-warning-500"
            />
            <p className="font-medium wrap-anywhere">{title}</p>
          </div>
          <div className="mt-2 flex justify-end gap-1.5">
            <button
              className={`${buttonClass} border border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800`}
              disabled={busy}
              onClick={onClose}
              type="button"
            >
              {text("msg.cancel")}
            </button>
            <button
              className={`${buttonClass} bg-brand-500 text-white hover:bg-brand-600`}
              disabled={busy}
              onClick={onConfirm}
              type="button"
            >
              {text("msg.confirm")}
            </button>
          </div>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
