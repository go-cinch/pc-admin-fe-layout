<script setup lang="ts">
  import { computed } from 'vue'
  import { $t, catalogLabel } from '@/locales'
  import {
    type AdminRecord,
    type AdminResource,
    recordName,
    countMembers,
    previewMembers,
    permissionSummaries,
    adminDate
  } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import RecordJsonPreview from './RecordJsonPreview.vue'

  const props = defineProps<{
    resource: AdminResource
    records: AdminRecord[]
    loading: boolean
    selected: number[]
    canEdit: boolean
    canDelete: boolean
    canDetail: boolean
    canEditRecord: (record: AdminRecord) => boolean
    canDeleteRecord: (record: AdminRecord) => boolean
    canSelectRecord: (record: AdminRecord) => boolean
  }>()
  const emit = defineEmits<{
    select: [number]
    selectAll: [boolean]
    detail: [AdminRecord]
    edit: [AdminRecord]
    delete: [number]
  }>()
  const timezone = useAdminTimezone()
  const resourceIcons: Record<AdminResource, string> = {
    action: 'lucide:key-round',
    dictionary: 'lucide:book-key',
    role: 'lucide:shield-check',
    user: 'lucide:user-round',
    'user-group': 'lucide:users-round',
    whitelist: 'lucide:shield'
  }
  const cards = computed(() =>
    props.records.map((record) => {
      const actions = permissionSummaries(record)
      return {
        record,
        name: recordName(record),
        identifier: record.key ?? record.word ?? '#' + record.id,
        actions,
        groups: [...new Set(actions.map((action) => action.group).filter(Boolean))],
        members: previewMembers(record),
        memberCount: countMembers(record)
      }
    })
  )
  const selectable = computed(() => props.records.filter(props.canSelectRecord))
  const allSelected = computed(
    () =>
      selectable.value.length > 0 &&
      selectable.value.every((record) => props.selected.includes(record.id))
  )
</script>

<template>
  <div class="card-selection">
    <ElCheckbox
      :model-value="allSelected"
      :indeterminate="selected.length > 0 && !allSelected"
      :disabled="loading || !selectable.length"
      :aria-label="$t('pc.system-insights.selectAllPage')"
      @change="(checked) => emit('selectAll', checked === true)"
    >
      {{ $t('pc.system-insights.selectAllPage') }}
    </ElCheckbox>
    <span v-if="selected.length">
      {{ $t('pc.system-insights.selected', { count: selected.length }) }}
    </span>
  </div>

  <div
    class="resource-cards"
    :style="{ '--card-height': resource === 'dictionary' ? '430px' : '340px' }"
  >
    <div v-if="loading" class="card-grid" aria-busy="true">
      <ElCard v-for="id in 10" :key="id" class="resource-card" shadow="never">
        <ElSkeleton animated style="display: contents">
          <template #template>
            <div class="card-content">
              <div class="card-head">
                <ElSkeletonItem variant="rect" style="width: 40px; height: 40px; border-radius: 6px; flex: none" />
                <div class="card-identity">
                  <ElSkeletonItem variant="text" style="width: 72%; height: 16px" />
                  <ElSkeletonItem variant="text" style="width: 48%; height: 12px; margin-top: 8px" />
                </div>
                <ElSkeletonItem variant="rect" style="width: 16px; height: 16px; border-radius: 4px; flex: none" />
              </div>
              <div class="card-skeleton-body">
                <ElSkeletonItem variant="text" style="width: 58%; height: 22px" />
                <div class="card-skeleton-pills">
                  <ElSkeletonItem variant="rect" style="width: 64px; height: 22px; border-radius: 4px" />
                  <ElSkeletonItem variant="rect" style="width: 78px; height: 22px; border-radius: 4px" />
                  <ElSkeletonItem variant="rect" style="width: 52px; height: 22px; border-radius: 4px" />
                </div>
                <ElSkeletonItem
                  v-if="resource === 'dictionary'"
                  variant="rect"
                  style="width: 100%; height: 84px; border-radius: 6px"
                />
                <ElSkeletonItem v-else variant="text" style="width: 82%; height: 13px" />
              </div>
            </div>
            <div class="card-footer">
              <div class="card-skeleton-dates">
                <ElSkeletonItem variant="text" style="width: 100%; height: 12px" />
                <ElSkeletonItem variant="text" style="width: 88%; height: 12px" />
              </div>
              <div class="card-actions">
                <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
                <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
              </div>
            </div>
          </template>
        </ElSkeleton>
      </ElCard>
    </div>
    <ElEmpty v-else-if="!cards.length" :description="$t('pc.system-cards.empty')" />
    <div v-else class="card-grid" data-testid="resource-cards">
      <ElCard
        v-for="{ record, name, identifier, actions, groups, members, memberCount } in cards"
        role="article"
        :key="record.id"
        :aria-label="name"
        :data-testid="'management-card-' + record.id"
        class="resource-card"
        :class="{ 'is-selected': selected.includes(record.id) }"
        shadow="never"
      >
        <div class="card-content">
          <header class="card-head">
            <span class="card-icon" aria-hidden="true">
              <ArtSvgIcon :icon="resourceIcons[resource]" />
            </span>
            <div class="card-identity">
              <h3 :title="name">
                <ElButton
                  text
                  class="record-name"
                  :title="name"
                  :disabled="!canDetail"
                  @click="emit('detail', record)"
                >
                  {{ name }}
                </ElButton>
              </h3>
              <p :title="String(identifier ?? '')">{{ identifier }}</p>
            </div>
            <ElCheckbox
              :disabled="!canSelectRecord(record)"
              :model-value="selected.includes(record.id)"
              :aria-label="$t('pc.system-cards.select', { name })"
              @change="emit('select', record.id)"
            />
          </header>

          <template v-if="resource === 'dictionary'">
            <ElTag class="card-state" :type="record.enabled ? 'success' : 'info'">
              {{ $t(record.enabled ? 'system.enabled.yes' : 'system.enabled.no') }}
            </ElTag>
            <p class="card-description">{{
              record.description || $t('pc.system-cards.noDescription')
            }}</p>
            <RecordJsonPreview :value="record.value" compact />
          </template>
          <template v-else-if="resource === 'whitelist'">
            <ElTag class="card-state" :type="record.category === 0 ? 'primary' : 'success'">
              {{ $t(record.category === 0 ? 'system.category.permission' : 'system.category.jwt') }}
            </ElTag>
            <div class="card-tags">
              <ElTag
                v-for="rule in String(record.resource ?? '')
                  .split(/\r?\n/)
                  .filter(Boolean)"
                :key="rule"
                effect="plain"
                :title="rule"
                :type="record.category === 0 ? 'primary' : 'success'"
              >
                {{ rule }}
              </ElTag>
            </div>
          </template>
          <template v-else>
            <div class="card-metrics">
              <div v-if="resource === 'user-group'">
                <strong>{{ memberCount }}</strong>
                <span>{{ $t('system.fields.members') }}</span>
              </div>
              <div>
                <strong>{{ actions.length }}</strong>
                <span>{{ $t('pc.system-cards.associatedPermissions') }}</span>
              </div>
            </div>
            <div v-if="resource === 'user-group'" class="card-members">
              <ElTooltip
                v-for="member in members.slice(0, 5)"
                :key="member.id"
                :content="String(member.username)"
              >
                <ElAvatar :size="30" :aria-label="String(member.username)">
                  {{ [...String(member.username ?? '')][0]?.toUpperCase() || '?' }}
                </ElAvatar>
              </ElTooltip>
              <span v-if="memberCount > 5">{{
                $t('pc.system-cards.moreCount', { count: memberCount - 5 })
              }}</span>
              <span v-if="memberCount === 0">{{ $t('pc.system-cards.noMembers') }}</span>
            </div>
            <div class="card-tags" data-testid="permission-summaries">
              <ElTag
                v-for="action in actions.slice(0, 3)"
                :key="action.code"
                size="small"
                effect="plain"
                :title="action.name || catalogLabel('actions', action.code)"
              >
                {{ action.name || catalogLabel('actions', action.code) }}
              </ElTag>
              <span v-if="actions.length > 3">{{
                $t('pc.system-cards.moreCount', { count: actions.length - 3 })
              }}</span>
              <span v-if="!actions.length">{{ $t('pc.system-cards.noPermissions') }}</span>
            </div>
            <p v-if="groups.length" class="card-group-names">
              {{ $t('pc.system-cards.permissionGroups') }}:
              {{ groups.map((group) => catalogLabel('groups', String(group))).join('、') }}
            </p>
          </template>
        </div>

        <footer class="card-footer">
          <dl class="card-dates">
            <div>
              <dt>{{ $t('system.fields.createdAt') }}</dt>
              <dd>{{ adminDate(record.created_at, timezone) }}</dd>
            </div>
            <div>
              <dt>{{ $t('system.fields.updatedAt') }}</dt>
              <dd>{{ adminDate(record.updated_at, timezone) }}</dd>
            </div>
          </dl>
          <div class="card-actions">
            <slot name="actions" :record="record" />
            <ElButton
              v-if="canDetail"
              link
              type="primary"
              size="small"
              @click="emit('detail', record)"
            >
              {{ $t('pc.system-cards.details') }}
            </ElButton>
            <ElButton
              v-if="canEdit && canEditRecord(record)"
              link
              type="primary"
              size="small"
              @click="emit('edit', record)"
            >
              {{ $t('system.common.edit') }}
            </ElButton>
            <ElButton
              v-if="canDelete && canDeleteRecord(record)"
              link
              size="small"
              type="danger"
              @click="emit('delete', record.id)"
            >
              {{ $t('system.common.delete') }}
            </ElButton>
          </div>
        </footer>
      </ElCard>
    </div>
  </div>
</template>

<style scoped>
  .card-selection {
    display: flex;
    gap: 12px;
    align-items: center;
    margin: 4px 0 14px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .resource-cards {
    min-width: 0;
  }

  .card-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 16px;
  }

  .card-skeleton-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .card-skeleton-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .card-skeleton-dates {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  @media (max-width: 1200px) {
    .card-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 760px) {
    .card-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .resource-card {
    min-height: var(--card-height);
    height: 100%;
  }

  .resource-card.is-selected {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 1px var(--el-color-primary) inset;
  }

  .resource-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: 0;
  }

  .card-content {
    flex: 1;
    min-height: 0;
    padding: 18px 18px 16px;
    overflow: visible;
  }

  .card-head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 18px;
  }

  .card-head .el-checkbox {
    flex: none;
  }

  .card-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    font-size: 20px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
    border-radius: var(--el-border-radius-base);
  }

  .card-identity {
    flex: 1;
    min-width: 0;
  }

  .card-identity h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }

  .record-name {
    max-width: 100%;
    height: auto;
    padding: 0 !important;
    font-size: inherit;
    font-weight: inherit;
    line-height: 1.45;
    text-align: start;
    white-space: normal;
  }

  .record-name :deep(span) {
    min-width: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: break-word;
    word-break: break-word;
  }

  .card-identity p {
    margin: 4px 0 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-state {
    margin-bottom: 12px;
  }

  .card-description {
    min-height: 40px;
    margin: 0 0 12px;
    line-height: 1.65;
    overflow-wrap: anywhere;
  }

  .card-metrics,
  .card-metrics > div,
  .card-tags,
  .card-members {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
  }

  .card-metrics {
    column-gap: 24px;
    margin: 6px 0 16px;
  }

  .card-metrics > div {
    align-items: baseline;
  }

  .card-metrics strong {
    font-size: 25px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }

  .card-members {
    min-height: 30px;
    margin-bottom: 15px;
  }

  .card-members .el-avatar {
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
  }

  .card-identity p,
  .card-description,
  .card-members > span:not(.el-avatar),
  .card-metrics span,
  .card-tags > span:not(.el-tag),
  .card-group-names {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .card-group-names {
    margin: 16px 0 0;
    overflow-wrap: anywhere;
  }

  .card-tags :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    padding: 3px 7px;
    line-height: 1.5;
    overflow: hidden;
  }

  .card-tags :deep(.el-tag__content) {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-footer {
    flex: none;
    padding: 12px 16px 10px;
    background: var(--el-fill-color-lighter);
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .card-dates {
    margin: 0;
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .card-dates div {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px 8px;
    justify-content: space-between;
  }

  .card-dates dt {
    white-space: nowrap;
  }

  .card-dates dd {
    margin: 0;
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-align: end;
  }

  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    justify-content: flex-end;
    margin-top: 9px;
  }

  .card-actions :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }
</style>
