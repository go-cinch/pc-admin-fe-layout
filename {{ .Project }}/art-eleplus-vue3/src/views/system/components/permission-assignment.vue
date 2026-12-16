<script setup lang="ts">
  import type { ActionResourceBinding, PermissionCatalog } from '@/api/permission-catalog'
  import type { AssignmentAction } from './permission-selection'

  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { Alert, Button, Form, FormItemRest, Spin } from '@/components/catalog/element-adapter'
  import { getPermissionCatalog, listActions } from '@/api/permission-catalog'
  import { $t } from '@/locales'

  import PermissionResourceEditor from './permission-resource-editor.vue'
  import { filterGrantablePermissionCatalog } from './grantable-catalog'
  import { actionSelection, normalizeSelection, selectionFingerprint } from './permission-selection'
  import { actionResourceBindings, resolveResourceBindings } from './resource-catalog'

  defineOptions({ inheritAttrs: false })
  const props = withDefaults(
    defineProps<{
      value?: string[]
      bindings?: ActionResourceBinding[]
      disabled?: boolean
    }>(),
    { value: () => [], bindings: undefined, disabled: false }
  )
  const emit = defineEmits<{
    'update:bindings': [ActionResourceBinding[] | undefined]
    validity: [string]
  }>()
  const formItem = Form.useInjectFormItemContext()
  const rawCatalog = ref<PermissionCatalog>()
  const catalog = ref<PermissionCatalog>()
  const loading = ref(false)
  const failed = ref(false)
  const forbidden = ref(false)
  const missingCodes = ref<string[]>([])
  const scope = ref('admin')
  const selection = ref<ActionResourceBinding[]>([])
  let original = ''
  let generation = 0
  const scopeConfig = computed(() => {
    const bindings = selection.value.filter((binding) =>
      binding.resource_key.startsWith(`${scope.value}:`)
    )
    return catalog.value
      ? resolveResourceBindings(catalog.value.resource_catalog, scope.value, bindings)
      : { bindings, ui: [], endpoints: [] }
  })
  const problem = computed(() =>
    loading.value
      ? 'action-editor.catalogLoading'
      : failed.value
        ? 'permission-assignment.resourceLoadError'
        : ''
  )
  watch(problem, (value: any) => emit('validity', value), { immediate: true })

  async function load() {
    const request = ++generation
    loading.value = true
    failed.value = false
    forbidden.value = false
    try {
      const document = await getPermissionCatalog(
        'scopes,enabled_scopes,operations,resource_catalog,grantable'
      )
      const codes = [...new Set(props.value)]
      const actions = new Map<string, AssignmentAction>()
      // Hydrate the actual definitions in batches; role/user associations omit config.
      for (let offset = 0; offset < codes.length; offset += 100) {
        const chunk = codes.slice(offset, offset + 100)
        let page = 1
        while (true) {
          const response = await listActions({
            code: `${chunk.join(',')},`,
            f: 'id,code,word,config',
            p: page,
            s: 100
          })
          if (request !== generation) return
          response.items.forEach((action) => actions.set(action.code, action))
          if (response.p * response.s >= response.t) break
          page++
        }
      }
      if (request !== generation) return
      // Missing rows after a successful, complete query are revoked definitions,
      // not a catalog/network failure. Never recreate them from a stale cache.
      const missing = codes.filter((code) => !actions.has(code))
      const initial = normalizeSelection(
        document.resource_catalog,
        codes
          .filter((code) => actions.has(code))
          .flatMap((code) => actionSelection(document.resource_catalog, actions.get(code)!))
      )
      const nextSelection = props.bindings
        ? normalizeSelection(document.resource_catalog, props.bindings)
        : initial
      const filtered = filterGrantablePermissionCatalog(document, {
        mode: 'assignment',
        keepBindings: nextSelection
      })
      rawCatalog.value = document
      catalog.value = filtered
      original = selectionFingerprint(initial)
      selection.value = nextSelection
      missingCodes.value = missing
      // Existing orphan references are removed only when the user saves the form.
      if (missing.length) emit('update:bindings', selection.value)
      const availableScopes = filtered.enabled_scopes?.length
        ? filtered.enabled_scopes
        : filtered.scopes
      const initialScope = selection.value
        .map((binding) => binding.resource_key.split(':')[0] ?? '')
        .find((candidate) => availableScopes.includes(candidate))
      scope.value = initialScope ?? availableScopes[0] ?? 'admin'
    } catch (cause: any) {
      if (request !== generation) return
      catalog.value = undefined
      if (cause.response?.status === 403) {
        forbidden.value = true
        if (props.bindings !== undefined) emit('update:bindings', undefined)
      } else failed.value = true
    } finally {
      if (request === generation) loading.value = false
    }
  }
  function update(config: Parameters<typeof actionResourceBindings>[0]) {
    if (props.disabled || loading.value || failed.value || forbidden.value || !catalog.value) return
    const normalizeBase = rawCatalog.value?.resource_catalog ?? catalog.value.resource_catalog
    selection.value = normalizeSelection(normalizeBase, [
      ...selection.value.filter((binding) => !binding.resource_key.startsWith(`${scope.value}:`)),
      ...actionResourceBindings(config)
    ])
    emit(
      'update:bindings',
      !missingCodes.value.length && selectionFingerprint(selection.value) === original
        ? undefined
        : selection.value
    )
    formItem.onFieldChange()
  }
  watch(() => props.value.join(','), load, { immediate: true })
  onBeforeUnmount(() => {
    ++generation
  })
</script>

<template>
  <FormItemRest>
    <div v-bind="$attrs" class="permission-assignment" data-testid="association-action">
      <ElAlert
        v-if="forbidden"
        :title="$t('permission-assignment.catalogForbidden')"
        type="info"
        :closable="false"
      />
      <Alert
        v-else-if="failed"
        class="mb-4"
        type="error"
        show-icon
        :message="$t('permission-assignment.resourceLoadError')"
        ><template #action
          ><Button size="small" @click="load">{{ $t('system-cards.retry') }}</Button></template
        ></Alert
      >
      <Alert
        v-if="!failed && !loading && missingCodes.length"
        class="mb-4"
        type="info"
        show-icon
        :message="$t('permission-assignment.deletedActions', { count: missingCodes.length })"
      />
      <Spin v-if="!forbidden" :spinning="loading" :tip="$t('action-editor.catalogLoading')">
        <PermissionResourceEditor
          v-if="catalog"
          :catalog="catalog"
          :scope="scope"
          :config="scopeConfig"
          :disabled="disabled || loading || failed"
          assignment
          @update:scope="scope = $event"
          @update:config="update"
        />
        <div v-else class="permission-loading" :aria-busy="loading"></div>
      </Spin>
    </div>
  </FormItemRest>
</template>

<style scoped>
  .permission-assignment {
    width: 100%;
    min-width: 0;
  }
  .permission-loading {
    min-height: 300px;
  }
</style>
