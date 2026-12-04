<script setup lang="ts">
  import { computed } from 'vue'
  import { $t } from '@/locales'
  import ManagementSwitch from './ManagementSwitch.vue'

  const props = withDefaults(
    defineProps<{
      columns: { key: string; title: string }[]
      fullscreen: boolean
      canRefresh?: boolean
      refreshLabel?: string
      loading?: boolean
      tableControls?: boolean
    }>(),
    { canRefresh: true, refreshLabel: '', loading: false, tableControls: true }
  )
  const tableSize = defineModel<'small' | 'default' | 'large'>('size', { required: true })
  const visibleColumns = defineModel<string[]>('visible', { required: true })
  const tableBordered = defineModel<boolean>('bordered', { required: true })
  const tableStriped = defineModel<boolean>('striped', { required: true })
  const tableSticky = defineModel<boolean>('sticky', { default: undefined })
  const emit = defineEmits<{ refresh: []; fullscreen: [] }>()

  const densities = ['small', 'default', 'large'] as const
  const densityLabels = {
    small: 'system.table.compact',
    default: 'system.table.default',
    large: 'system.table.loose'
  }
  const columnKeys = computed(() => props.columns.map((column) => column.key))
  const selectedCount = computed(
    () => columnKeys.value.filter((key) => visibleColumns.value.includes(key)).length
  )
  const allSelected = computed(
    () => columnKeys.value.length > 0 && selectedCount.value === columnKeys.value.length
  )

  function selectAllColumns(checked: boolean | number | string) {
    const otherColumns = visibleColumns.value.filter((key) => !columnKeys.value.includes(key))
    visibleColumns.value = checked === true ? [...otherColumns, ...columnKeys.value] : otherColumns
  }
</script>

<template>
  <div class="result-toolbar" data-testid="management-toolbar">
    <ElButton
      v-if="canRefresh"
      class="toolbar-button"
      size="small"
      :title="refreshLabel || $t('system.common.refresh')"
      :aria-label="refreshLabel || $t('system.common.refresh')"
      :aria-busy="loading"
      :disabled="loading"
      @click="emit('refresh')"
    >
      <ArtSvgIcon icon="lucide:refresh-cw" />
    </ElButton>
    <ElPopover v-if="tableControls" trigger="click" placement="bottom-end" :width="112">
      <template #reference>
        <ElButton
          class="toolbar-button"
          size="small"
          :title="$t('system.table.density')"
          :aria-label="$t('system.table.density')"
        >
          <ArtSvgIcon icon="lucide:rows-3" />
        </ElButton>
      </template>
      <div class="density-options">
        <ElButton
          v-for="density in densities"
          :key="density"
          :type="tableSize === density ? 'primary' : undefined"
          :text="tableSize !== density"
          :aria-pressed="tableSize === density"
          size="small"
          @click="tableSize = density"
        >
          {{ $t(densityLabels[density]) }}
        </ElButton>
      </div>
    </ElPopover>
    <ElButton
      class="toolbar-button"
      size="small"
      :title="$t(fullscreen ? 'pc.system.table.exitFullscreen' : 'system.table.fullscreen')"
      :aria-label="$t('system.table.fullscreen')"
      :aria-pressed="fullscreen"
      @click="emit('fullscreen')"
    >
      <ArtSvgIcon :icon="fullscreen ? 'lucide:minimize' : 'lucide:maximize'" />
    </ElButton>
    <ElPopover
      v-if="tableControls"
      trigger="click"
      placement="bottom-end"
      :title="$t('system.table.visibleColumns')"
      :width="220"
    >
      <template #reference>
        <ElButton
          class="toolbar-button"
          size="small"
          :title="$t('system.table.visibleColumns')"
          :aria-label="$t('pc.system.table.columns')"
        >
          <ArtSvgIcon icon="lucide:columns-3" />
        </ElButton>
      </template>
      <ElCheckbox
        :model-value="allSelected"
        :indeterminate="selectedCount > 0 && !allSelected"
        :disabled="!columnKeys.length"
        @change="selectAllColumns"
      >
        {{ $t('pc.system.common.selectAll') }}
      </ElCheckbox>
      <ElCheckboxGroup v-model="visibleColumns" class="column-picker">
        <ElCheckbox v-for="column in columns" :key="column.key" :value="column.key">
          {{ column.title }}
        </ElCheckbox>
      </ElCheckboxGroup>
      <slot name="column-options" />
    </ElPopover>
    <ElPopover
      v-if="tableControls"
      trigger="click"
      placement="bottom-end"
      :title="$t('system.table.style')"
      :width="192"
    >
      <template #reference>
        <ElButton
          class="toolbar-button"
          size="small"
          :title="$t('system.table.style')"
          :aria-label="$t('system.table.style')"
        >
          <ArtSvgIcon icon="lucide:settings-2" />
        </ElButton>
      </template>
      <div class="table-style-options">
        <span>{{ $t('system.table.bordered') }}</span>
        <ManagementSwitch v-model="tableBordered" :label="$t('system.table.bordered')" small />
        <span>{{ $t('system.table.striped') }}</span>
        <ManagementSwitch v-model="tableStriped" :label="$t('system.table.striped')" small />
        <template v-if="tableSticky !== undefined">
          <span>{{ $t('pc.system.table.sticky') }}</span>
          <ManagementSwitch v-model="tableSticky" :label="$t('pc.system.table.sticky')" small />
        </template>
      </div>
    </ElPopover>
  </div>
</template>

<style scoped>
  .result-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .toolbar-button {
    width: 32px;
    height: 24px;
    padding: 0;
    margin: 0;
    font-size: 14px;
  }

  .density-options,
  .column-picker {
    display: flex;
    flex-direction: column;
  }

  .density-options :deep(.el-button + .el-button) {
    margin: 0;
  }

  .table-style-options {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
    align-items: center;
  }
</style>
