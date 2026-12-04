import type { ResourceKind } from "@/api/system";

export type FieldType =
  | "text"
  | "password"
  | "textarea"
  | "json"
  | "boolean"
  | "category"
  | "role-select"
  | "action-select"
  | "action-group"
  | "user-select";

export interface FieldConfig {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  defaultValue?: unknown;
}

export interface ColumnConfig {
  key: string;
  label: string;
  kind?:
    | "date"
    | "status"
    | "role"
    | "tags"
    | "users"
    | "json"
    | "boolean"
    | "category"
    | "rules";
}

export interface FilterConfig {
  key: string;
  label: string;
  type?: "text" | "tags" | "status" | "boolean" | "category";
  splitLines?: boolean;
}

export interface ResourceConfig {
  resource: ResourceKind;
  permission: string;
  title: string;
  entity: string;
  fields: FieldConfig[];
  columns: ColumnConfig[];
  filters: FilterConfig[];
}

export const resourceConfigs: Record<ResourceKind, ResourceConfig> = {
  action: {
    resource: "action",
    permission: "system.action",
    title: "system.actionTitle",
    entity: "systemEntities.action",
    fields: [
      {
        key: "group",
        label: "fields.group",
        type: "action-group",
        required: true,
      },
      { key: "word", label: "fields.word", type: "text", required: true },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "name", label: "fields.name" },
      { key: "group", label: "fields.group" },
      { key: "word", label: "fields.word" },
      { key: "code", label: "fields.code" },
      { key: "resource", label: "catalogUI.operation", kind: "rules" },
      { key: "menu", label: "permission-display.relatedMenus", kind: "rules" },
      { key: "button", label: "catalogUI.features", kind: "rules" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
    ],
    filters: [
      { key: "name", label: "fields.name" },
      { key: "group", label: "fields.group", type: "tags" },
      { key: "word", label: "fields.word", type: "tags" },
      { key: "code", label: "fields.code", type: "tags" },
      { key: "resource", label: "fields.resource", type: "tags", splitLines: true },
      { key: "menu", label: "fields.menuPaths", type: "tags", splitLines: true },
      { key: "button", label: "fields.buttonPermission", type: "tags", splitLines: true },
    ],
  },
  role: {
    resource: "role",
    permission: "system.role",
    title: "system.roleTitle",
    entity: "systemEntities.role",
    fields: [
      { key: "name", label: "fields.name", type: "text", required: true },
      { key: "word", label: "fields.word", type: "text", required: true },
      {
        key: "action_codes",
        label: "fields.permissions",
        type: "action-select",
      },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "name", label: "fields.name" },
      { key: "word", label: "fields.word" },
      { key: "action_codes", label: "fields.permissions", kind: "tags" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
    ],
    filters: [
      { key: "name", label: "fields.name" },
      { key: "word", label: "fields.word", type: "tags" },
      { key: "action_code", label: "fields.actionCode", type: "tags" },
    ],
  },
  user: {
    resource: "user",
    permission: "system.user",
    title: "system.userTitle",
    entity: "systemEntities.user",
    fields: [
      {
        key: "username",
        label: "fields.username",
        type: "text",
        required: true,
      },
      { key: "password", label: "fields.password", type: "password" },
      { key: "role_id", label: "fields.role", type: "role-select" },
      {
        key: "action_codes",
        label: "fields.permissions",
        type: "action-select",
      },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "username", label: "fields.username" },
      { key: "code", label: "fields.userCode" },
      { key: "role", label: "fields.role", kind: "role" },
      { key: "status", label: "fields.status", kind: "status" },
      { key: "login_count", label: "fields.loginCount" },
      { key: "last_logged_in_at", label: "fields.lastLogin", kind: "date" },
      { key: "action_codes", label: "fields.permissions", kind: "tags" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
      { key: "metadata", label: "fields.metadata", kind: "json" },
    ],
    filters: [
      { key: "username", label: "fields.username" },
      { key: "code", label: "fields.userCode", type: "tags" },
      { key: "status", label: "fields.status", type: "status" },
    ],
  },
  "user-group": {
    resource: "user-group",
    permission: "system.user.group",
    title: "system.userGroupTitle",
    entity: "systemEntities.userGroup",
    fields: [
      { key: "name", label: "fields.name", type: "text", required: true },
      { key: "word", label: "fields.word", type: "text", required: true },
      { key: "user_ids", label: "fields.members", type: "user-select" },
      {
        key: "action_codes",
        label: "fields.permissions",
        type: "action-select",
      },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "name", label: "fields.name" },
      { key: "word", label: "fields.word" },
      { key: "users", label: "fields.members", kind: "users" },
      { key: "action_codes", label: "fields.permissions", kind: "tags" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
    ],
    filters: [
      { key: "name", label: "fields.name" },
      { key: "word", label: "fields.word", type: "tags" },
      { key: "action_code", label: "fields.actionCode", type: "tags" },
    ],
  },
  dictionary: {
    resource: "dictionary",
    permission: "system.dictionary",
    title: "system.dictionaryTitle",
    entity: "systemEntities.dictionary",
    fields: [
      {
        key: "key",
        label: "fields.dictionaryKey",
        type: "text",
        required: true,
      },
      { key: "name", label: "fields.name", type: "text", required: true },
      {
        key: "value",
        label: "fields.dictionaryValue",
        type: "json",
        required: true,
        defaultValue: "[]",
      },
      { key: "description", label: "fields.description", type: "textarea" },
      {
        key: "enabled",
        label: "fields.enabled",
        type: "boolean",
        defaultValue: true,
      },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "key", label: "fields.dictionaryKey" },
      { key: "name", label: "fields.name" },
      { key: "value", label: "fields.dictionaryValue", kind: "json" },
      { key: "description", label: "fields.description" },
      { key: "enabled", label: "fields.enabled", kind: "boolean" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
    ],
    filters: [
      { key: "key", label: "fields.dictionaryKey" },
      { key: "name", label: "fields.name" },
      { key: "enabled", label: "fields.enabled", type: "boolean" },
    ],
  },
  whitelist: {
    resource: "whitelist",
    permission: "system.whitelist",
    title: "system.whitelistTitle",
    entity: "systemEntities.whitelist",
    fields: [
      {
        key: "category",
        label: "fields.category",
        type: "category",
        required: true,
        defaultValue: 0,
      },
      {
        key: "resource",
        label: "fields.resourceRules",
        type: "textarea",
        required: true,
      },
    ],
    columns: [
      { key: "id", label: "fields.id" },
      { key: "category", label: "fields.category", kind: "category" },
      { key: "resource", label: "fields.resourceRules", kind: "rules" },
      { key: "created_at", label: "fields.createdAt", kind: "date" },
      { key: "updated_at", label: "fields.updatedAt", kind: "date" },
    ],
    filters: [
      { key: "category", label: "fields.category", type: "category" },
      { key: "resource", label: "fields.resource" },
    ],
  },
};
