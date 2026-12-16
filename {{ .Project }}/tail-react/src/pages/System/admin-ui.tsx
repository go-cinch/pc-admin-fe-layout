import { useSelectedTimezone } from "@/utils/admin/timezone";
import { useCallback, type ReactNode, type KeyboardEventHandler } from "react";
import Button from "@/components/ui/button/Button";
import { CloseLineIcon, FullscreenIcon, MinimizeIcon } from "@/icons";
import { useTranslation } from "react-i18next";
export const panelClass =
  "rounded-2xl border border-gray-200 bg-white p-5 text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90";
export const mutedClass = "text-sm text-gray-500 dark:text-gray-400";
export function AButton({
  children,
  testId,
  ariaLabel,
  ariaKeyShortcuts,
  onKeyDown,
  danger = false,
  onClick,
  active = false,
  disabled = false,
  compact = false,
}: {
  children: ReactNode;
  testId?: string;
  ariaLabel?: string;
  ariaKeyShortcuts?: string;
  onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
  danger?: boolean;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <Button
      data-testid={testId}
      aria-label={ariaLabel}
      aria-keyshortcuts={ariaKeyShortcuts}
      onKeyDown={onKeyDown}
      type="button"
      size={compact ? "compact" : "sm"}
      variant={danger ? "danger" : active ? "primary" : "outline"}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
export function useAdminText() {
  const { t } = useTranslation();
  return useCallback(
    (key: string, params: Record<string, string | number> = {}) => {
      let result = String(t(`pc.${key}`));
      for (const [name, replacement] of Object.entries(params))
        result = result.replaceAll(`{${name}}`, String(replacement));
      return result;
    },
    [t],
  );
}
export function useAdminTimezone() {
  return useSelectedTimezone();
}

import { Modal } from "@/components/ui/modal";
import { useEffect, useRef, useState } from "react";
export function AdminDrawer({
  open,
  title,
  onClose,
  children,
  footer,
  bare = false,
  allowFullscreen = false,
  recordHeading,
  compact = false,
  headerActions,
  widthClassName,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  bare?: boolean;
  allowFullscreen?: boolean;
  recordHeading?: { entity: string; id?: number; compact?: boolean };
  compact?: boolean;
  headerActions?: ReactNode;
  widthClassName?: string;
}) {
  const text = useAdminText();
  const body = useRef<HTMLDivElement>(null);
  const [fullscreen,setFullscreen]=useState(false);
  const {user}=useAuth();
  const {t}=useTranslation();
  const canFullscreen=allowFullscreen && user?.ui_preferences?.tail_pc.custom.enable_form_fullscreen;
  const expanded = fullscreen && canFullscreen;
  const width = expanded
    ? "!max-w-none"
    : widthClassName ?? (recordHeading
      ? recordHeading.compact ? "!max-w-180" : "!max-w-250"
      : compact ? "!max-w-sm" : "!max-w-2xl");
  const FullscreenControlIcon = expanded ? MinimizeIcon : FullscreenIcon;
  useEffect(()=>{if(!open)setFullscreen(false);},[open]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement;
    const root = body.current;
    (root?.querySelector<HTMLElement>('[data-testid="management-drawer-body"]') ?? root)?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = root?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),[href],[tabindex="0"]',
      );
      if (!controls?.length) {
        event.preventDefault();
        return;
      }
      const first = controls[0],
        last = controls[controls.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === root)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    root?.addEventListener("keydown", trap);
    return () => {
      root?.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [open]);
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      ariaLabel={title}
      showCloseButton={false}
      className={`!fixed inset-y-0 end-0 !h-dvh !w-full !rounded-none ${width}`}
    >
      <div
        ref={body}
        tabIndex={-1}
        data-testid="management-drawer"
        className="flex h-dvh flex-col text-gray-800 outline-none dark:text-white/90"
      >
        {!bare && (recordHeading ? (
          <header
            className="relative shrink-0 border-b border-gray-200 px-7 pt-6 pb-5 dark:border-gray-800"
            data-testid="management-drawer-heading"
          >
            <div className="mb-3 flex flex-wrap items-center gap-2 pe-22 text-xs text-gray-500 dark:text-gray-400">
              <span>{text("system.menu.system")}</span>
              <span aria-hidden="true">/</span>
              <span>{recordHeading.entity}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-xl font-semibold wrap-anywhere">{title}</h2>
              {recordHeading.id !== undefined && (
                <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">#{recordHeading.id}</span>
              )}
            </div>
            <div className="absolute end-4 top-3 flex gap-1">
              {canFullscreen && (
                <button
                  aria-label={t(expanded ? "table.exitFullscreen" : "header.fullscreen")}
                  className="grid size-9 place-items-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
                  onClick={() => setFullscreen(!fullscreen)}
                  type="button"
                >
                  <FullscreenControlIcon aria-hidden="true" className="size-4" />
                </button>
              )}
              <button
                aria-label={text("system-cards.close")}
                className="grid size-9 place-items-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
                onClick={onClose}
                type="button"
              >
                <CloseLineIcon aria-hidden="true" className="size-4" />
              </button>
            </div>
          </header>
        ) : (
          <header data-testid="management-drawer-heading" className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
            <h2 className="text-lg font-semibold">{title}</h2>
            <div className="flex items-center gap-1">
              {headerActions}
              {canFullscreen && <AButton onClick={()=>setFullscreen(!fullscreen)}>{t("header.fullscreen")}</AButton>}
              {compact ? (
                <button type="button" aria-label={text("system-cards.close")} className="grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800" onClick={onClose}>
                  <CloseLineIcon aria-hidden="true" className="size-4" />
                </button>
              ) : <AButton onClick={onClose}>{text("system-cards.close")}</AButton>}
            </div>
          </header>
        ))}
        <div
          className={
            bare
              ? "min-h-0 flex-1 overflow-hidden focus:outline-none"
              : `min-h-0 flex-1 overflow-auto focus:outline-none ${recordHeading ? "p-7" : "p-5"}`
          }
          tabIndex={0}
          onKeyDown={event => {
            const viewport = event.currentTarget;
            if (event.target !== viewport || viewport.scrollHeight <= viewport.clientHeight) return;
            const page = Math.max(1, viewport.clientHeight - 24);
            const distances: Record<string, number> = { PageDown: page, PageUp: -page, Home: -viewport.scrollHeight, End: viewport.scrollHeight };
            const delta = distances[event.key];
            if (delta === undefined) return;
            event.preventDefault();
            viewport.scrollBy({ top: delta, behavior: "instant" });
          }}
          data-testid="management-drawer-body"
        >
          {children}
        </div>
        {footer && (
          <footer className={`flex shrink-0 gap-2 border-t border-gray-200 dark:border-gray-800 ${recordHeading ? "flex-wrap items-center justify-between px-7 py-4" : "justify-end p-5"}`}>
            {footer}
          </footer>
        )}
      </div>
    </Modal>
  );
}

import SimpleSelect from "./SimpleSelect";
import { useAuth } from "@/context/AuthContext";
import PageMeta from "@/components/common/PageMeta";
import { useSearchParams } from "react-router";
export function ASelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <SimpleSelect
      ariaLabel={label}
      value={value}
      onChange={(value) => onChange(String(value))}
      options={options}
      className="min-w-32"
    />
  );
}
export function useAuditAccess(kind: "login" | "operation") {
  const auth = useAuth();
  const [params] = useSearchParams();
  return {
    identity: auth.user?.id,
    username: params.get("username") ?? "",
    read: auth.canMenu(`/audit/${kind}`),
    export: auth.canButton(`audit.${kind}.export-report`),
    menu: auth.canMenu(`/audit/${kind}`),
  };
}
export function AuditPageFrame({
  title,
  allowed,
  children,
}: {
  title: string;
  allowed: boolean;
  children: ReactNode;
}) {
  const text = useAdminText();
  return (
    <>
      <PageMeta title={`${title} | TailAdmin`} description={title} />
      {allowed ? (
        children
      ) : (
        <p className={panelClass}>{text("audit.noAccess")}</p>
      )}
    </>
  );
}

export function useAdminIdentity() {
  return useAuth().user;
}

import Checkbox from "@/components/form/input/Checkbox";
export function ACheck({
  label,
  showLabel = false,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  showLabel?: boolean;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Checkbox
      ariaLabel={label}
      label={showLabel ? label : undefined}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

export function AdminConfirm({
  open,
  title,
  description,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const text = useAdminText();
  return (
    <Modal
      isOpen={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      ariaLabel={title}
      className="max-w-lg p-6"
    >
      <h2 className="mb-5 pe-12 text-lg font-semibold text-gray-800 dark:text-white/90">
        {title}
      </h2>
      {description && <p className="mb-5 text-sm text-gray-600 dark:text-gray-300">{description}</p>}
      <div className="flex justify-end gap-2">
        <AButton disabled={busy} onClick={onClose}>
          {text("msg.cancel")}
        </AButton>
        <AButton active disabled={busy} onClick={onConfirm}>
          {text("msg.confirm")}
        </AButton>
      </div>
    </Modal>
  );
}
