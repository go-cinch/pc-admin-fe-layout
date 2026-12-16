import type { Catalog } from './catalog-model';
import type {
  MetadataRevisions,
  PublishMetadataPayload,
  ResourceCatalogPatch
} from '../permissions/types';

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function buildObjectMergePatch(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(before)) {
    if (!Object.hasOwn(after, key)) patch[key] = null;
  }
  for (const [key, nextValue] of Object.entries(after)) {
    if (!Object.hasOwn(before, key)) {
      patch[key] = clone(nextValue);
      continue;
    }
    const prevValue = before[key];
    if (equal(prevValue, nextValue)) continue;
    if (isObject(prevValue) && isObject(nextValue)) {
      const child = buildObjectMergePatch(prevValue, nextValue);
      if (Object.keys(child).length > 0) patch[key] = child;
      continue;
    }
    patch[key] = clone(nextValue);
  }
  return patch;
}

export interface BuildMetadataPatchOptions {
  expected_revision?: number;
  expected_revisions?: MetadataRevisions;
  group_renames?: Record<string, string>;
  resource_renames?: Record<string, string>;
  feature_renames?: Record<string, string>;
}

export function buildMetadataPatch(
  base: Catalog,
  next: Catalog,
  options: BuildMetadataPatchOptions = {}
): PublishMetadataPayload {
  const payload: PublishMetadataPayload = {};
  if (options.expected_revision !== undefined)
    payload.expected_revision = options.expected_revision;
  if (options.expected_revisions !== undefined)
    payload.expected_revisions = clone(options.expected_revisions);

  if (next.default_locale !== base.default_locale) payload.default_locale = next.default_locale;

  if (!equal(base.scopes, next.scopes)) payload.scopes = clone(next.scopes);

  const baseOrder = base.group_order ?? [];
  const nextOrder = next.group_order ?? [];
  if (!equal(baseOrder, nextOrder)) payload.group_order = clone(nextOrder);

  const baseDefaults = base.group_defaults ?? {};
  const nextDefaults = next.group_defaults ?? {};
  const groupDefaultsPatch: Record<string, boolean | null> = {};
  for (const key of new Set([...Object.keys(baseDefaults), ...Object.keys(nextDefaults)])) {
    const beforeFlag = baseDefaults[key] === true;
    const afterFlag = nextDefaults[key] === true;
    if (beforeFlag === afterFlag) continue;
    groupDefaultsPatch[key] = afterFlag ? true : null;
  }
  if (Object.keys(groupDefaultsPatch).length > 0)
    payload.group_defaults_patch = groupDefaultsPatch;

  const resourcePatch: NonNullable<ResourceCatalogPatch['resources']> = {};
  const baseResources = base.resource_catalog.resources;
  const nextResources = next.resource_catalog.resources;
  for (const key of Object.keys(baseResources)) {
    if (!Object.hasOwn(nextResources, key)) resourcePatch[key] = null;
  }
  for (const [key, node] of Object.entries(nextResources)) {
    if (!equal(baseResources[key], node)) resourcePatch[key] = clone(node);
  }

  const buttonPatch: NonNullable<ResourceCatalogPatch['buttons']> = {};
  const baseButtons = base.resource_catalog.buttons;
  const nextButtons = next.resource_catalog.buttons;
  for (const key of Object.keys(baseButtons)) {
    if (!Object.hasOwn(nextButtons, key)) buttonPatch[key] = null;
  }
  for (const [key, feature] of Object.entries(nextButtons)) {
    if (!equal(baseButtons[key], feature)) buttonPatch[key] = clone(feature);
  }

  if (Object.keys(resourcePatch).length > 0 || Object.keys(buttonPatch).length > 0) {
    payload.resource_catalog_patch = {};
    if (Object.keys(resourcePatch).length > 0)
      payload.resource_catalog_patch.resources = resourcePatch;
    if (Object.keys(buttonPatch).length > 0) payload.resource_catalog_patch.buttons = buttonPatch;
  }

  if (!equal(base.locales, next.locales)) payload.locales = clone(next.locales);

  const messagesPatch: Record<string, unknown> = {};
  for (const tag of Object.keys(base.messages)) {
    if (!Object.hasOwn(next.messages, tag)) messagesPatch[tag] = null;
  }
  for (const [tag, nextTree] of Object.entries(next.messages)) {
    const prevTree = base.messages[tag];
    if (!prevTree) {
      messagesPatch[tag] = clone(nextTree);
      continue;
    }
    if (!equal(prevTree, nextTree)) {
      const diff = buildObjectMergePatch(prevTree, nextTree);
      if (Object.keys(diff).length > 0) messagesPatch[tag] = diff;
    }
  }
  if (Object.keys(messagesPatch).length > 0) payload.messages_patch = messagesPatch;

  const baseMeta = base.metadata ?? {};
  const nextMeta = next.metadata ?? {};
  if (!equal(baseMeta, nextMeta)) {
    const metaPatch = buildObjectMergePatch(baseMeta, nextMeta);
    if (Object.keys(metaPatch).length > 0) payload.metadata_patch = metaPatch;
  }

  if (options.group_renames && Object.keys(options.group_renames).length > 0)
    payload.group_renames = clone(options.group_renames);
  if (options.resource_renames && Object.keys(options.resource_renames).length > 0)
    payload.resource_renames = clone(options.resource_renames);
  if (options.feature_renames && Object.keys(options.feature_renames).length > 0)
    payload.feature_renames = clone(options.feature_renames);

  return payload;
}
