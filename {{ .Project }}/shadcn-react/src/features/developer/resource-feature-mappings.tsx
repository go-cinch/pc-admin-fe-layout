'use client';

import { Icons } from '@/components/icons';
import type { ResourceFeature } from '@/features/permissions/types';
import { useAdminText } from '@/features/system/components/admin-ui';

const methodTone: Record<string, string> = {
  GET: 'text-emerald-700 dark:text-emerald-300',
  POST: 'text-blue-600 dark:text-blue-300',
  PUT: 'text-amber-700 dark:text-amber-300',
  PATCH: 'text-amber-700 dark:text-amber-300',
  DELETE: 'text-destructive'
};

export default function ResourceFeatureMappings({ feature }: { feature?: ResourceFeature }) {
  const textLabel = useAdminText();
  const t = (key: string) => textLabel(`developer.${key}`);
  if (!feature) return null;

  const empty = !feature.btn.length && !feature.http.length && !feature.grpc.length;

  return (
    <div className='grid gap-3.5'>
      {feature.permission_resource && (
        <div className='grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3'>
          <div className='pt-1 text-xs text-muted-foreground'>{t('permissionResource')}</div>
          <code className='inline-block w-fit rounded border bg-muted/45 px-2.5 py-1 text-xs'>
            {feature.permission_resource}
          </code>
        </div>
      )}

      {!!feature.entry_keys?.length && (
        <div className='grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3'>
          <div className='flex items-center gap-1.5 pt-1.5 text-xs text-muted-foreground'>
            <Icons.layoutTopLeft aria-hidden='true' className='size-3.5 shrink-0' />
            <span>{t('featureEntries')}</span>
            <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px]'>
              {feature.entry_keys.length}
            </span>
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {feature.entry_keys.map((key) => (
              <code
                key={key}
                className='break-all rounded border bg-muted/45 px-2.5 py-1.5 text-xs'
              >
                {key}
              </code>
            ))}
          </div>
        </div>
      )}

      {!!feature.btn.length && (
        <div className='grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3'>
          <div className='flex items-center gap-1.5 pt-1.5 text-xs text-muted-foreground'>
            <Icons.pointer aria-hidden='true' className='size-3.5 shrink-0' />
            <span>{t('frontendButtons')}</span>
            <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px]'>
              {feature.btn.length}
            </span>
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {feature.btn.map((key) => (
              <code
                key={key}
                className='break-all rounded border bg-muted/45 px-2.5 py-1.5 text-xs'
              >
                {key}
              </code>
            ))}
          </div>
        </div>
      )}

      {!!feature.http.length && (
        <div className='grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3'>
          <div className='flex items-center gap-1.5 pt-1.5 text-xs text-muted-foreground'>
            <Icons.network aria-hidden='true' className='size-3.5 shrink-0' />
            <span>{t('http')}</span>
            <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px]'>
              {feature.http.length}
            </span>
          </div>
          <div className='max-h-60 divide-y overflow-auto rounded-md border bg-muted/30 px-3 py-1'>
            {feature.http.map((endpoint, index) => (
              <div key={index} className='flex items-baseline gap-3 py-1.5 text-xs leading-relaxed'>
                <span
                  className={`min-w-[56px] shrink-0 text-[11px] font-semibold ${
                    methodTone[endpoint.method] ?? ''
                  }`}
                >
                  {endpoint.method}
                </span>
                <code className='min-w-0 break-all'>{endpoint.path}</code>
              </div>
            ))}
          </div>
        </div>
      )}

      {!!feature.grpc.length && (
        <div className='grid grid-cols-1 items-start gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3'>
          <div className='flex items-center gap-1.5 pt-1.5 text-xs text-muted-foreground'>
            <Icons.workflow aria-hidden='true' className='size-3.5 shrink-0' />
            <span>{t('grpc')}</span>
            <span className='inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px]'>
              {feature.grpc.length}
            </span>
          </div>
          <div className='max-h-60 divide-y overflow-auto rounded-md border bg-muted/30 px-3 py-1'>
            {feature.grpc.map((path) => (
              <div key={path} className='py-1.5 text-xs leading-relaxed'>
                <code className='break-all'>{path}</code>
              </div>
            ))}
          </div>
        </div>
      )}

      {empty && <p className='pt-2 text-xs text-muted-foreground'>{t('noMappings')}</p>}
    </div>
  );
}
