'use client';
import * as React from 'react';
import { useCallback, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/features/i18n/locale-context';
import english from '@/features/admin/en.json';
import chinese from '@/features/admin/zh.json';
import { hasAuditControl } from '@/features/audit/access';
import { effectiveTimezone } from '@/features/admin/model';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
export const panelClass = 'rounded-lg border bg-card p-5 text-card-foreground';
export const mutedClass = 'text-sm text-muted-foreground';
export function AButton({
  children,
  testId,
  ariaLabel,
  busy,
  danger = false,
  onClick,
  active,
  disabled = false
}: {
  children: ReactNode;
  testId?: string;
  ariaLabel?: string;
  busy?: boolean;
  danger?: boolean;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      data-testid={testId}
      aria-label={ariaLabel}
      aria-busy={busy}
      aria-pressed={active}
      type='button'
      size='sm'
      variant={danger ? 'destructive' : active ? 'default' : 'outline'}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
export function useAdminText() {
  const { locale } = useLocale();
  return useCallback(
    (key: string, params: Record<string, string | number> = {}) => {
      let value: unknown = locale === 'zh-CN' ? chinese : english;
      for (const part of key.split('.'))
        value =
          value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
      let result = typeof value === 'string' ? value : key;
      for (const [name, replacement] of Object.entries(params))
        result = result.replaceAll(`{${name}}`, String(replacement));
      return result;
    },
    [locale]
  );
}
export function useAdminTimezone() {
  return effectiveTimezone(useLocale().timezone);
}

import { usePreferences } from '@/features/preferences/context';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
export function AdminDrawer({
  open,
  title,
  onClose,
  children,
  footer,
  bare = false,
  wide = false,
  recordContext
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  bare?: boolean;
  wide?: boolean;
  recordContext?: {
    entity: string;
    id?: number;
    mode: 'create' | 'edit' | 'detail';
    width: 600 | 720 | 1000;
    busy?: boolean;
    actionWord?: string;
  };
}) {
  const text = useAdminText();
  const { settings } = usePreferences();
  const { pick } = useLocale();
  const [full, setFull] = React.useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        if (!value && !recordContext?.busy) onClose();
      }}
    >
      <SheetContent
        showCloseButton={false}
        className={
          recordContext
            ? 'gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-(--record-drawer-width)'
            : full && settings.custom?.enable_form_fullscreen !== false
              ? 'gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none'
              : wide
                ? 'gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-5xl'
                : 'gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl'
        }
        style={
          recordContext
            ? ({ '--record-drawer-width': `${recordContext.width}px` } as React.CSSProperties)
            : undefined
        }
        data-testid={open ? 'management-drawer' : undefined}
      >
        {bare ? (
          <SheetTitle className='sr-only'>{title}</SheetTitle>
        ) : recordContext ? (
          <SheetHeader
            data-testid='management-drawer-heading'
            className='relative gap-3 border-b px-7 pt-6 pb-5'
          >
            <div className='flex items-center gap-2.5 pr-10 text-xs text-muted-foreground'>
              <span>{text('system.menu.system')}</span>
              <span aria-hidden='true'>/</span>
              <span>{recordContext.entity}</span>
            </div>
            <div className='flex flex-wrap items-center gap-2 pr-10'>
              <SheetTitle>{title}</SheetTitle>
              {recordContext.id !== undefined && (
                <span className='rounded border px-1.5 text-xs text-muted-foreground'>
                  #{recordContext.id}
                </span>
              )}
            </div>
            {recordContext.actionWord && (
              <div className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
                <span>{text('system.fields.word')}</span>
                <code data-testid='action-editing-word' className='wrap-anywhere'>
                  {recordContext.actionWord}
                </code>
              </div>
            )}
            <Button
              type='button'
              size='icon-sm'
              variant='ghost'
              className='absolute top-5 right-6'
              aria-label={text('system-cards.close')}
              disabled={recordContext.busy}
              onClick={onClose}
            >
              <Icons.close />
            </Button>
          </SheetHeader>
        ) : (
          <SheetHeader
            data-testid='management-drawer-heading'
            className='flex-row items-center justify-between border-b p-5'
          >
            <SheetTitle>{title}</SheetTitle>
            <div className='flex gap-2'>
              {settings.custom?.enable_form_fullscreen !== false && (
                <AButton onClick={() => setFull(!full)}>
                  {full ? pick('Exit fullscreen', '退出全屏') : pick('Fullscreen', '全屏')}
                </AButton>
              )}
              <AButton onClick={onClose}>{text('system-cards.close')}</AButton>
            </div>
          </SheetHeader>
        )}
        <div
          role={bare ? undefined : 'region'}
          aria-label={bare ? undefined : title}
          tabIndex={bare ? undefined : 0}
          className={
            bare
              ? 'min-h-0 flex-1 overflow-hidden'
              : cn(
                  'min-h-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
                  recordContext ? 'px-7 py-5' : 'p-5'
                )
          }
          data-testid='management-drawer-body'
          data-mode={recordContext?.mode}
          aria-busy={recordContext?.busy}
        >
          {children}
        </div>
        {footer && (
          <footer
            className={cn(
              'flex shrink-0 gap-2 border-t',
              recordContext
                ? 'justify-between px-7 py-[18px] [&_button]:min-h-[38px] [&_button]:px-3 sm:[&_button]:px-[18px]'
                : 'justify-end p-5'
            )}
          >
            {footer}
          </footer>
        )}
      </SheetContent>
    </Sheet>
  );
}

import { StyledSelect } from './record-selects';
import { useAuth } from '@/features/auth/auth-context';
import { useSearchParams } from 'next/navigation';
export function ASelect({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <StyledSelect
      ariaLabel={label}
      value={value}
      onChange={onChange}
      options={options}
      className='min-w-32'
    />
  );
}
export function useAuditAccess(kind: 'login' | 'operation') {
  const { user } = useAuth();
  const params = useSearchParams();
  const menus = user?.permission.menus ?? [];
  return {
    identity: user?.id,
    username: params.get('username') ?? '',
    read: menus.includes(`/audit/${kind}`),
    query: hasAuditControl(user, kind, 'query'),
    reset: hasAuditControl(user, kind, 'reset-query'),
    refresh: hasAuditControl(user, kind, 'refresh'),
    detail: hasAuditControl(user, kind, 'view-detail'),
    export: hasAuditControl(user, kind, 'export-report'),
    menu: menus.includes('*') || menus.includes(`/audit/${kind}`)
  };
}
export function useAdminIdentity() {
  return useAuth().user;
}

import { Checkbox } from '@/components/ui/checkbox';
export function ACheck({
  label,
  checked,
  onChange,
  disabled = false
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Checkbox
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={(value) => onChange(value === true)}
    />
  );
}

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
export function AdminConfirm({
  open,
  title,
  busy,
  onClose,
  onConfirm,
  confirmLabel,
  cancelLabel,
  description
}: {
  open: boolean;
  title: string;
  confirmLabel?: string;
  cancelLabel?: string;
  description?: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const text = useAdminText();
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <AButton disabled={busy} onClick={onClose}>
            {cancelLabel ?? text('msg.cancel')}
          </AButton>
          <AButton active disabled={busy} onClick={onConfirm}>
            {confirmLabel ?? text('msg.confirm')}
          </AButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
