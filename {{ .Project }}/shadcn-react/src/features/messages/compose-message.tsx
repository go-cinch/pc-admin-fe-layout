'use client';
import { useEffect, useState } from 'react';
import { useStore } from '@tanstack/react-form';
import { useAppForm } from '@/lib/form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import AssociationEditor from '@/features/system/components/association-editor';
import { Label } from '@/components/ui/label';
import { msgApi, msgChanged } from './api/service';
import type { MsgInput, Msg } from './api/types';
import { useMsgLocale } from './locale';
import { AdminDrawer } from '@/features/system/components/admin-ui';
import { Icons } from '@/components/icons';
import { useLocale } from '@/features/i18n/locale-context';
import { usePublicOptions } from '@/features/auth/public-options';
import { formatDateTime, parseDateTime } from './date-time';
const DAY_MS = 24 * 60 * 60 * 1000;
export default function ComposeMessage({
  close,
  saved
}: {
  close: () => void;
  saved: (record: Msg) => void;
}) {
  const tr = useMsgLocale(),
    { locale, timezone } = useLocale(),
    options = usePublicOptions(),
    zone = timezone === 'local' ? new Intl.DateTimeFormat().resolvedOptions().timeZone : timezone,
    configuredDays = options?.msg_broadcast_expiry_days,
    broadcastExpiryDays =
      typeof configuredDays === 'number' &&
      Number.isInteger(configuredDays) &&
      configuredDays > 0
        ? configuredDays
        : 90,
    [openedAt] = useState(() => Date.now());
  const [error, setError] = useState(''),
    [discard, setDiscard] = useState(false),
    [attempted, setAttempted] = useState(false);
  const [pending, setPending] = useState<Map<string, string>>(new Map());
  const unknown = pending.size > 0;
  function payloadFor(value: {
    title: string;
    content: string;
    type: string;
    scope: string;
    recipient_ids: number[];
    expiry: string;
  }): MsgInput {
    return {
      title: value.title,
      content: value.content,
      type: value.type as MsgInput['type'],
      scope: value.scope as MsgInput['scope'],
      recipient_ids: value.scope === 'targeted' ? value.recipient_ids : [],
      expired_at: value.expiry ? parseDateTime(value.expiry, zone) : null
    };
  }
  const form = useAppForm({
    defaultValues: {
      title: '',
      content: '',
      type: 'notice',
      scope: '',
      recipient_ids: [] as number[],
      expiry: ''
    },
    onSubmit: async ({ value }) => {
      setError('');
      const payload = payloadFor(value);
      const key = JSON.stringify(payload),
        sendKey = pending.get(key) ?? crypto.randomUUID();
      try {
        const record = await msgApi.send(payload, sendKey);
        setPending(new Map());
        msgChanged();
        saved(record);
      } catch (error) {
        const failure = error as Error & { status?: number; data?: { error_code?: string } };
        if (failure.status === undefined || failure.status >= 500) {
          setPending((old) => new Map(old).set(key, sendKey));
        } else if (pending.has(key) && failure.status === 404) {
          setPending((old) => {
            const next = new Map(old);
            next.delete(key);
            return next;
          });
          setError(failure.message);
        } else if (failure.data?.error_code === 'MSG_INVALID_RECIPIENT') {
          setError(tr('invalidRecipients'));
        } else setError(failure.message);
      }
    }
  });
  const scope = useStore(form.store, (s) => s.values.scope),
    dirty = useStore(form.store, (s) => s.isDirty),
    busy = useStore(form.store, (s) => s.isSubmitting);
  const values = useStore(form.store, (state) => state.values);
  const previous = pending.has(JSON.stringify(payloadFor(values)));
  const sendText = tr(unknown ? (previous ? 'confirmSend' : 'sendAsNew') : 'send');
  useEffect(() => {
    if (attempted) void form.validateAllFields('submit');
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- repaint submitted validation errors when the application locale changes
  }, [locale, attempted, form]);
  useEffect(() => {
    if (!dirty) return;
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty]);
  function requestClose() {
    if (busy) return;
    if (dirty) setDiscard(true);
    else close();
  }
  return (
    <>
      <AdminDrawer
        open
        title={tr('send')}
        recordContext={{ entity: tr('manage'), mode: 'create', width: 600, busy }}
        onClose={requestClose}
        footer={
          <DialogFooter className='w-full sm:justify-between'>
            <Button type='button' variant='outline' disabled={busy} onClick={requestClose}>
              {tr('cancel')}
            </Button>
            <Button type='submit' form='message-compose-form' disabled={busy} aria-busy={busy}>
              <Icons.send />
              {sendText}
            </Button>
          </DialogFooter>
        }
      >
        <form
          data-testid='message-editor'
          id='message-compose-form'
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setAttempted(true);
            void form.handleSubmit();
          }}
        >
          {unknown && (
            <p role='alert' className='mb-3 rounded border border-amber-500/50 p-3 text-sm'>
              {tr('sendUnknown')}
            </p>
          )}
          <fieldset disabled={busy} className='space-y-4'>
            <form.AppField
              name='title'
              validators={{
                onSubmit: ({ value }) =>
                  !value.trim() || [...value.trim()].length > 200
                    ? { message: tr('titleError') }
                    : undefined
              }}
            >
              {(field) => <field.TextField label={tr('title')} required />}
            </form.AppField>
            <form.AppField
              name='content'
              validators={{
                onSubmit: ({ value }) =>
                  !value.trim() || [...value.trim()].length > 20000
                    ? { message: tr('contentError') }
                    : undefined
              }}
            >
              {(field) => <field.TextareaField label={tr('content')} required rows={5} />}
            </form.AppField>
            <form.AppField name='type'>
              {(field) => (
                <field.SelectField
                  label={tr('type')}
                  options={['system', 'notice'].map((value) => ({
                    value,
                    label: tr(value)
                  }))}
                />
              )}
            </form.AppField>
            <form.AppField
              name='scope'
              validators={{
                onSubmit: ({ value }) =>
                  !value
                    ? { message: locale === 'zh-CN' ? '请选择发送范围' : 'Select an audience' }
                    : undefined
              }}
            >
              {(field) => (
                <field.SelectField
                  label={tr('scope')}
                  placeholder={locale === 'zh-CN' ? '请选择发送范围' : 'Select an audience'}
                  required
                  options={['all', 'targeted'].map((value) => ({
                    value,
                    label: tr(value)
                  }))}
                />
              )}
            </form.AppField>
            <div hidden={scope !== 'targeted'}>
              <form.Field
                name='recipient_ids'
                validators={{
                  onSubmit: ({ value }) =>
                    scope === 'targeted' && (!value.length || value.length > 1000)
                      ? { message: tr('recipientError') }
                      : undefined
                }}
              >
                {(field) => (
                  <div>
                    <Label>{tr('recipients')}</Label>
                    <AssociationEditor
                      resource='user'
                      kind='recipient'
                      value={field.state.value}
                      onChange={(value) => {
                        setError('');
                        field.handleChange(value.map(Number));
                      }}
                    />

                    {field.state.meta.errors.map((err, i) => (
                      <p key={i} className='text-destructive' role='alert'>
                        {err?.message}
                      </p>
                    ))}
                  </div>
                )}
              </form.Field>
            </div>
            <form.AppField
              name='expiry'
              validators={{
                onSubmit: ({ value }) => {
                  if (!value) return undefined;
                  const parsed = parseDateTime(value, zone);
                  const now = Date.now();
                  const max = scope === 'all' ? now + broadcastExpiryDays * DAY_MS : undefined;
                  if (!Number.isFinite(parsed) || parsed <= now || (max !== undefined && parsed > max)) {
                    return {
                      message:
                        scope === 'all'
                          ? tr('broadcastExpiryError', { days: broadcastExpiryDays })
                          : tr('expiryError')
                    };
                  }
                  return undefined;
                }
              }}
            >
              {(field) => (
                <field.TextField
                  type='datetime-local'
                  step={1}
                  min={formatDateTime(openedAt + 1000, zone).replace(' ', 'T')}
                  max={
                    scope === 'all'
                      ? formatDateTime(openedAt + broadcastExpiryDays * DAY_MS, zone).replace(' ', 'T')
                      : undefined
                  }
                  description={
                    scope === 'all'
                      ? tr('broadcastExpiryPlaceholder', { days: broadcastExpiryDays })
                      : undefined
                  }
                  label={tr('expiry')}
                />
              )}
            </form.AppField>
            {error && (
              <p role='alert' className='text-destructive'>
                {error}
              </p>
            )}
          </fieldset>
        </form>
      </AdminDrawer>
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{tr('confirm')}</DialogTitle>
          </DialogHeader>
          <p>{tr('unsaved')}</p>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDiscard(false)}>
              {tr('cancel')}
            </Button>
            <Button onClick={close}>{tr('confirm')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
