<script setup lang="ts">
import type { MetadataScope, MetadataScopeAccess } from '#/api/system';

import { computed, ref } from 'vue';

import { IconifyIcon } from '@vben/icons';

import { Button, FormItem, Input, Switch } from 'ant-design-vue';

import { $t } from '#/locales';

import { useCatalogEditor } from './catalog-editor-context';
import { enabledScopes, setText, text } from './catalog-model';

const props = defineProps<{
  disabled: boolean;
  scopeAccess?: MetadataScopeAccess;
}>();
const { ui, catalog } = useCatalogEditor();
const t = (key: string) => $t(`developer.${key}`);
const error = ref('');
const normalizeScopeIdentifier = (value: string) =>
  value.toLowerCase().replaceAll(/[^a-z]/g, '');
const activeScopeCount = computed(() => enabledScopes(catalog.value).length);
const canAddScope = computed(
  () => !props.scopeAccess || props.scopeAccess.all,
);
function canManageScope(key: string) {
  if (!props.scopeAccess || props.scopeAccess.all) return true;
  return props.scopeAccess.scopes.includes(key);
}
function canMoveScope(index: number, delta: number) {
  const target = index + delta;
  const current = catalog.value.scopes[index];
  const neighbor = catalog.value.scopes[target];
  if (!current || !neighbor) return false;
  return canManageScope(current.key) && canManageScope(neighbor.key);
}

function isLastEnabledScope(scope: MetadataScope) {
  return scope.enabled && activeScopeCount.value <= 1;
}
function toggleScope(scope: MetadataScope, enabled: boolean) {
  if (props.disabled || !canManageScope(scope.key)) return;
  if (!enabled && isLastEnabledScope(scope)) {
    error.value = 'atLeastOneEnabledScope';
    return;
  }
  scope.enabled = enabled;
  error.value = '';
}

function updateNewScope(event: Event) {
  const input = event.target as HTMLInputElement;
  const value = input.value;
  const cursor = input.selectionStart;
  const normalized = normalizeScopeIdentifier(value);
  ui.value.newScope = normalized;
  if (value !== normalized) {
    input.value = normalized;
    if (cursor !== null) {
      const position = normalizeScopeIdentifier(value.slice(0, cursor)).length;
      input.setSelectionRange(position, position);
    }
  }
  error.value = '';
}

function addScope() {
  if (props.disabled || !canAddScope.value) return;
  ui.value.newScope = normalizeScopeIdentifier(ui.value.newScope);
  if (!/^[a-z]+$/.test(ui.value.newScope)) {
    error.value = 'scopeIdentifierInvalid';
    return;
  }
  if (catalog.value.scopes.some((item) => item.key === ui.value.newScope)) {
    error.value = 'duplicate';
    return;
  }
  catalog.value.scopes.push({ key: ui.value.newScope, enabled: true });
  ui.value.newScope = '';
  error.value = '';
}
function removeScope(scope: MetadataScope) {
  if (props.disabled || !canManageScope(scope.key)) return;
  if (isLastEnabledScope(scope)) {
    error.value = 'atLeastOneEnabledScope';
    return;
  }
  if (
    Object.keys(catalog.value.resource_catalog.resources).some((key) =>
      key.startsWith(`${scope.key}:`),
    )
  ) {
    error.value = 'scopeInUse';
    return;
  }
  const index = catalog.value.scopes.findIndex(
    (item) => item.key === scope.key,
  );
  if (index !== -1) catalog.value.scopes.splice(index, 1);
  error.value = '';
}
function move(index: number, delta: number) {
  if (props.disabled || !canMoveScope(index, delta)) return;
  const target = index + delta;
  const items = catalog.value.scopes;
  const first = items[index];
  const second = items[target];
  if (first !== undefined && second !== undefined) {
    items[target] = first;
    items[index] = second;
  }
}
</script>
<template>
  <section class="catalog-card catalog-scopes" :aria-label="t('scopes')">
    <header class="catalog-section-heading">
      <h2>{{ t('scopes') }}</h2>
      <p>{{ t('scopesHint') }}</p>
    </header>
    <div class="catalog-table-wrap">
      <table class="catalog-table catalog-scope-table">
        <thead>
          <tr>
            <th>{{ t('identifier') }}</th>
            <th>{{ t('zh') }}</th>
            <th>English</th>
            <th>{{ t('status') }}</th>
            <th>{{ t('actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(scope, i) in catalog.scopes" :key="scope.key">
            <td>
              <code class="catalog-scope-code">{{ scope.key }}</code>
            </td>
            <td>
              <Input
                :value="text(catalog, 'zh-CN', 'scopes', scope.key)"
                :disabled="disabled"
                :aria-label="`${scope.key} zh-CN`"
                @update:value="
                  (value) =>
                    setText(catalog, 'zh-CN', 'scopes', scope.key, value)
                "
              />
            </td>
            <td>
              <Input
                :value="text(catalog, 'en-US', 'scopes', scope.key)"
                :disabled="disabled"
                :aria-label="`${scope.key} en-US`"
                @update:value="
                  (value) =>
                    setText(catalog, 'en-US', 'scopes', scope.key, value)
                "
              />
            </td>
            <td>
              <Switch
                :checked="scope.enabled"
                :disabled="
                  disabled ||
                  !canManageScope(scope.key) ||
                  isLastEnabledScope(scope)
                "
                :title="
                  !canManageScope(scope.key)
                    ? t('scopeAdminRequired')
                    : isLastEnabledScope(scope)
                      ? t('atLeastOneEnabledScope')
                      : undefined
                "
                :aria-label="`${t('enable')} ${scope.key}`"
                :data-testid="`scope-enabled-${scope.key}`"
                @change="(checked) => toggleScope(scope, Boolean(checked))"
              />
            </td>
            <td>
              <div class="catalog-scope-actions">
                <Button
                  :disabled="disabled || i === 0 || !canMoveScope(i, -1)"
                  :aria-label="`${t('up')} ${scope.key}`"
                  :title="
                    !canMoveScope(i, -1) && i > 0
                      ? t('scopeAdminRequired')
                      : t('up')
                  "
                  @click="move(i, -1)"
                >
                  <template #icon>
                    <IconifyIcon icon="lucide:arrow-up" />
                  </template>
                </Button>
                <Button
                  :disabled="
                    disabled ||
                    i === catalog.scopes.length - 1 ||
                    !canMoveScope(i, 1)
                  "
                  :aria-label="`${t('down')} ${scope.key}`"
                  :title="
                    !canMoveScope(i, 1) && i < catalog.scopes.length - 1
                      ? t('scopeAdminRequired')
                      : t('down')
                  "
                  @click="move(i, 1)"
                >
                  <template #icon>
                    <IconifyIcon icon="lucide:arrow-down" />
                  </template>
                </Button>
                <Button
                  type="text"
                  danger
                  :disabled="
                    disabled ||
                    !canManageScope(scope.key) ||
                    isLastEnabledScope(scope)
                  "
                  :title="
                    !canManageScope(scope.key)
                      ? t('scopeAdminRequired')
                      : undefined
                  "
                  @click="removeScope(scope)"
                >
                  {{ t('remove') }}
                </Button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <FormItem
      class="catalog-add-scope"
      :validate-status="error ? 'error' : undefined"
      :help="error ? t(error) : t('scopeIdentifierHint')"
    >
      <div class="catalog-actions">
        <Input
          :value="ui.newScope"
          :disabled="disabled || !canAddScope"
          :title="!canAddScope ? t('addScopeAdminRequired') : undefined"
          :aria-label="t('newScope')"
          :placeholder="t('newScope')"
          autocapitalize="none"
          :spellcheck="false"
          @input="updateNewScope"
          @press-enter="addScope"
        />
        <Button
          :disabled="disabled || !canAddScope"
          :title="!canAddScope ? t('addScopeAdminRequired') : undefined"
          @click="addScope"
        >
          <template #icon><IconifyIcon icon="lucide:plus" /></template>
          {{ t('add') }}
        </Button>
      </div>
    </FormItem>
  </section>
</template>
