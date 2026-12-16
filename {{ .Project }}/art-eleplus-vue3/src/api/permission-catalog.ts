import { authRequestClient } from './catalog-client'
import { refreshI18nCatalog } from '@/locales'
import { $t } from '@/locales'
import { ElMessage } from 'element-plus'

import { createPasswordCredential as createRegistrationPasswordCredentialApi } from './auth-service'

export interface PageParams {
  p?: number
  s?: number
  [key: string]: boolean | number | string | undefined
}

type FieldNames<F extends string> = F extends `${infer First},${infer Rest}`
  ? FieldNames<Rest> | First
  : F
export type SelectedRecord<T, F extends string> = string extends F
  ? Partial<T>
  : Pick<T, Extract<FieldNames<F>, keyof T>>

interface ListApi<T> {
  <F extends string>(params: PageParams & { f: F }): Promise<PageResult<SelectedRecord<T, F>>>
  (params?: PageParams): Promise<PageResult<T>>
}

export interface PageResult<T> {
  items: T[]
  p: number
  s: number
  t: number
}

export interface ActionUI {
  menu_key: string
  parent_menu_key?: string
  menu_path: string
  page_entry: boolean
  button_keys?: string[]
}
export interface ActionResourceBinding {
  resource_key: string
  operation: string
  feature_keys?: null | string[]
}
export interface ActionConfig {
  permission_scope?: '*'
  bindings?: ActionResourceBinding[]
  resource_keys?: string[]
  feature_keys?: string[]
  builtin?: 'default'
  ui?: ActionUI[]
  endpoints?: { protocol: 'grpc' | 'http'; method: string; path: string }[]
}

export interface ActionRecord {
  names?: Record<string, string>
  scope?: string
  config?: ActionConfig
  code: string
  created_at: number
  group: string
  id: number
  name: string
  updated_at: number
  word: string
  manageable?: boolean
}

export type ActionSummary = Pick<ActionRecord, 'code' | 'group' | 'name'>

export interface RoleRecord {
  action_summaries?: ActionSummary[]
  action_codes: string[]
  actions: ActionRecord[]
  created_at: number
  id: number
  name: string
  updated_at: number
  word: string
  manageable?: boolean
}

export interface UserRecord {
  permission_sources?: UserPermissionSource[]
  action_codes: string[]
  actions: ActionRecord[]
  code: string
  created_at: number
  id: number
  last_logged_in_at?: null | number
  login_count: number
  metadata: Record<string, unknown>
  role?: null | RoleRecord
  role_summary?: null | Pick<RoleRecord, 'id' | 'name' | 'word'>
  role_id?: null | number
  status: 0 | 1 | 2
  updated_at: number
  username: string
  wrong: number
  manageable?: boolean
}

export interface UserPermissionSource {
  kind: 'direct' | 'group' | 'role'
  id: number
  name: string
  action_codes: string[]
  actions: Pick<ActionRecord, 'code' | 'word' | 'config'>[]
}

export interface UserSummary {
  code: string
  id: number
  username: string
}

export interface UserGroupRecord {
  action_summaries?: ActionSummary[]
  action_codes: string[]
  actions?: ActionRecord[]
  created_at: number
  id: number
  name: string
  updated_at: number
  users?: UserSummary[]
  member_count?: number
  member_preview?: UserSummary[]
  word: string
  manageable?: boolean
}

export interface DictionaryRecord {
  created_at: number
  description: string
  enabled: boolean
  id: number
  key: string
  name: string
  revision?: number
  revisions?: Record<string, number>
  updated_at: number
  value: unknown
}

export interface ActionPayload {
  names?: Record<string, string>
  config?: ActionConfig
  group?: string
  word?: string
}

export interface RolePayload {
  action_codes?: string[]
  action_bindings?: ActionResourceBinding[]
  name?: string
  word?: string
}

export interface UserPayload {
  action_codes?: string[]
  action_bindings?: ActionResourceBinding[]
  metadata?: Record<string, unknown>
  password?: string
  role_id?: number
  status?: 0 | 1 | 2
  username?: string
}

interface CreateUserRequest {
  action_codes?: string[]
  action_bindings?: ActionResourceBinding[]
  challenge_id: string
  credential: string
  metadata?: Record<string, unknown>
  role_id?: number
  username: string
}

interface UpdateUserRequest extends Omit<UserPayload, 'password'> {
  challenge_id?: string
  credential?: string
}

export interface UserGroupPayload {
  add_user_ids?: number[]
  remove_user_ids?: number[]
  action_codes?: string[]
  action_bindings?: ActionResourceBinding[]
  name?: string
  user_ids?: number[]
  word?: string
}

export interface DictionaryPayload {
  expected_revision?: number
  description?: string
  enabled?: boolean
  key?: string
  name?: string
  value?: unknown
}

export function sanitizeActionConfig(config?: ActionConfig): ActionConfig | undefined {
  if (!config) return config
  const { endpoints: _endpoints, ui: _ui, ...rest } = config
  return rest
}

export function sanitizeActionPayload(data: ActionPayload): ActionPayload {
  if (!data.config) return data
  return { ...data, config: sanitizeActionConfig(data.config) }
}

function list<T>(resource: string, params: PageParams) {
  return authRequestClient.get<PageResult<T>>(`/${resource}`, { params })
}

function create<T, P>(resource: string, idempotencyKey: string, data: P) {
  return authRequestClient.post<T>(`/${resource}`, data, {
    headers: { 'x-idempotent': idempotencyKey }
  })
}

function update<T, P>(resource: string, id: number, data: P) {
  return authRequestClient.request<T>(`/${resource}/${id}`, {
    data,
    method: 'PATCH'
  })
}

async function remove(resource: string, ids: number[]) {
  await authRequestClient.delete<unknown>(`/${resource}/${ids.join(',')}`)
}

export const listActions: ListApi<ActionRecord> = (params: PageParams = {}) =>
  list<ActionRecord>('action', params)
export function getAction<F extends string>(
  id: number,
  params: { f: F }
): Promise<SelectedRecord<ActionRecord, F>>
export function getAction(id: number): Promise<ActionRecord>
export function getAction(id: number, params?: { f: string }) {
  return authRequestClient.get<ActionRecord>(`/action/${id}`, {
    params: params ?? {}
  })
}
export const createAction = async (idempotencyKey: string, data: ActionPayload) => {
  const sanitized = sanitizeActionPayload(data)
  const { names, ...fields } = sanitized
  const hasNames = Boolean(names && Object.keys(names).length > 0)
  const record = await create<ActionRecord, ActionPayload>(
    'action',
    idempotencyKey,
    hasNames ? sanitized : fields
  )
  if (hasNames) await refreshI18nCatalog()
  return record
}
export const updateAction = async (id: number, data: ActionPayload) => {
  const record = await update<ActionRecord, ActionPayload>('action', id, sanitizeActionPayload(data))
  if (data.names !== undefined || data.word !== undefined) await refreshI18nCatalog()
  return record
}
export const deleteActions = (ids: number[]) => remove('action', ids)

export const listRoles: ListApi<RoleRecord> = (params: PageParams = {}) =>
  list<RoleRecord>('role', params)
export const createRole = (idempotencyKey: string, data: RolePayload) =>
  create<RoleRecord, RolePayload>('role', idempotencyKey, data)
export const updateRole = (id: number, data: RolePayload) =>
  update<RoleRecord, RolePayload>('role', id, data)
export const deleteRoles = (ids: number[]) => remove('role', ids)

export const listUsers: ListApi<UserRecord> = (params: PageParams = {}) =>
  list<UserRecord>('user', params)
export const createUser = async (idempotencyKey: string, data: UserPayload) => {
  const username = data.username?.trim()
  if (!username || !data.password) {
    throw new TypeError('Username and password are required')
  }
  const encrypted = await createRegistrationPasswordCredentialApi(data.password)
  const request: CreateUserRequest = {
    action_codes: data.action_codes,
    action_bindings: data.action_bindings,
    metadata: data.metadata,
    role_id: data.role_id,
    username,
    ...encrypted
  }
  return create<UserRecord, CreateUserRequest>('user', idempotencyKey, request)
}
export const updateUser = async (id: number, data: UserPayload) => {
  const { password, ...fields } = data
  let request: UpdateUserRequest = fields
  if (password) {
    const encrypted = await createRegistrationPasswordCredentialApi(password)
    request = { ...fields, ...encrypted }
  }
  return update<UserRecord, UpdateUserRequest>('user', id, request)
}
export const deleteUsers = (ids: number[]) => remove('user', ids)

const groupFields =
  'id,created_at,updated_at,name,word,action_codes,actions,member_count,member_preview,manageable'
export const listUserGroups: ListApi<UserGroupRecord> = (params: PageParams = {}) =>
  list<UserGroupRecord>('user-group', { f: groupFields, ...params })
export const listUserGroupMembers = (id: number, params: PageParams = {}) =>
  authRequestClient.get<PageResult<UserSummary>>(`/user-group/${id}/member`, {
    params
  })
export const createUserGroup = (idempotencyKey: string, data: UserGroupPayload) =>
  authRequestClient.post<UserGroupRecord>('/user-group', data, {
    headers: { 'x-idempotent': idempotencyKey },
    params: { f: groupFields }
  })
export const updateUserGroup = (id: number, data: UserGroupPayload) =>
  authRequestClient.request<UserGroupRecord>(`/user-group/${id}`, {
    data,
    method: 'PATCH',
    params: { f: groupFields }
  })
export const deleteUserGroups = (ids: number[]) => remove('user-group', ids)

export const listDictionaries: ListApi<DictionaryRecord> = (params: PageParams = {}) =>
  list<DictionaryRecord>('dictionary', params)
export const createDictionary = (idempotencyKey: string, data: DictionaryPayload) =>
  create<DictionaryRecord, DictionaryPayload>('dictionary', idempotencyKey, data)
export const updateDictionary = async (id: number, data: DictionaryPayload) => {
  const result = await update<DictionaryRecord, DictionaryPayload>('dictionary', id, data)
  if (
    result.key === 'PERMISSION_CATALOG' ||
    result.key === 'I18N_META' ||
    result.key.startsWith('I18N_MESSAGES_')
  ) {
    await refreshI18nCatalog()
  }
  return result
}

export interface MetadataScope {
  key: string
  enabled: boolean
}
export interface MetadataRevisions {
  core: number
  scopes: Record<string, number>
  locales: Record<string, number>
}
export interface MetadataDocument {
  schema_version: number
  default_locale: string
  scopes: MetadataScope[]
  operations: string[]
  group_order?: string[]
  group_defaults?: Record<string, boolean>
  resource_catalog: ResourceCatalog
  locales: { enabled: boolean; name: string; tag: string }[]
  messages: Record<string, Record<string, unknown>>
  metadata?: Record<string, unknown>
}
export interface MetadataScopeAccess {
  all: boolean
  scopes: string[]
}
export interface MetadataRecord {
  revision?: number
  revisions: MetadataRevisions
  updated_at: number
  value: MetadataDocument
  scope_access?: MetadataScopeAccess
}
export interface ResourceCatalogPatch {
  resources?: Record<string, null | ResourceNode>
  buttons?: Record<string, null | ResourceFeature>
}
export interface PublishMetadataPayload {
  expected_revision?: number
  expected_revisions?: MetadataRevisions
  default_locale?: string
  scopes?: MetadataScope[]
  group_order?: string[]
  group_defaults_patch?: Record<string, boolean | null>
  resource_catalog_patch?: ResourceCatalogPatch
  locales?: { enabled: boolean; name: string; tag: string }[]
  messages_patch?: Record<string, unknown>
  metadata_patch?: Record<string, unknown>
  group_renames?: Record<string, string>
  resource_renames?: Record<string, string>
  feature_renames?: Record<string, string>
}

export const getSystemMetadata = () => authRequestClient.get<MetadataRecord>('/metadata')

export async function publishSystemMetadata(data: PublishMetadataPayload) {
  const result = await authRequestClient.request<MetadataRecord>('/metadata', {
    method: 'PATCH',
    data
  })
  try {
    await refreshI18nCatalog()
  } catch {
    ElMessage.warning($t('developer.translationRefreshFailed'))
  }
  return result
}

export const deleteDictionaries = (ids: number[]) => remove('dictionary', ids)

// Details and editors hydrate independently of a sparse list row.
export const systemDetailFields: Record<string, string> = {
  action: 'id,created_at,updated_at,code,name,names,group,word,scope,config,manageable',
  role: 'id,created_at,updated_at,name,word,action_codes,actions,manageable',
  user: 'id,created_at,updated_at,username,code,role_id,role_summary,last_logged_in_at,login_count,status,metadata,wrong,action_codes,actions,permission_sources,manageable',
  'user-group': groupFields,
  dictionary: 'id,created_at,updated_at,key,name,value,description,enabled'
}

export function getSystemRecord<T>(resource: string, id: number) {
  const fields = systemDetailFields[resource]
  return authRequestClient.get<T>(`/${resource}/${id}`, {
    params: fields ? { f: fields } : {}
  })
}

export interface ResourceEntry {
  path: string
  parent_menu_key?: string
}
export interface ResourceOperation {
  entry_keys: string[]
  button_keys: string[]
}
export interface ResourceChildOrder {
  kind: 'node' | 'reference'
  key: string
}
export interface ResourceNode {
  permission_group?: string
  permission_scope?: '*'
  frontend_visible?: boolean
  child_order?: ResourceChildOrder[]
  kind: 'directory' | 'resource'
  parent?: string
  references?: string[]
  reference_operations?: Record<string, string[]>
  sort: number
  entries?: Record<string, ResourceEntry>
  operations?: Record<string, ResourceOperation>
}
export interface ResourceFeature {
  permission_resource?: string
  entry_keys?: string[]
  btn: string[]
  http: { method: string; path: string }[]
  grpc: string[]
}
export interface ResourceCatalog {
  resources: Record<string, ResourceNode>
  buttons: Record<string, ResourceFeature>
}
export interface GrantableCatalog {
  super?: boolean
  catalog_admin_scopes?: string[]
  bindings: ActionResourceBinding[]
}
export interface PermissionCatalog {
  defined_actions?: { id: number; word: string }[]
  scopes: string[]
  enabled_scopes?: string[]
  operations: string[]
  resource_catalog: ResourceCatalog
  grantable?: GrantableCatalog
}
export interface EffectivePermissionPaths {
  scope: string
  btn: string[]
  http: { method: string; path: string }[]
  grpc: string[]
}
export const getPermissionCatalog = (
  fields = 'scopes,enabled_scopes,operations,resource_catalog,defined_actions,grantable'
) =>
  authRequestClient.get<PermissionCatalog>('/action/catalog', {
    params: { f: fields }
  })
/** Query scope selects the inspection target; X-Auth-Scope authorizes the request. */
export const getEffectivePermissionPaths = (scope: string) =>
  authRequestClient.get<EffectivePermissionPaths>('/action/effective', {
    params: { scope, f: 'btn,http,grpc' }
  })
