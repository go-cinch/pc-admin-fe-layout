import { refreshI18nCatalog } from '@/locales'
import { authClient, createPasswordCredential } from './auth-service'
import { sanitizeActionPayload } from './permission-catalog'

export interface PageResult<T> {
  items: T[]
  p: number
  s: number
  t: number
}
export interface ActionRecord {
  id: number
  name: string
  group: string
  word: string
  code: string
  manageable?: boolean
  created_at: number
  updated_at: number
}
export interface RoleRecord {
  action_summaries?: Array<{ code: string; name: string; group: string }>
  id: number
  name: string
  word: string
  action_codes: string[]
  actions: ActionRecord[]
  manageable?: boolean
  created_at: number
  updated_at: number
}
export interface UserRecord {
  id: number
  username: string
  code: string
  role_id?: number
  role?: RoleRecord
  action_codes: string[]
  actions: ActionRecord[]
  status: 0 | 1 | 2
  metadata: Record<string, unknown>
  wrong: number
  login_count: number
  last_logged_in_at?: number
  manageable?: boolean
  created_at: number
  updated_at: number
}
export interface UserGroupRecord {
  action_summaries?: Array<{ code: string; name: string; group: string }>
  id: number
  name: string
  word: string
  action_codes: string[]
  actions: ActionRecord[]
  member_count?: number
  member_preview?: Array<{ id: number; username: string; code: string }>
  users: Array<{ id: number; username: string; code: string }>
  manageable?: boolean
  created_at: number
  updated_at: number
}
export interface DictionaryRecord {
  id: number
  key: string
  name: string
  value: unknown
  description: string
  enabled: boolean
  created_at: number
  updated_at: number
}
export interface WhitelistRecord {
  id: number
  category: 0 | 1
  resource: string
  created_at: number
  updated_at: number
}
export type SystemRecord =
  | ActionRecord
  | RoleRecord
  | UserRecord
  | UserGroupRecord
  | DictionaryRecord
  | WhitelistRecord
export type ResourceKind = 'action' | 'role' | 'user' | 'user-group' | 'dictionary' | 'whitelist'
export type Payload = Record<string, unknown>

export async function listResource<T extends SystemRecord>(
  resource: ResourceKind,
  params: Record<string, unknown> = {}
) {
  return (
    await authClient.get<PageResult<T>>(`/${resource}`, {
      params
    })
  ).data
}

export async function createResource<T extends SystemRecord>(
  resource: ResourceKind,
  payload: Payload
) {
  let body: Payload = resource === 'action' ? { ...sanitizeActionPayload(payload) } : { ...payload }
  let renewCredential: (() => ReturnType<typeof createPasswordCredential>) | undefined
  if (resource === 'user') {
    const password = String(body.password || '')
    delete body.password
    renewCredential = () => createPasswordCredential(password)
    body = { ...body, ...(await renewCredential()) }
  }
  const record = (
    await authClient.post<T>(`/${resource}`, body, {
      ...(renewCredential ? { renewCredential } : {}),
      headers: { 'x-idempotent': crypto.randomUUID() },
      params:
        resource === 'user-group'
          ? { f: 'id,created_at,updated_at,name,word,action_codes,actions,member_count,member_preview,manageable' }
          : {}
    })
  ).data
  if (
    resource === 'action' &&
    body.names &&
    typeof body.names === 'object' &&
    Object.keys(body.names).length > 0
  )
    await refreshI18nCatalog()
  return record
}

export async function updateResource<T extends SystemRecord>(
  resource: ResourceKind,
  id: number,
  payload: Payload
) {
  let body: Payload = resource === 'action' ? { ...sanitizeActionPayload(payload) } : { ...payload }
  if (resource === 'user' && body.password) {
    const password = String(body.password)
    delete body.password
    body = { ...body, ...(await createPasswordCredential(password)) }
  } else if (resource === 'user') {
    delete body.password
  }
  const record = (
    await authClient.patch<T>(`/${resource}/${id}`, body, {
      params:
        resource === 'user-group'
          ? { f: 'id,created_at,updated_at,name,word,action_codes,actions,member_count,member_preview,manageable' }
          : {}
    })
  ).data
  if (resource === 'action' && (body.names !== undefined || body.word !== undefined))
    await refreshI18nCatalog()
  return record
}

export async function deleteResources(resource: ResourceKind, ids: number[]) {
  await authClient.delete(`/${resource}/${ids.join(',')}`)
}

export async function resetManagedPassword(id: number, password: string) {
  const renewCredential = () => createPasswordCredential(password)
  const options = { renewCredential, headers: {} }
  await authClient.post(`/user/${id}/reset-password`, await renewCredential(), options)
}
export async function setManagedLock(id: number, expiry?: number) {
  if (expiry === undefined) await authClient.post(`/user/${id}/unlock`)
  else await authClient.post(`/user/${id}/lock`, { lock_expired_at: expiry })
}
export async function resetManagedTotp(id: number) {
  await authClient.post(`/totp/reset/${id}`)
}
