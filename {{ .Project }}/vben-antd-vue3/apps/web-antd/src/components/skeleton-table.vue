<script setup lang="ts">
import type { TableProps } from 'ant-design-vue';

import { computed, ref } from 'vue';

import { Table } from 'ant-design-vue';

import { vSkeleton } from '#/directives/skeleton';
import { scrollPaginationToTop } from '#/utils/scroll-to-top';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  loading?: boolean;
  dataSource?: TableProps['dataSource'];
  pagination?: TableProps['pagination'];
  scroll?: TableProps['scroll'];
}>();
const tableRef = ref<InstanceType<typeof Table>>();
const initial = computed(() => props.loading && !props.dataSource?.length);
const placeholderRows = computed(() =>
  Array.from(
    { length: (props.pagination && props.pagination.pageSize) || 10 },
    (_, index) => ({ id: `skeleton-${index}` }),
  ),
);
const normalizedPagination = computed<TableProps['pagination']>(() => {
  if (!props.pagination) return props.pagination;
  const { onChange, ...rest } = props.pagination;
  return {
    showSizeChanger: true,
    ...rest,
    size: 'default',
    onChange(page, pageSize) {
      onChange?.(page, pageSize);
      const tableEl = tableRef.value?.$el as HTMLElement | undefined;
      scrollPaginationToTop(
        tableEl,
        tableEl?.querySelector<HTMLElement>('.ant-table-body'),
      );
    },
  };
});
</script>

<template>
  <Table
    ref="tableRef"
    v-bind="$attrs"
    v-skeleton="{
      loading: !!loading,
      targets: '.ant-table-tbody > tr:not(.ant-table-measure-row) > td',
    }"
    class="skeleton-table"
    :data-source="initial ? placeholderRows : dataSource"
    :loading="false"
    :pagination="normalizedPagination"
    :scroll="{ ...scroll, y: scroll?.y ?? 'clamp(392px, 54.5vh, 588px)' }"
  >
    <template v-for="(_, name) in $slots" :key="name" #[name]="scope">
      <slot :name="name" v-bind="scope || {}"></slot>
    </template>
    <template #bodyCell="scope">
      <span v-if="initial" class="skeleton-table-placeholder" aria-hidden="true"
        >&nbsp;</span
      >
      <slot v-else name="bodyCell" v-bind="scope">{{ scope.text }}</slot>
    </template>
  </Table>
</template>

<style scoped>
/* Keep the result viewport and pagination in the same position for initial
   requests, refreshes, empty results and pages with fewer records. */
.skeleton-table :deep(.ant-table-container) {
  border-bottom: 1px solid hsl(var(--border));
}

.skeleton-table :deep(.ant-table-body) {
  /* stylelint-disable-next-line declaration-property-value-no-unknown -- Vue SFC CSS binding. */
  height: v-bind("scroll?.y ?? 'clamp(392px, 54.5vh, 588px)'");
  overflow-y: auto !important;
  scrollbar-gutter: stable;
}

.skeleton-table :deep(.ant-spin-container) {
  padding-bottom: 64px;
}

.skeleton-table :deep(.ant-table-pagination) {
  position: absolute;
  right: 0;
  bottom: 0;
  margin-block: 16px;
}

.skeleton-table-placeholder {
  display: inline-block;
  height: 24px;
}
</style>
