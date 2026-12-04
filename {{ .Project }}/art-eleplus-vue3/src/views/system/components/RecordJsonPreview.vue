<script setup lang="ts">
  import { computed } from 'vue'
  import { $t } from '@/locales'

  const props = defineProps<{ value: unknown; compact?: boolean }>()
  const type = computed(() => {
    const value = props.value
    return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  })
  const structure = computed(() => {
    const value = props.value
    if (Array.isArray(value)) return $t('pc.system-cards.items', { count: value.length })
    if (typeof value === 'object' && value !== null) {
      return $t('pc.system-cards.fields', { count: Object.keys(value).length })
    }
    if (typeof value === 'string') {
      return $t('pc.system-cards.characters', { count: [...value].length })
    }
    return $t('pc.system-cards.scalar')
  })
</script>

<template>
  <div class="record-structure">
    <ElTag size="small">{{ $t('pc.system-cards.types.' + type) }}</ElTag>
    <span>{{ structure }}</span>
  </div>
  <pre
    class="record-json"
    :class="{ 'record-json-compact': compact }"
    :aria-label="$t('system.fields.dictionaryValue')"
    tabindex="0"
    >{{ JSON.stringify(value, null, 2) ?? 'null' }}</pre
  >
</template>

<style scoped>
  .record-structure {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .record-json {
    max-height: 360px;
    padding: 14px;
    margin: 0;
    overflow: auto;
    font:
      12px/1.65 ui-monospace,
      monospace;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .record-json-compact {
    height: 130px;
    padding: 12px;
  }
</style>
