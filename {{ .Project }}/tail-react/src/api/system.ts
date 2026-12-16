import { apiRequest, jsonRequest } from "./client";
import { userPasswordCredential } from "./auth";
import { refreshCatalogMessages } from "@/i18n/catalog";
import { notifyRequestFailure } from "@/utils/admin/request-error";
import i18n from "@/i18n";

export type ResourceKind =
  "user" | "role" | "user-group" | "action" | "dictionary" | "whitelist";

export interface PageResult<T = SystemRecord> {
  items: T[];
  p: number;
  s: number;
  t: number;
}

export interface ActionUI {
  menu_key: string;
  parent_menu_key?: string;
  menu_path: string;
  page_entry: boolean;
  button_keys?: string[];
}
export interface ActionResourceBinding {
  resource_key: string;
  operation: string;
  feature_keys?: null | string[];
}
export interface ActionConfig {
  permission_scope?: '*';
  bindings?: ActionResourceBinding[];
  resource_keys?: string[];
  feature_keys?: string[];
  builtin?: 'default';
  ui?: ActionUI[];
  endpoints?: { protocol: 'grpc' | 'http'; method: string; path: string }[];
}

export interface ActionRecord {
  names?: Record<string, string>;
  scope?: string;
  config?: ActionConfig;
  code: string;
  created_at: number;
  group: string;
  id: number;
  name: string;
  updated_at: number;
  word: string;
  manageable?: boolean;
}

export interface RoleRecord {
  id: number;
  name: string;
  word: string;
  action_codes: string[];
  actions: ActionRecord[];
  action_summaries?: Pick<ActionRecord, "code" | "name" | "group">[];
  created_at: number;
  updated_at: number;
  manageable?: boolean;
}

export interface UserRecord {
  id: number;
  username: string;
  code: string;
  status: 0 | 1 | 2;
  role_id?: number;
  role?: RoleRecord;
  action_codes: string[];
  actions: ActionRecord[];
  metadata: Record<string, unknown>;
  login_count: number;
  wrong: number;
  last_logged_in_at?: number;
  created_at: number;
  updated_at: number;
  manageable?: boolean;
}

export interface UserGroupRecord {
  id: number;
  name: string;
  word: string;
  action_codes: string[];
  actions: ActionRecord[];
  action_summaries?: Pick<ActionRecord, "code" | "name" | "group">[];
  users: { id: number; username: string; code: string }[];
  created_at: number;
  updated_at: number;
  manageable?: boolean;
}

export interface DictionaryRecord {
  id: number;
  key: string;
  name: string;
  revision?: number;
  revisions?: Record<string, number>;
  value: unknown;
  description: string;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface WhitelistRecord {
  id: number;
  category: 0 | 1;
  resource: string;
  created_at: number;
  updated_at: number;
}

export type SystemRecord =
  | ActionRecord
  | DictionaryRecord
  | RoleRecord
  | UserGroupRecord
  | UserRecord
  | WhitelistRecord;

export type Payload = Record<string, unknown>;

function queryString(params: Record<string, unknown>) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (
      value === undefined ||
      (value === "" && !key.endsWith("_exact")) ||
      value === null
    )
      return;
    query.set(key, Array.isArray(value) ? value.join(",") : String(value));
  });
  return query.toString();
}

const USER_GROUP_FIELDS =
  "id,created_at,updated_at,name,word,action_codes,actions,member_count,member_preview,manageable";

export function listRecords<T extends SystemRecord = SystemRecord>(
  resource: ResourceKind,
  params: Record<string, unknown> = {},
) {
  return apiRequest<PageResult<T>>(
    `/${resource}?${queryString(resource === "user-group" ? { f: USER_GROUP_FIELDS, ...params } : params)}`,
  );
}

function hasLocalizedNames({ names }: Payload) {
  return typeof names === "object" && names !== null && Object.keys(names).length > 0;
}

export function sanitizeActionConfig(config?: ActionConfig): ActionConfig | undefined {
  if (!config) return config;
  const { endpoints: _endpoints, ui: _ui, ...rest } = config;
  return rest;
}

export function sanitizeActionPayload(payload: Payload): Payload {
  if (!payload.config || typeof payload.config !== "object") return payload;
  return {
    ...payload,
    config: sanitizeActionConfig(payload.config as ActionConfig),
  };
}

export async function createRecord(resource: ResourceKind, payload: Payload) {
  const sanitized = resource === "action" ? sanitizeActionPayload(payload) : payload;
  const {password, ...fields} = sanitized;
  const prepareBody = resource==="user" && typeof password==="string"
    ? async () => ({...fields,...await userPasswordCredential(password)}) : undefined;
  const record = await jsonRequest<SystemRecord>(
    `/${resource}${resource === "user-group" ? `?f=${USER_GROUP_FIELDS}` : ""}`,
    "POST", prepareBody ? undefined : sanitized,
    {headers:{"x-idempotent":crypto.randomUUID()},prepareBody},
  );
  if (resource === "action" && hasLocalizedNames(sanitized))
    await refreshCatalogMessages().catch(() => {});
  return record;
}

export async function updateRecord(
  resource: ResourceKind,
  id: number,
  payload: Payload,
) {
  let body = resource === "action" ? sanitizeActionPayload(payload) : payload;
  if (resource === "user") {
    const { password, ...fields } = body;
    body = fields;
    if (typeof password === "string" && password) {
      body = { ...fields, ...(await userPasswordCredential(password)) };
    }
  }
  const record = await jsonRequest<SystemRecord>(
    `/${resource}/${id}${resource === "user-group" ? `?f=${USER_GROUP_FIELDS}` : ""}`,
    "PATCH",
    body,
  );
  if (resource === "action" && (payload.names !== undefined || payload.word !== undefined))
    await refreshCatalogMessages().catch(() => {});
  return record;
}

export function deleteRecords(resource: ResourceKind, ids: number[]) {
  return apiRequest<void>(`/${resource}/${ids.join(",")}`, {
    method: "DELETE",
  });
}

export interface ResourceEntry {
  path: string;
  parent_menu_key?: string;
}
export interface ResourceOperation {
  entry_keys: string[];
  button_keys: string[];
}
export interface ResourceChildOrder {
  kind: 'node' | 'reference';
  key: string;
}
export interface ResourceNode {
  permission_group?: string;
  permission_scope?: '*';
  frontend_visible?: boolean;
  child_order?: ResourceChildOrder[];
  kind: 'directory' | 'resource';
  parent?: string;
  references?: string[];
  reference_operations?: Record<string, string[]>;
  sort: number;
  entries?: Record<string, ResourceEntry>;
  operations?: Record<string, ResourceOperation>;
}
export interface ResourceFeature {
  permission_resource?: string;
  entry_keys?: string[];
  btn: string[];
  http: { method: string; path: string }[];
  grpc: string[];
}
export interface ResourceCatalog {
  resources: Record<string, ResourceNode>;
  buttons: Record<string, ResourceFeature>;
}
export interface GrantableCatalog {
  super?: boolean;
  catalog_admin_scopes?: string[];
  bindings: ActionResourceBinding[];
}
export interface PermissionCatalog {
  defined_actions?: { id: number; word: string }[];
  scopes: string[];
  enabled_scopes?: string[];
  operations: string[];
  resource_catalog: ResourceCatalog;
  grantable?: GrantableCatalog;
}
export interface EffectivePermissionPaths {
  scope: string;
  btn: string[];
  http: { method: string; path: string }[];
  grpc: string[];
}

export interface MetadataScope {
  key: string;
  enabled: boolean;
}
export interface MetadataRevisions {
  core: number;
  scopes: Record<string, number>;
  locales: Record<string, number>;
}
export interface MetadataDocument {
  schema_version: number;
  default_locale: string;
  scopes: MetadataScope[];
  operations: string[];
  group_order?: string[];
  group_defaults?: Record<string, boolean>;
  resource_catalog: ResourceCatalog;
  locales: { enabled: boolean; name: string; tag: string }[];
  messages: Record<string, Record<string, unknown>>;
  metadata?: Record<string, unknown>;
}
export interface MetadataScopeAccess {
  all: boolean;
  scopes: string[];
}
export interface MetadataRecord {
  revisions: MetadataRevisions;
  updated_at: number;
  value: MetadataDocument;
  scope_access?: MetadataScopeAccess;
}
export interface ResourceCatalogPatch {
  resources?: Record<string, null | ResourceNode>;
  buttons?: Record<string, null | ResourceFeature>;
}
export interface PublishMetadataPayload {
  expected_revisions?: MetadataRevisions;
  default_locale?: string;
  scopes?: MetadataScope[];
  group_order?: string[];
  group_defaults_patch?: Record<string, boolean | null>;
  resource_catalog_patch?: ResourceCatalogPatch;
  locales?: { enabled: boolean; name: string; tag: string }[];
  messages_patch?: Record<string, unknown>;
  metadata_patch?: Record<string, unknown>;
  group_renames?: Record<string, string>;
  resource_renames?: Record<string, string>;
  feature_renames?: Record<string, string>;
}

export const getSystemMetadata = () => apiRequest<MetadataRecord>('/metadata');

export async function publishSystemMetadata(payload: PublishMetadataPayload) {
  const result = await jsonRequest<MetadataRecord>('/metadata', 'PATCH', payload);
  await refreshCatalogMessages().catch(() => {
    notifyRequestFailure(String(i18n.t('developer.translationRefreshFailed')));
  });
  return result;
}

export const getPermissionCatalog = (
  fields = 'scopes,enabled_scopes,operations,resource_catalog,defined_actions,grantable',
) => apiRequest<PermissionCatalog>(`/action/catalog?f=${fields}`);
export const getEffectivePermissionPaths = (scope: string) => apiRequest<EffectivePermissionPaths>(`/action/effective?scope=${encodeURIComponent(scope)}&f=btn,http,grpc`);
export const systemDetailFields: Record<string, string> = {
 action: 'id,created_at,updated_at,code,name,names,group,word,scope,config,manageable',
 role: 'id,created_at,updated_at,name,word,action_codes,actions,manageable',
 user: 'id,created_at,updated_at,username,code,role_id,role_summary,last_logged_in_at,login_count,status,metadata,wrong,action_codes,actions,permission_sources,manageable',
 'user-group': USER_GROUP_FIELDS,
};

export interface UserPermissionSource {
  kind: 'direct' | 'group' | 'role';
  id: number;
  name: string;
  action_codes: string[];
  actions: Pick<ActionRecord, 'code' | 'word' | 'config'>[];
}
