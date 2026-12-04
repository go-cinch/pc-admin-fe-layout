import { createPasswordCredential, request } from '@/features/auth/api';
import { refreshCatalog } from '@/features/permissions/catalog-context';
import { systemListFields } from './list-fields';
import type { PageResult, ResourceKind, SystemRecord } from './types';

export async function listRecords(
  resource: ResourceKind,
  params: Record<string, string | number | boolean | undefined>
) {
  const query = new URLSearchParams({ f: systemListFields(resource, 'table', []) });
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && (value !== '' || key.endsWith('_exact')))
      query.set(key, String(value));
  return request<PageResult>(`/${resource}?${query}`);
}

export async function createRecord(resource: ResourceKind, payload: Record<string, unknown>) {
  let body = payload;
  if (resource === 'user' && typeof payload.password === 'string') {
    const { password, ...rest } = payload;
    body = {
      ...rest,
      ...(await createPasswordCredential(password)),
      username: String(payload.username).trim()
    };
  }
  const record = await request<SystemRecord>(
    `/${resource}${resource === 'user-group' ? '?f=actions,member_count,member_preview' : ''}`,
    {
      method: 'POST',
      headers: { 'x-idempotent': crypto.randomUUID() },
      body: JSON.stringify(body)
    }
  );
  const names = payload.names;
  if (resource === 'action' && names && typeof names === 'object' && Object.keys(names).length)
    await refreshCatalog();
  return record;
}

export async function updateRecord(
  resource: ResourceKind,
  id: number,
  payload: Record<string, unknown>
) {
  const record = await request<SystemRecord>(
    `/${resource}/${id}${resource === 'user-group' ? '?f=actions,member_count,member_preview' : ''}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  );
  if (resource === 'action' && (payload.names !== undefined || payload.word !== undefined))
    await refreshCatalog();
  return record;
}

export const deleteRecords = (resource: ResourceKind, ids: number[]) =>
  request(`/${resource}/${ids.join(',')}`, { method: 'DELETE' });

export async function listActionGroups(keyword = '') {
  const query = keyword ? `?keyword=${encodeURIComponent(keyword)}` : '';
  return request<{ items: string[] }>(`/action/group${query}`);
}


export function lockAccount(id: number, lock_expired_at: number) {
  return request('/user/'+id+'/lock',{method:'POST',body:JSON.stringify({lock_expired_at})});
}
export const unlockAccount = (id:number) => request('/user/'+id+'/unlock',{method:'POST'});
export const resetAuthenticator = (id:number) => request('/totp/reset/'+id,{method:'POST'});
export async function resetAccountPassword(id:number,password:string) {
  return request('/user/'+id+'/reset-password',{method:'POST',body:JSON.stringify(await createPasswordCredential(password))});
}
