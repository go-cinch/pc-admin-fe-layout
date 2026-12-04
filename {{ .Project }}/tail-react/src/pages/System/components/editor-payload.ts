import { sameAdminValue } from "../../../utils/admin/model.ts";
import type { FieldConfig } from "../resourceConfig";

function fieldValue(field: FieldConfig, value: unknown) {
  if (typeof value !== "string") return value;
  if (field.type === "json") return JSON.parse(value);
  return field.type === "password" ? value : value.trim();
}

/** Comparing parsed values preserves omitted fields in a sparse management update. */
export function changedEditorFields(
  fields: FieldConfig[],
  draft: Record<string, unknown>,
  initial: Record<string, unknown>,
  editing: boolean,
) {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const value = fieldValue(field, draft[field.key]);
    if (editing && field.key === "password") continue;
    if (editing && sameAdminValue(value, fieldValue(field, initial[field.key])))
      continue;
    payload[field.key] =
      editing && field.key === "role_id" && !value ? 0 : value;
  }
  return payload;
}
