<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue'
  import { $t } from '@/locales'
  import { getAdminRecord } from '@/utils/admin/service'
  import {
    type AdminRecord,
    type AdminResource,
    permissionRecords,
    adminDate
  } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import PermissionDetail from './permission-detail.vue'
  import GroupMembers from './GroupMembers.vue'
  import ManagementDrawer from './ManagementDrawer.vue'
  import RecordJsonPreview from './RecordJsonPreview.vue'
  const props = defineProps<{
    resource: AdminResource
    entity: string
    size: string
    record: AdminRecord
    canEdit: boolean
    canResetAuthenticator?: boolean
    editLabel: string
    resetAuthenticatorLabel: string
    focusField?: 'button' | 'menu'
  }>()
  const emit = defineEmits<{ close: []; edit: [AdminRecord]; resetAuthenticator: [AdminRecord] }>()
  const open = computed({
    get: () => true,
    set: (value) => {
      if (!value) emit('close')
    }
  })
  const data = ref<AdminRecord>(),
    loading = ref(false),
    error = ref(false),
    retry = ref(0),
    timezone = useAdminTimezone()
  let generation = 0
  watch(
    () => [props.resource, props.record, retry.value],
    async () => {
      const run = ++generation
      data.value = props.record
      loading.value = true
      error.value = false
      try {
        const result = await getAdminRecord(props.resource, props.record.id)
        if (run === generation) data.value = result
      } catch {
        if (run === generation) error.value = true
      } finally {
        if (run === generation) loading.value = false
      }
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    generation++
  })
  const actions = computed(() => (data.value ? permissionRecords(data.value) : []))
  const fields: Record<AdminResource, string[]> = {
    action: ['name', 'word', 'code', 'group'],
    dictionary: ['name', 'key', 'description'],
    role: ['name', 'word'],
    user: ['username', 'code'],
    'user-group': ['name', 'word'],
    whitelist: ['category', 'resource']
  }
  function fieldLabel(key: string) {
    if (key === 'key') return $t('system.fields.dictionaryKey')
    if (key === 'code' && props.resource === 'user') return $t('system.fields.userCode')
    if (key === 'resource') return $t('system.fields.resourceRules')
    return $t(`system.fields.${key}`)
  }
  const userRole = computed(
    () => (data.value?.role_summary ?? data.value?.role) as { name?: string } | undefined
  )
  const actionCodes = computed(() => (data.value?.action_codes ?? []) as string[])
  const hasPermissions = computed(() => ['role', 'user', 'user-group'].includes(props.resource))
  const userStatus = computed(() => {
    const status = Number(data.value?.status)
    return {
      text: $t(
        ['system.status.pending', 'system.status.active', 'system.status.locked'][status] ??
          'system.common.unknown'
      ),
      type:
        status === 1
          ? ('success' as const)
          : status === 2
            ? ('danger' as const)
            : ('warning' as const)
    }
  })
  function lines(value: unknown) {
    return String(value ?? '')
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter(Boolean)
  }
  function tagType(rule: string) {
    return (
      ({ GET: 'success', POST: 'primary', PATCH: 'warning', DELETE: 'danger' } as const)[
        rule.split('|')[0] as 'GET' | 'POST' | 'PATCH' | 'DELETE'
      ] ?? 'info'
    )
  }
</script>
<template>
  <ManagementDrawer
    v-model:open="open"
    :title="$t('pc.system-editor.detailTitle', { entity })"
    :entity="entity"
    :record-id="record.id"
    :size="size"
    mode="detail"
  >
    <ElAlert v-if="error" :title="$t('pc.system-cards.loadError')" type="error" :closable="false">
      <ElButton size="small" @click="retry++">{{ $t('pc.system-cards.retry') }}</ElButton>
    </ElAlert>
    <div
      v-else-if="data"
      class="record-detail"
      :data-testid="loading ? undefined : 'record-detail'"
      :aria-busy="loading"
    >
      <div class="record-detail-heading">
        <h3>{{ $t('pc.system-editor.basic') }}</h3>
        <ElTag v-if="resource === 'user'" :type="userStatus.type">{{ userStatus.text }}</ElTag>
        <ElTag v-else-if="resource === 'dictionary'" :type="data.enabled ? 'success' : 'info'">
          {{ $t(data.enabled ? 'system.enabled.yes' : 'system.enabled.no') }}
        </ElTag>
      </div>
      <dl class="record-facts">
        <template v-for="key in fields[resource]" :key="key">
          <dt>{{ fieldLabel(key) }}</dt>
          <dd>
            <ElSkeleton v-if="loading" animated>
              <template #template>
                <ElSkeletonItem variant="text" style="width: 48%; height: 18px" />
              </template>
            </ElSkeleton>
            <div v-else-if="key === 'resource'" class="rule-tags">
              <ElTag
                v-for="line in lines(data[key])"
                :key="line"
                :type="tagType(line)"
                effect="plain"
              >
                {{ line }}
              </ElTag>
            </div>
            <ElTag
              v-else-if="key === 'category'"
              :type="data.category === 0 ? 'primary' : 'success'"
            >
              {{ $t(data.category === 0 ? 'system.category.permission' : 'system.category.jwt') }}
            </ElTag>
            <template v-else>{{ data[key] || '—' }}</template>
          </dd>
        </template>
        <template v-if="resource === 'user'">
          <dt>{{ $t('system.fields.role') }}</dt>
          <dd
            ><ElTag v-if="userRole?.name">{{ userRole.name }}</ElTag
            ><span v-else>—</span></dd
          >
          <dt>{{ $t('pc.system-cards.loginCount') }}</dt>
          <dd>{{ data.login_count ?? '—' }}</dd>
          <dt>{{ $t('pc.system-cards.lastLogin') }}</dt>
          <dd>{{ adminDate(data.last_logged_in_at, timezone) }}</dd>
          <dt>{{ $t('pc.system-cards.failedLoginCount') }}</dt>
          <dd>{{ data.wrong ?? '—' }}</dd>
        </template>
      </dl>
      <section v-if="resource === 'dictionary' || resource === 'user'" class="record-section">
        <h4>{{
          $t(resource === 'dictionary' ? 'system.fields.dictionaryValue' : 'system.fields.metadata')
        }}</h4>
        <div v-if="loading" class="json-value detail-skeleton-block" aria-hidden="true">
          <ElSkeleton animated>
            <template #template>
              <ElSkeletonItem variant="text" style="width: 32%; height: 14px" />
              <ElSkeletonItem variant="text" style="width: 78%; height: 14px" />
              <ElSkeletonItem variant="text" style="width: 64%; height: 14px" />
              <ElSkeletonItem variant="text" style="width: 44%; height: 14px" />
            </template>
          </ElSkeleton>
        </div>
        <RecordJsonPreview v-else-if="resource === 'dictionary'" :value="data.value" />
        <pre v-else class="json-value" tabindex="0" :aria-label="$t('system.fields.metadata')">{{
          JSON.stringify(data.metadata ?? {}, null, 2)
        }}</pre>
      </section>
      <section v-if="resource === 'user-group'" class="record-section">
        <div v-if="loading" class="detail-skeleton-list" aria-hidden="true">
          <div v-for="idx in 4" :key="idx" class="detail-skeleton-member">
            <ElSkeleton animated style="display: contents">
              <template #template>
                <ElSkeletonItem variant="circle" style="width: 32px; height: 32px; flex: none" />
                <div class="detail-skeleton-member-copy">
                  <ElSkeletonItem variant="text" style="width: 45%; height: 14px" />
                  <ElSkeletonItem variant="text" style="width: 28%; height: 11px" />
                </div>
              </template>
            </ElSkeleton>
          </div>
        </div>
        <GroupMembers v-else :id="data.id" />
      </section>
      <section v-if="resource === 'action' || hasPermissions" class="record-section">
        <h4 v-if="hasPermissions">{{ $t('system.fields.permissions') }}</h4>
        <div v-if="loading" class="detail-skeleton-permissions" aria-hidden="true">
          <ElSkeleton animated>
            <template #template>
              <div class="detail-skeleton-tabs">
                <ElSkeletonItem variant="rect" style="width: 84px; height: 32px; border-radius: 6px" />
                <ElSkeletonItem variant="rect" style="width: 84px; height: 32px; border-radius: 6px" />
              </div>
              <div class="detail-skeleton-grid">
                <ElSkeletonItem variant="rect" style="height: 140px; border-radius: 6px" />
                <ElSkeletonItem variant="rect" style="height: 140px; border-radius: 6px" />
              </div>
            </template>
          </ElSkeleton>
        </div>
        <PermissionDetail
          v-else
          :actions="(resource === 'action' ? [data] : actions) as any"
          :codes="actionCodes"
          :sources="data.permission_sources as any"
          :focus-field="focusField"
        />
      </section>
      <section class="record-section">
        <h4>{{ $t('pc.system-editor.recordInfo') }}</h4>
        <dl class="record-facts">
          <dt>{{ $t('system.fields.id') }}</dt
          ><dd>{{ data.id }}</dd> <dt>{{ $t('system.fields.createdAt') }}</dt
          ><dd>{{ adminDate(data.created_at, timezone) }}</dd>
          <dt>{{ $t('system.fields.updatedAt') }}</dt
          ><dd>{{ adminDate(data.updated_at, timezone) }}</dd>
        </dl>
      </section>
      <details v-if="!loading" class="raw-record">
        <summary>{{ $t('pc.system-cards.rawRecord') }}</summary>
        <pre class="json-value" tabindex="0" :aria-label="$t('pc.system-cards.rawRecord')">{{
          JSON.stringify(data, null, 2)
        }}</pre>
      </details>
    </div>
    <template #footer>
      <ElButton @click="emit('close')">{{ $t('pc.system-cards.backToList') }}</ElButton>
      <ElButton
        v-if="canResetAuthenticator && data"
        :disabled="loading || error"
        @click="emit('resetAuthenticator', data)"
      >
        {{ resetAuthenticatorLabel }}
      </ElButton>
      <ElButton
        v-if="canEdit && data"
        type="primary"
        :disabled="loading || error"
        @click="emit('edit', data)"
      >
        <ArtSvgIcon icon="lucide:pencil" class="mr-1" />
        {{ editLabel }}
      </ElButton>
    </template>
  </ManagementDrawer>
</template>
<style scoped>
  .record-detail {
    min-width: 0;
  }
  .record-detail-heading {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 22px;
  }
  .record-detail-heading h3,
  .record-section h4 {
    font-size: 15px;
    font-weight: 600;
  }
  .record-facts {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
    margin: 0;
  }
  .record-facts dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
  .record-facts dd {
    min-width: 0;
    margin: 0 0 15px;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .record-section {
    padding-top: 20px;
    margin-top: 24px;
    border-top: 1px solid var(--el-border-color);
  }
  .record-section h4 {
    margin: 0 0 12px;
  }
  .rule-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .rule-tags :deep(.el-tag) {
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.5;
    padding: 4px 8px;
  }
  .raw-record summary {
    padding-block: 12px;
    cursor: pointer;
  }
  .json-value {
    max-height: 360px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--el-fill-color-light);
    padding: 14px;
    font: 12px/1.6 monospace;
    border-radius: var(--el-border-radius-base);
  }
  .detail-skeleton-block :deep(.el-skeleton) {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .detail-skeleton-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .detail-skeleton-member {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .detail-skeleton-member-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
  }
  .detail-skeleton-tabs {
    display: flex;
    gap: 8px;
    margin-bottom: 14px;
  }
  .detail-skeleton-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 12px;
  }
</style>
