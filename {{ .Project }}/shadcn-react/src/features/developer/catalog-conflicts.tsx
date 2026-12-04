'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAdminText } from '@/features/system/components/admin-ui';
import type { Conflict } from './catalog-model';

type Choice = { mode: 'online' | 'local' | 'manual'; text: string };
type Resolution = { path: string[]; value: unknown };
const display = (value: unknown) =>
  typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '—');

export default function CatalogConflicts({
  conflicts,
  disabled,
  onApply
}: {
  conflicts: Conflict[];
  disabled: boolean;
  onApply: (values: Resolution[]) => void;
}) {
  const text = useAdminText();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [error, setError] = useState('');
  const t = (key: string) => text('developer.' + key);
  function apply() {
    const values: Resolution[] = [];
    for (const conflict of conflicts) {
      const choice = choices[JSON.stringify(conflict.path)];
      if (!choice) return;
      let value = choice.mode === 'online' ? conflict.before : conflict.after;
      if (choice.mode === 'manual') {
        try {
          value =
            typeof (conflict.after ?? conflict.before) === 'string'
              ? choice.text
              : JSON.parse(choice.text);
        } catch {
          setError(t('invalidJson'));
          return;
        }
      }
      values.push({ path: conflict.path, value });
    }
    onApply(values);
  }
  return (
    <section
      data-testid='catalog-conflicts'
      className='grid gap-3 rounded-lg border border-amber-500/60 p-4'
    >
      <h3 className='font-semibold'>{t('resolveConflicts')}</h3>
      {conflicts.map((conflict) => {
        const path = JSON.stringify(conflict.path),
          title = conflict.path.join(' / '),
          choice = choices[path];
        return (
          <article key={path} className='grid gap-3 border-t pt-3'>
            <h4 className='break-words font-mono text-sm' data-testid='conflict-path' title={title}>
              {title}
            </h4>
            <div className='grid gap-3 sm:grid-cols-2'>
              {(['online', 'local'] as const).map((mode) => (
                <div className='min-w-0' key={mode}>
                  <div className='text-sm text-muted-foreground'>
                    {t(mode === 'online' ? 'onlineLatest' : 'localDraft')}
                  </div>
                  <pre
                    data-testid={'conflict-' + mode}
                    className='my-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border p-2'
                  >
                    {display(mode === 'online' ? conflict.before : conflict.after)}
                  </pre>
                  <Button
                    type='button'
                    size='sm'
                    disabled={disabled}
                    variant={choice?.mode === mode ? 'default' : 'outline'}
                    aria-pressed={choice?.mode === mode}
                    onClick={() => {
                      setError('');
                      setChoices((old) => ({ ...old, [path]: { mode, text: '' } }));
                    }}
                  >
                    {t(mode === 'online' ? 'useOnline' : 'keepLocal')}
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type='button'
              size='sm'
              variant='outline'
              className='justify-self-start'
              disabled={disabled}
              onClick={() =>
                setChoices((old) => ({
                  ...old,
                  [path]: { mode: 'manual', text: display(conflict.after) }
                }))
              }
            >
              {t('manualEdit')}
            </Button>
            {choice?.mode === 'manual' && (
              <Textarea
                aria-label={t('mergeResult')}
                value={choice.text}
                disabled={disabled}
                onChange={(e) =>
                  setChoices((old) => ({
                    ...old,
                    [path]: { mode: 'manual', text: e.target.value }
                  }))
                }
              />
            )}
          </article>
        );
      })}
      {error && (
        <p role='alert' className='text-destructive'>
          {error}
        </p>
      )}
      <Button
        type='button'
        className='justify-self-start'
        disabled={disabled || Object.keys(choices).length !== conflicts.length}
        onClick={apply}
      >
        {t('applyMerge')}
      </Button>
    </section>
  );
}
