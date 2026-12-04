'use client';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@/components/ui/breadcrumb';
import { useBreadcrumbs } from '@/hooks/use-breadcrumbs';
import { Icons } from '@/components/icons';
import { navigationGroupIcons, pageIcons } from '@/components/layout/navigation-icons';
import { usePreferences } from '@/features/preferences/context';
import { useLocale } from '@/features/i18n/locale-context';
import { Fragment } from 'react';

export function Breadcrumbs() {
  const breadcrumbs = useBreadcrumbs();
  const { settings } = usePreferences();
  const { pick } = useLocale();
  const items =
    settings.breadcrumb?.show_home === true
      ? [{ link: '/', title: pick('Home', '首页') }, ...breadcrumbs]
      : breadcrumbs;
  if (!items.length || (items.length === 1 && settings.breadcrumb?.hide_only_one === true))
    return null;

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {items.map((item, index) => {
          const Icon =
            item.link === '/profile'
              ? undefined
              : (pageIcons[item.link] ?? navigationGroupIcons['admin:' + item.link.slice(1)]);
          const text = (
            <>
              {settings.breadcrumb?.show_icon !== false && Icon && (
                <Icon className='size-4' aria-hidden='true' />
              )}
              {item.title}
            </>
          );
          const last = index === items.length - 1;
          return (
            <Fragment key={item.link}>
              <BreadcrumbItem>
                {last ? (
                  <BreadcrumbPage className='flex items-center gap-1'>{text}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink className='flex items-center gap-1' href={item.link}>
                    {text}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!last && (
                <BreadcrumbSeparator>
                  <Icons.chevronRight />
                </BreadcrumbSeparator>
              )}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
