export type Value = string | number | boolean | string[];
export type Settings = Record<string, Record<string, Value>>;
export type Edits = Record<string, { at: number; value: Value }>;
export const client = 'shadcn_pc';

export function overlay(base: Settings, patch: Settings): Settings {
  const result = { ...base };
  for (const [group, fields] of Object.entries(patch))
    result[group] = { ...base[group], ...fields };
  return result;
}

export function freshEdits(edits: Edits, now: number) {
  const patch: Settings = {};
  for (const [key, entry] of Object.entries(edits)) {
    const [group, field] = key.split('.');
    if (
      !group ||
      !field ||
      !entry ||
      !Number.isFinite(entry.at) ||
      now < entry.at ||
      now - entry.at > 86_400_000
    )
      continue;
    (patch[group] ??= {})[field] = entry.value;
  }
  return patch;
}

export function footerLink(value: string): string | undefined {
  if (!value.trim() || value.includes('\\') || [...value].some((char) => char < ' ')) return;

  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return value;
  } catch {
    /* Invalid inputs have no navigation target. */
  }
}
