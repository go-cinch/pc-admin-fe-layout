import { request } from '@/features/auth/api';
import type { ActionConfig, ActionPayload, ActionRecord, PermissionCatalog } from './types';

export const getPermissionCatalog = (
  fields = 'scopes,enabled_scopes,operations,resource_catalog,defined_actions,grantable'
) => request<PermissionCatalog>(`/action/catalog?f=${fields}`);

export function sanitizeActionConfig(config: ActionConfig | undefined): ActionConfig | undefined {
  if (!config) return undefined;
  const { ui: _ui, endpoints: _endpoints, ...rest } = config;
  return rest;
}

export function sanitizeActionPayload<T extends Record<string, unknown>>(payload: T): T {
  const { button: _button, menu: _menu, resource: _resource, name: _name, ...rest } = payload;
  const result = rest as Record<string, unknown>;
  if (result.config && typeof result.config === 'object' && !Array.isArray(result.config)) {
    result.config = sanitizeActionConfig(result.config as ActionConfig);
  }
  return result as T;
}

export function sanitizeActionSubmitPayload(payload: ActionPayload): ActionPayload {
  return sanitizeActionPayload(payload as Record<string, unknown>) as ActionPayload;
}

export async function hydrateActions(codes: string[]) {
  const actions = new Map<string, ActionRecord>();
  for (let start = 0; start < codes.length; start += 100) {
    const code = `${codes.slice(start, start + 100).join(',')},`;
    for (let p = 1; ; p++) {
      const result = await request<{ items: ActionRecord[]; t: number; s: number; p: number }>(
        `/action?${new URLSearchParams({ code, f: 'id,code,word,config', p: String(p), s: '100' })}`
      );
      result.items.forEach((action) => actions.set(action.code, action));
      if (result.p * result.s >= result.t) break;
    }
  }
  return actions;
}
