'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { useAdminIdentity, useAdminText } from '@/features/system/components/admin-ui';
import { hasManagementPage } from '@/features/system/management-access';
import type { Msg } from './api/types';
import { useMsgLocale } from './locale';

export default function MessageRecipients({ recipients }: { recipients: Msg['recipients'] }) {
  const canViewUsers = hasManagementPage(useAdminIdentity(), 'user');
  const text = useAdminText();
  const tr = useMsgLocale();

  return (
    <div className='flex min-w-0 flex-wrap gap-2' data-testid='message-recipients'>
      {recipients?.length ? (
        recipients.map(({ id, username, code }) => (
          <Badge
            key={id}
            variant='outline'
            className='h-auto max-w-full wrap-anywhere whitespace-normal'
          >
            {canViewUsers && username && code ? (
              <Link
                href={{ pathname: '/system/user', query: { code } }}
                aria-label={tr('viewRecipient', { username })}
                className='hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring'
              >
                {username}
              </Link>
            ) : (
              username || text('msg.deletedRecipient')
            )}
          </Badge>
        ))
      ) : (
        <p className='text-xs text-muted-foreground'>
          {text(recipients ? 'msg.noRecipients' : 'msg.recipientsUnavailable')}
        </p>
      )}
    </div>
  );
}
