<script setup lang="ts">
  import { computed, nextTick, ref, shallowReactive, watch, onBeforeUnmount } from 'vue'
  import type { ButtonInstance, InputInstance } from 'element-plus'
  import { $t } from '@/locales'
  import { usePermissions } from '@/composables/use-permissions'
  import { msgApi } from '@/api/msg'
  import { associationOptions } from '@/utils/admin/service'
  import { recordName, type AdminRecord } from '@/utils/admin/model'
  const props = withDefaults(
    defineProps<{
      resource: 'action' | 'user'
      kind?: 'recipient'
      modelValue: Array<string | number>
      seed?: AdminRecord[]
      excludeGroup?: number
    }>(),
    { seed: () => [] }
  )
  const emit = defineEmits<{ 'update:modelValue': [Array<string | number>] }>()
  const open = ref(false),
    query = ref(''),
    page = ref(1),
    rows = ref<AdminRecord[]>([]),
    total = ref(0),
    chosen = ref<Array<string | number>>([]),
    removed = ref<Array<string | number>>([]),
    loading = ref(false),
    error = ref(false),
    retry = ref(0)
  const addButton = ref<ButtonInstance>()
  const searchInput = ref<InputInstance>()
  const { hasButton, hasPage } = usePermissions()
  const canBrowse = computed(() =>
    props.kind === 'recipient'
      ? hasButton('admin:btn:system:msg:send', '/system/msg')
      : hasPage('/system/' + props.resource)
  )

  const cache = shallowReactive(new Map<string, AdminRecord>())
  watch(
    () => props.seed,
    (value) => {
      for (const record of value) cache.set(String(key(record)), record)
    },
    { immediate: true }
  )
  const entity = computed(() =>
    $t(
      `pc.system-editor.associations.${props.kind === 'recipient' ? 'recipient' : props.resource === 'action' ? 'action' : 'user'}`
    )
  )
  const searchLabel = computed(() =>
    $t(
      `pc.system-editor.${props.kind === 'recipient' ? 'searchRecipient' : props.resource === 'action' ? 'searchPermission' : 'searchMember'}`
    )
  )
  function key(record: AdminRecord) {
    return props.resource === 'action' ? String(record.code) : record.id
  }
  function itemName(id: string | number) {
    const record = cache.get(String(id))
    return record ? recordName(record) : String(id)
  }
  function itemIdentifier(id: string | number) {
    const record = cache.get(String(id))
    return String(record?.word ?? record?.code ?? '#' + id)
  }
  let generation = 0,
    timer: ReturnType<typeof setTimeout>
  watch(
    () => [
      open.value,
      canBrowse.value,
      query.value,
      page.value,
      props.resource,
      props.excludeGroup,
      retry.value
    ],
    () => {
      const run = ++generation
      clearTimeout(timer)
      if (!open.value || !canBrowse.value) {
        loading.value = false
        return
      }
      loading.value = true
      error.value = false
      timer = setTimeout(async () => {
        try {
          const result =
            props.kind === 'recipient'
              ? await msgApi.users(query.value.trim()).then((users) => ({
                  items: users
                    .slice((page.value - 1) * 20, page.value * 20)
                    .map((user) => ({ ...user })),
                  p: page.value,
                  s: 20,
                  t: users.length
                }))
              : await associationOptions(props.resource, {
                  p: page.value,
                  s: 20,
                  q: query.value.trim(),
                  ...(props.excludeGroup ? { exclude_user_group_id: props.excludeGroup } : {})
                })
          if (run !== generation) return
          const items =
            props.resource === 'user' && props.kind !== 'recipient'
              ? result.items.filter((item) => item.manageable !== false)
              : result.items
          for (const record of items) cache.set(String(key(record)), record)
          rows.value =
            page.value === 1
              ? items
              : [...new Map([...rows.value, ...items].map((row) => [row.id, row])).values()]
          total.value = result.t
        } catch {
          if (run === generation) error.value = true
        } finally {
          if (run === generation) loading.value = false
        }
      }, 200)
    }
  )
  onBeforeUnmount(() => {
    generation++
    clearTimeout(timer)
  })
  function remove(id: string | number) {
    removed.value = [...new Set([...removed.value, id])]
    emit(
      'update:modelValue',
      props.modelValue.filter((value) => value !== id)
    )
  }
  function toggle(id: string | number) {
    chosen.value = chosen.value.includes(id)
      ? chosen.value.filter((value) => value !== id)
      : [...chosen.value, id]
  }
  async function openPicker() {
    chosen.value = []
    query.value = ''
    page.value = 1
    rows.value = []
    total.value = 0
    open.value = true
    await nextTick()
    searchInput.value?.focus()
  }
  async function closePicker() {
    open.value = false
    await nextTick()
    addButton.value?.ref?.focus()
  }
  function addSelected() {
    if (!chosen.value.length || loading.value || !canBrowse.value) return
    emit('update:modelValue', [...new Set([...props.modelValue, ...chosen.value])])
    void closePicker()
  }
</script>

<template>
  <div
    class="association-editor"
    :data-testid="kind === 'recipient' ? 'association-recipient' : 'association-' + resource"
  >
    <article v-for="id in modelValue" :key="id" class="association-row" :aria-label="itemName(id)">
      <ElAvatar v-if="resource === 'user'" :size="34">{{
        [...itemName(id)][0]?.toUpperCase()
      }}</ElAvatar>
      <div class="association-identity">
        <strong>{{ itemName(id) }}</strong>
        <small v-if="kind !== 'recipient'">{{ itemIdentifier(id) }}</small>
      </div>
      <ElButton
        class="remove-association"
        size="small"
        :aria-label="$t('pc.system-editor.removeItem', { name: itemName(id) })"
        @click="remove(id)"
      >
        <ArtSvgIcon icon="lucide:minus" />
      </ElButton>
    </article>
    <div
      v-for="id in removed.filter((id) => !modelValue.includes(id))"
      :key="id"
      class="association-undo"
      role="status"
    >
      <span>{{ $t('pc.system-editor.removedItem', { name: itemName(id) }) }}</span>
      <ElButton
        link
        type="primary"
        size="small"
        @click="emit('update:modelValue', [...modelValue, id])"
      >
        {{ $t('pc.system-editor.undo') }}
      </ElButton>
    </div>
    <ElButton
      v-if="!open"
      ref="addButton"
      class="association-add"
      :disabled="!canBrowse"
      @click="openPicker"
    >
      <ArtSvgIcon icon="lucide:plus" class="mr-1" />
      {{ $t('pc.system-editor.addItem', { entity }) }}
    </ElButton>
    <section
      v-else
      class="association-picker"
      :data-testid="kind === 'recipient' ? 'recipient-picker' : resource + '-picker'"
      :aria-label="$t('pc.system-editor.chooseExisting', { entity })"
      @keydown.esc.stop.prevent="closePicker"
    >
      <header>
        <h4>{{ $t('pc.system-editor.chooseExisting', { entity }) }}</h4>
        <ElButton
          text
          size="small"
          class="association-close"
          :aria-label="$t('pc.system-cards.close')"
          @click="closePicker"
        >
          <ArtSvgIcon icon="lucide:x" />
        </ElButton>
      </header>
      <div class="association-search">
        <ElInput
          ref="searchInput"
          v-model="query"
          :aria-label="searchLabel"
          :placeholder="searchLabel"
          :disabled="!canBrowse"
          clearable
          @keydown.esc.stop.prevent
          @input="
            () => {
              page = 1
              rows = []
            }
          "
        >
          <template #prefix><ArtSvgIcon icon="lucide:search" /></template>
        </ElInput>
        <ElAlert
          v-if="error"
          :title="$t('pc.system-cards.loadError')"
          type="error"
          :closable="false"
        >
          <ElButton size="small" @click="retry++">{{ $t('pc.system-cards.retry') }}</ElButton>
        </ElAlert>
      </div>
      <div v-skeleton="loading && rows.length > 0" class="association-options" :aria-busy="loading">
        <template v-if="loading && !rows.length">
          <div v-for="idx in 5" :key="idx" class="association-option-skeleton" aria-hidden="true">
            <ElSkeleton animated style="display: contents">
              <template #template>
                <ElSkeletonItem variant="rect" style="width: 16px; height: 16px; border-radius: 4px; flex: none" />
                <div class="association-identity">
                  <ElSkeletonItem variant="text" style="width: 54%; height: 14px" />
                  <ElSkeletonItem variant="text" style="width: 34%; height: 11px; margin-top: 4px" />
                </div>
              </template>
            </ElSkeleton>
          </div>
        </template>
        <template v-else>
          <ElCheckbox
            v-for="record in rows"
            :key="record.id"
            class="association-option"
            :model-value="modelValue.includes(key(record)) || chosen.includes(key(record))"
            :disabled="loading || !canBrowse || modelValue.includes(key(record))"
            :aria-label="recordName(record) + ' #' + record.id"
            @change="toggle(key(record))"
          >
            <span class="association-identity">
              <strong>{{ recordName(record) }}</strong>
              <small>{{
                kind === 'recipient' ? '#' + record.id : (record.word ?? record.code)
              }}</small>
              <ElTag
                v-if="resource === 'action' && (record as any).config?.permission_scope === '*'"
                type="warning"
                size="small"
              >
                <ArtSvgIcon icon="lucide:triangle-alert" />
                {{ $t('pc.system-editor.highRiskPermission') }}
              </ElTag>
            </span>
            <ElTag v-if="modelValue.includes(key(record))" type="info" size="small">{{
              $t('pc.system-editor.alreadyAdded')
            }}</ElTag>
          </ElCheckbox>
          <p v-if="!loading && !error && !rows.length" class="association-empty">{{
            $t('pc.system-editor.noMatches')
          }}</p>
          <ElButton
            v-if="rows.length < total && !error"
            class="association-more"
            link
            type="primary"
            :loading="loading"
            @click="page++"
          >
            {{ $t('pc.system-editor.loadMore') }}
          </ElButton>
        </template>
      </div>
      <footer>
        <span aria-live="polite">{{
          $t('pc.system-editor.selectedCount', { count: chosen.length })
        }}</span>
        <ElButton
          type="primary"
          :disabled="!chosen.length || loading || !canBrowse"
          @click="addSelected"
        >
          {{ $t('pc.system-editor.addSelected', { count: chosen.length }) }}
        </ElButton>
      </footer>
    </section>
  </div>
</template>

<style scoped>
  .association-editor {
    display: grid;
    gap: 12px;
    width: 100%;
    min-width: 0;
  }

  .association-row {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 14px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }

  .association-identity {
    flex: 1;
    min-width: 0;
  }

  .association-identity strong,
  .association-identity small {
    display: block;
    overflow-wrap: anywhere;
  }

  .association-identity strong {
    font-weight: 500;
  }

  .association-identity small,
  .association-picker footer > span {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .association-row .el-avatar {
    flex: none;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  .remove-association,
  .association-close {
    width: 28px;
    height: 28px;
    padding: 0;
  }

  .remove-association:hover {
    color: var(--el-color-danger);
    border-color: var(--el-color-danger);
  }

  .association-add {
    width: 100%;
    min-height: 38px;
    color: var(--el-color-primary);
    border-style: dashed;
  }

  .association-undo {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .association-picker {
    min-width: 0;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }

  .association-picker header,
  .association-picker footer {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    min-height: 50px;
    padding: 10px 14px;
  }

  .association-picker header h4 {
    margin: 0;
    font-size: 13px;
    font-weight: 500;
  }

  .association-picker footer {
    background: var(--el-fill-color-lighter);
    border-top: 1px solid var(--el-border-color);
  }

  .association-search {
    display: grid;
    gap: 10px;
    padding: 0 14px 12px;
  }

  .association-options {
    max-height: 300px;
    min-height: 100px;
    overflow: auto;
    border-top: 1px solid var(--el-border-color);
  }

  .association-options .association-option,
  .association-option-skeleton {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: auto;
    min-height: 42px;
    padding: 10px 14px;
    margin: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .association-option :deep(.el-checkbox__label) {
    display: flex;
    flex: 1;
    gap: 10px;
    align-items: flex-start;
    min-width: 0;
    white-space: normal;
  }

  .association-more {
    width: 100%;
    min-height: 36px;
  }

  .association-empty {
    padding: 20px 14px;
    margin: 0;
    color: var(--el-text-color-secondary);
  }
</style>
