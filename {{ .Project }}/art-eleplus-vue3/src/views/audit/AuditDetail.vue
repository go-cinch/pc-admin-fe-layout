<script setup lang="ts">
  import { auditOutcome, auditTag } from '@/utils/admin/model'
  import { ref } from 'vue'
  import { $t } from '@/locales'
  import { adminDate, type AuditEvent } from '@/utils/admin/model'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import type { AuditExactField } from './use-audit'
  defineProps<{
    event?: AuditEvent
    loading: boolean
    error: boolean
    expanded?: boolean
  }>()
  const emit = defineEmits<{
    close: []
    expand: []
    retry: []
    related: [field: AuditExactField, value: string]
  }>()
  const timezone = useAdminTimezone(),
    copyStatus = ref('')
  const keys = [
    'id',
    'username',
    'module',
    'status',
    'duration_ms',
    'ip',
    'operation',
    'resource_type',
    'resource_id',
    'user_agent'
  ]
  const label = (key: string) =>
    $t(
      `pc.audit.${({ status: 'httpStatus', operation: 'operationType', resource_type: 'resourceType', resource_id: 'resourceId' } as Record<string, string>)[key] ?? key}`
    )
  function formatOperationType(operation: string) {
    const key = `pc.audit.operationTypes.${operation}`
    const translated = $t(key)
    return translated === key ? operation.replace(/[_-]+/g, ' ') : translated
  }
  function formatModuleName(moduleName: string) {
    const key = `pc.audit.modules.${moduleName}`
    const translated = $t(key)
    return translated === key ? moduleName.replace(/[_-]+/g, ' ') : translated
  }
  function formatDetailValue(event: AuditEvent, key: string) {
    if (key === 'operation' && event.operation) return formatOperationType(event.operation)
    if ((key === 'module' || key === 'resource_type') && event[key])
      return formatModuleName(String(event[key]))
    if (key === 'duration_ms' && event.duration_ms != null) return `${event.duration_ms} ms`
    return event[key as keyof AuditEvent] ?? '—'
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      copyStatus.value = $t('pc.audit.copied')
    } catch {
      copyStatus.value = $t('pc.audit.copyError')
    }
  }
</script>
<template>
  <section
    data-testid="audit-detail-scroll"
    class="audit-detail"
    :aria-label="$t('pc.audit.eventDetail')"
    :aria-busy="loading"
    ><header
      ><h3>{{ $t('pc.audit.eventDetail') }}</h3
      ><div
        ><ElButton
          v-if="event && !expanded"
          text
          :aria-label="$t('pc.audit.expandDetail')"
          @click="emit('expand')"
          ><ArtSvgIcon icon="lucide:expand" /></ElButton
        ><ElButton
          v-if="event || loading || error"
          text
          :aria-label="$t('pc.audit.closeDetail')"
          @click="emit('close')"
          ><ArtSvgIcon icon="lucide:x" /></ElButton></div></header
    ><div v-if="loading" class="audit-detail-skeleton" aria-hidden="true">
      <ElSkeleton animated>
        <template #template>
          <ElSkeletonItem variant="rect" style="width: 64px; height: 24px; border-radius: 4px" />
          <ElSkeletonItem variant="text" style="width: 150px; height: 12px; margin-top: 10px" />
          <div class="facts">
            <template v-for="idx in 6" :key="idx">
              <ElSkeletonItem variant="text" style="width: 64px; height: 14px" />
              <ElSkeletonItem variant="text" style="width: 82%; height: 14px" />
            </template>
          </div>
          <ElSkeletonItem variant="text" style="width: 72px; height: 13px; margin: 12px 0 6px" />
          <ElSkeletonItem variant="rect" style="width: 100%; height: 34px; border-radius: 6px" />
          <ElSkeletonItem variant="text" style="width: 72px; height: 13px; margin: 14px 0 6px" />
          <ElSkeletonItem variant="rect" style="width: 100%; height: 34px; border-radius: 6px" />
          <div class="investigation" style="margin-top: 18px">
            <ElSkeletonItem variant="rect" style="width: 76px; height: 26px; border-radius: 4px" />
            <ElSkeletonItem variant="rect" style="width: 76px; height: 26px; border-radius: 4px" />
            <ElSkeletonItem variant="rect" style="width: 56px; height: 26px; border-radius: 4px" />
          </div>
        </template>
      </ElSkeleton>
    </div><ElAlert
      v-else-if="error"
      type="error"
      :closable="false"
      :title="$t('pc.audit.loadError')"
      ><ElButton @click="emit('retry')">{{ $t('pc.audit.retry') }}</ElButton></ElAlert
    ><template v-else-if="event"
      ><ElTag :type="auditTag[auditOutcome(event)]">{{
        $t('pc.audit.' + auditOutcome(event))
      }}</ElTag
      ><p class="muted">{{ adminDate(event.occurred_at, timezone) }}</p>
      <dl class="facts"
        ><template
          v-for="key in keys.filter(
            (key) =>
              event!.kind === 'operation' ||
              !['operation', 'resource_type', 'resource_id'].includes(key)
          )"
          :key="key"
          ><dt>{{ label(key) }}</dt
          ><dd :data-testid="key === 'resource_id' ? 'audit-resource-id' : undefined">{{
            formatDetailValue(event, key)
          }}</dd></template
        ></dl
      >
      <p class="audit-fact-title">{{ $t('pc.audit.request') }}</p>
      <div class="audit-code">
        <code>{{ event.method }} {{ event.path }}</code>
        <ElButton text size="small" :aria-label="$t('pc.audit.copyPath')" @click="copy(event.path)">
          <ArtSvgIcon icon="lucide:copy" />
        </ElButton>
      </div>
      <template v-if="auditOutcome(event) === 'failure'">
        <p class="audit-fact-title">{{ $t('pc.audit.errorInfo') }}</p>
        <div class="audit-code">{{ event.error_code || $t('pc.audit.requestFailed') }}</div>
      </template>
      <p class="audit-fact-title">{{ $t('pc.audit.trace_id') }}</p>
      <div class="audit-code" data-testid="audit-trace-id">
        <code>{{ event.trace_id || $t('pc.audit.noTrace') }}</code>
        <ElButton v-if="event.trace_id" text size="small" :aria-label="$t('pc.audit.copyTrace')" @click="copy(event.trace_id)">
          <ArtSvgIcon icon="lucide:copy" />
        </ElButton>
      </div>
      <p v-if="copyStatus" role="status">{{ copyStatus }}</p
      ><section v-if="event.kind === 'operation'"
        ><p class="muted">{{ $t('pc.audit.paramsHint') }}</p
        ><section
          v-for="key in ['request_params', 'response_params']"
          :key="key"
          :data-testid="key === 'request_params' ? 'audit-request-params' : 'audit-response-params'"
          :aria-label="
            $t(key === 'request_params' ? 'pc.audit.requestParams' : 'pc.audit.responseParams')
          "
          ><h4>{{
            $t(key === 'request_params' ? 'pc.audit.requestParams' : 'pc.audit.responseParams')
          }}</h4
          ><pre tabindex="0" class="audit-params">{{
            event[key] == null ? $t('pc.audit.noParams') : JSON.stringify(event[key], null, 2)
          }}</pre>
        </section></section
      ><h4>{{ $t('pc.audit.continue') }}</h4
      ><div class="investigation"
        ><ElButton
          :disabled="!event.user_id"
          size="small"
          @click="emit('related', 'user_id', String(event.user_id))"
          ><template #icon><ArtSvgIcon icon="lucide:user-round" /></template>
          {{ $t('pc.audit.sameActor') }}</ElButton
        ><ElButton size="small" @click="emit('related', 'path', event.path)">
          <template #icon><ArtSvgIcon icon="lucide:link" /></template>
          {{ $t('pc.audit.samePath') }}
        </ElButton
        ><ElButton size="small" @click="emit('related', 'ip', event.ip)">
          <template #icon><ArtSvgIcon icon="lucide:network" /></template>
          {{ $t('pc.audit.ip') }}
        </ElButton></div
      ></template
    ><ElEmpty v-else :image-size="50" :description="$t('pc.audit.selectRecord')"
  /></section>
</template>
<style scoped>
  .audit-detail {
    font-size: 13px;
    padding-bottom: 24px;
  }
  .audit-detail header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 16px;
  }
  .audit-detail h3,
  .audit-detail h4 {
    font-weight: 600;
  }
  .audit-detail h4 {
    margin: 18px 0 10px;
  }
  .muted,
  .facts dt {
    color: var(--el-text-color-secondary);
  }
  .muted {
    margin: 10px 0;
    font-size: 12px;
  }
  .facts {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 14px;
    margin: 20px 0;
  }
  .facts dd {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .audit-fact-title {
    margin: 12px 0 5px;
    color: var(--el-text-color-secondary);
  }
  .audit-code {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    background: var(--el-fill-color-light);
    border-radius: var(--el-border-radius-base);
    overflow-wrap: anywhere;
  }
  .audit-params {
    max-height: 260px;
    overflow: auto;
    padding: 14px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
    font: 12px/1.6 monospace;
  }
  .investigation {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .investigation .el-button + .el-button {
    margin-left: 0;
  }
</style>
