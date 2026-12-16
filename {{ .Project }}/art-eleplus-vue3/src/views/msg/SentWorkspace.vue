<script setup lang="ts">
  import { $t } from '@/locales'
  import { computed } from 'vue'
  import type { Msg } from '@/api/msg'
  import { adminDate } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  const props = defineProps<{
    rows: Msg[]
    total: number
    loading: boolean
    busy: boolean
    checked: number[]
    showSelection: boolean
    selected?: Msg
    selectedId?: number
    detailLoading: boolean
    detailError: boolean
    canDelete: boolean
    visible: string[]
    density: string
    bordered: boolean
    striped: boolean
    sticky: boolean
  }>()
  const emit = defineEmits<{
      check: [number[]]
      select: [Msg]
      view: [Msg]
      remove: [Msg]
      retry: []
    }>(),
    timezone = useAdminTimezone()
  const text = (key: string, params: Record<string, string | number> = {}) =>
    $t(`pc.msg.${key}`, params)
  const all = computed(
    () => props.rows.length > 0 && props.rows.every((row) => props.checked.includes(row.id))
  )
  const partial = computed(() => !all.value && props.rows.some((row) => props.checked.includes(row.id)))
  function toggle(id: number, value: boolean) {
    emit(
      'check',
      value ? [...new Set([...props.checked, id])] : props.checked.filter((value) => value !== id)
    )
  }
</script>
<template>
  <div
    v-if="loading && !rows.length && !selected"
    class="sent-workspace"
    :class="{ 'sent-bordered': bordered }"
    aria-busy="true"
  >
    <section class="sent-list" aria-hidden="true">
      <header>
        <ElSkeleton animated style="display: contents">
          <template #template>
            <ElSkeletonItem variant="text" style="width: 110px; height: 16px" />
            <ElSkeletonItem variant="text" style="width: 56px; height: 13px" />
          </template>
        </ElSkeleton>
      </header>
      <article v-for="idx in 5" :key="idx">
        <ElSkeleton animated style="display: block; width: 100%">
          <template #template>
            <div class="sent-tags" style="margin-bottom: 10px">
              <ElSkeletonItem variant="rect" style="width: 48px; height: 20px; border-radius: 4px" />
              <ElSkeletonItem variant="rect" style="width: 56px; height: 20px; border-radius: 4px" />
            </div>
            <ElSkeletonItem variant="text" style="width: 78%; height: 16px; margin-bottom: 8px" />
            <ElSkeletonItem variant="text" style="width: 92%; height: 12px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 120px; height: 11px" />
          </template>
        </ElSkeleton>
      </article>
    </section>
    <section class="sent-preview" aria-hidden="true">
      <ElSkeleton animated>
        <template #template>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 20px">
            <ElSkeletonItem variant="circle" style="width: 18px; height: 18px" />
            <ElSkeletonItem variant="text" style="width: 96px; height: 15px" />
          </div>
          <ElSkeletonItem variant="rect" style="width: 64px; height: 24px; border-radius: 4px" />
          <ElSkeletonItem variant="text" style="width: 66%; height: 24px; margin: 18px 0 12px" />
          <ElSkeletonItem variant="text" style="width: 54%; height: 12px; margin-bottom: 24px" />
          <ElSkeletonItem variant="text" style="width: 100%; height: 14px; margin-bottom: 10px" />
          <ElSkeletonItem variant="text" style="width: 94%; height: 14px; margin-bottom: 10px" />
          <ElSkeletonItem variant="text" style="width: 76%; height: 14px; margin-bottom: 24px" />
          <ElSkeletonItem variant="rect" style="width: 100%; height: 84px; border-radius: 6px" />
        </template>
      </ElSkeleton>
    </section>
  </div><ElEmpty
    v-else-if="!rows.length && !selected"
    :description="text('empty')"
    :image-size="100"
  /><div
    v-else
    class="sent-workspace"
    :class="{ 'sent-bordered': bordered, 'sent-striped': striped, 'sent-sticky': sticky }"
    data-testid="message-sent-workspace"
    ><section
      class="sent-list"
      data-testid="message-sent-list"
      :aria-label="text('publishedRecords')"
      ><header
        ><ElCheckbox
          v-if="showSelection"
          :model-value="all"
          :indeterminate="partial"
          :aria-label="text('selectAll')"
          :disabled="loading || busy || !rows.length"
          @change="emit('check', $event ? rows.map((row) => row.id) : [])"
          >{{ text('publishedRecords') }}</ElCheckbox
        ><span v-else>{{ text('publishedRecords') }}</span>
        <small>{{ $t('system.table.total', { count: total }) }}</small></header
      ><ElEmpty v-if="!rows.length" :description="text('empty')" :image-size="60" />
      <article v-for="row in rows" :key="row.id" :data-testid="`message-sent-item-${row.id}`"
        ><ElCheckbox
          v-if="showSelection"
          :model-value="checked.includes(row.id)"
          :aria-label="`${text('select')} ${row.title}`"
          :disabled="loading || busy"
          @change="toggle(row.id, Boolean($event))"
        /><button type="button" :aria-pressed="row.id === selectedId" @click="emit('select', row)"
          ><div class="sent-tags"
            ><ElTag v-if="visible.includes('type')" size="small">{{ text(row.type) }}</ElTag
            ><ElTag v-if="visible.includes('scope')" size="small" type="warning">{{
              text(row.scope)
            }}</ElTag
            ><ElTag
              v-if="row.expired_at && row.expired_at <= Date.now()"
              size="small"
              type="info"
              >{{ text('expired') }}</ElTag
            ></div
          ><strong>{{ row.title }}</strong
          ><p v-if="density !== 'small'">{{ row.summary }}</p
          ><time v-if="visible.includes('published_at')">{{
            adminDate(row.published_at, timezone)
          }}</time></button
        ></article
      ></section
    ><section
      class="sent-preview"
      data-testid="message-sent-preview"
      :aria-label="text('preview')"
      :aria-busy="detailLoading"
      ><header>
        <ArtSvgIcon icon="lucide:mail-open" />
        <h2>{{ text('preview') }}</h2>
        <span v-if="selected">#{{ selected.id }}</span>
        <ElButton
          v-if="selected && !detailLoading && !detailError"
          text
          size="small"
          class="sent-open-detail"
          :aria-label="text('detail')"
          @click="emit('view', selected)"
        >
          <ArtSvgIcon icon="lucide:panel-right-open" />
        </ElButton>
      </header
      ><div v-if="detailLoading" class="sent-preview-skeleton" aria-hidden="true">
        <ElSkeleton animated>
          <template #template>
            <ElSkeletonItem variant="rect" style="width: 64px; height: 24px; border-radius: 4px" />
            <ElSkeletonItem variant="text" style="width: 68%; height: 24px; margin: 18px 0 12px" />
            <ElSkeletonItem variant="text" style="width: 52%; height: 12px; margin-bottom: 24px" />
            <ElSkeletonItem variant="text" style="width: 100%; height: 14px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 92%; height: 14px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 74%; height: 14px; margin-bottom: 24px" />
            <ElSkeletonItem variant="rect" style="width: 100%; height: 84px; border-radius: 6px" />
          </template>
        </ElSkeleton>
      </div><ElAlert
        v-else-if="detailError"
        type="error"
        :closable="false"
        :title="text('detailError')"
        ><ElButton @click="emit('retry')">{{ text('retry') }}</ElButton></ElAlert
      ><template v-else-if="selected"
        ><div class="sent-tags"
          ><ElTag>{{ text(selected.type) }}</ElTag
          ><ElTag v-if="selected.expired_at && selected.expired_at <= Date.now()" type="info">{{
            text('expired')
          }}</ElTag></div
        ><h3>{{ selected.title }}</h3
        ><p class="preview-meta"
          >{{ text('published') }}:
          {{ adminDate(selected.published_at, timezone) }} · {{ text('sender') }}:
          {{ selected.sender_id ?? '—' }}</p
        ><div class="message-content">{{ selected.content }}</div
        ><div class="audience-box"
          ><h4>{{ text('scope') }}: {{ text(selected.scope) }}</h4
          ><p v-if="selected.scope === 'all'">{{ text('broadcastHint') }}</p
          ><template v-else
            ><p>{{
              text('recipientCount', {
                count: selected.recipients?.length ?? selected.recipient_ids?.length ?? 0
              })
            }}</p
            ><div v-if="selected.recipients?.length" class="sent-tags"
              ><ElTag v-for="recipient in selected.recipients" :key="recipient.id" effect="plain"
                >{{ recipient.username }} · {{ recipient.code }}</ElTag
              ></div
            ><p v-else>{{ text('recipientsUnavailable') }}</p></template
          ></div
        ><footer
          ><span
            >{{ text('expiry') }}:
            {{
              selected.expired_at ? adminDate(selected.expired_at, timezone) : text('noExpiry')
            }}</span
          ><ElButton v-if="canDelete" link type="danger" :disabled="busy || loading" @click="emit('remove', selected)">{{
            text('deleteGlobal')
          }}</ElButton></footer
        ></template
      ><ElEmpty v-else :description="text('selectPreview')" :image-size="60" /></section
  ></div>
</template>
<style scoped>
  .sent-workspace {
    display: grid;
    grid-template-columns: minmax(260px, 1fr) minmax(0, 1.5fr);
    gap: 16px;
  }
  .sent-list,
  .sent-preview {
    max-height: 660px;
    overflow: auto;
    border-radius: var(--el-border-radius-base);
  }
  .sent-bordered .sent-list,
  .sent-bordered .sent-preview {
    border: 1px solid var(--el-border-color);
  }
  .sent-list > header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    z-index: 10;
    background: var(--el-bg-color);
    padding: 14px;
    border-bottom: 1px solid var(--el-border-color);
  }
  .sent-sticky .sent-list > header {
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .sent-list > header small {
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }
  .sent-list article {
    display: flex;
    gap: 12px;
    align-items: start;
    border-bottom: 1px solid var(--el-border-color-lighter);
    padding: 16px;
  }
  .sent-striped .sent-list article:nth-of-type(even) {
    background: var(--el-fill-color-lighter);
  }
  .sent-workspace .sent-list article:has(button[aria-pressed='true']) {
    background: var(--el-color-primary-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-primary);
  }
  .sent-list article button {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    text-align: start;
    color: var(--el-text-color-primary);
    cursor: pointer;
  }
  .sent-list article button[aria-pressed='true'] {
    color: var(--art-primary-text, var(--el-color-primary));
  }
  .sent-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .sent-list strong {
    display: block;
    font-size: 14px;
    font-weight: 600;
    overflow-wrap: anywhere;
    margin: 12px 0 8px;
  }
  .sent-list p {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.7;
    color: var(--el-text-color-secondary);
  }
  .sent-list time {
    display: block;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    margin-top: 12px;
  }
  .sent-preview {
    padding: 22px;
  }
  .sent-preview header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 20px;
  }
  .sent-preview header > span {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .sent-open-detail {
    margin-inline-start: auto;
  }
  .sent-preview h2 {
    font-weight: 600;
    font-size: 14px;
  }
  .sent-preview h3 {
    font-size: 22px;
    font-weight: 600;
    margin: 20px 0;
    overflow-wrap: anywhere;
  }
  .preview-meta,
  .audience-box p,
  .sent-preview footer {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.8;
  }
  .message-content {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 14px;
    line-height: 1.8;
    margin: 24px 0;
  }
  .audience-box {
    padding: 16px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }
  .audience-box h4 {
    font-size: 14px;
    margin-bottom: 10px;
  }
  .sent-preview footer {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    align-items: center;
    border-top: 1px solid var(--el-border-color-lighter);
    padding-top: 14px;
    margin-top: 20px;
  }
  @media (max-width: 1100px) {
    .sent-workspace {
      grid-template-columns: 1fr;
    }
    .sent-list {
      max-height: 450px;
    }
  }
</style>
