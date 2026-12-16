<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useLocale } from 'element-plus'
  import { scrollPaginationToTop } from '@/utils/ui/scroll-to-top'

  const props = defineProps<{ total: number }>()
  const page = defineModel<number>('page', { required: true })
  const size = defineModel<number>('size', { required: true })
  const emit = defineEmits<{ change: [] }>()
  const hostRef = ref<HTMLElement>()
  function handleChange() {
    scrollPaginationToTop(hostRef.value)
    emit('change')
  }

  const { locale: elementLocale, t } = useLocale()
  const paginationLocale = computed(() => {
    const locale = elementLocale.value
    const pagination = locale.el.pagination
    return {
      ...locale,
      el: {
        ...locale.el,
        pagination: {
          ...(typeof pagination === 'object' ? pagination : {}),
          pagesize: locale.name === 'zh-cn' ? ' 条/页' : ' / page'
        }
      }
    }
  })

  type PageControl = number | 'previous' | 'next'
  const pageCount = computed(() => Math.max(1, Math.ceil(props.total / size.value)))
  const visiblePages = computed<PageControl[]>(() => {
    const last = pageCount.value
    if (last <= 7) return Array.from({ length: last }, (_, index) => index + 1)
    const start = Math.min(Math.max(2, page.value - 2), last - 5)
    const end = start + 4
    const items: PageControl[] = [1]
    if (start > 2) items.push('previous')
    items.push(...Array.from({ length: 5 }, (_, index) => start + index))
    if (end < last - 1) items.push('next')
    return [...items, last]
  })

  function pageLabel(item: PageControl) {
    if (typeof item === 'number') return t('el.pagination.currentPage', { pager: item })
    return t(item === 'previous' ? 'el.pagination.prevPages' : 'el.pagination.nextPages', { pager: 5 })
  }

  function selectPage(item: PageControl) {
    if (typeof item === 'number') {
      page.value = item
      return
    }
    const next = page.value + (item === 'previous' ? -5 : 5)
    page.value = Math.min(Math.max(1, next), pageCount.value)
  }
</script>

<template>
  <div ref="hostRef">
    <ElConfigProvider :locale="paginationLocale">
      <ElPagination
        v-model:current-page="page"
        v-model:page-size="size"
        :total="total"
        :page-sizes="[10, 20, 50, 100, 200]"
        layout="total, ->, prev, slot, next, sizes"
        @size-change="page = 1"
        @change="handleChange"
      >
      <div class="audit-page-buttons">
        <button
          v-for="item in visiblePages"
          :key="item"
          type="button"
          :title="typeof item === 'number' ? String(item) : pageLabel(item)"
          :aria-label="pageLabel(item)"
          :aria-current="item === page ? 'page' : undefined"
          @click="selectPage(item)"
        >
          {{ typeof item === 'number' ? item : '…' }}
        </button>
      </div>
      </ElPagination>
    </ElConfigProvider>
  </div>
</template>

<style scoped>
  .audit-page-buttons {
    display: flex;
    align-items: center;
    gap: var(--el-pagination-item-gap);
  }
  .audit-page-buttons button {
    min-width: var(--el-pagination-button-width);
    height: var(--el-pagination-button-height);
    padding-inline: 4px;
    border-radius: var(--el-pagination-border-radius);
    background: var(--el-pagination-button-bg-color);
    color: var(--el-pagination-button-color);
    font-size: var(--el-pagination-font-size);
    cursor: pointer;
  }
  .audit-page-buttons button:hover,
  .audit-page-buttons button[aria-current='page'] {
    color: var(--el-pagination-hover-color);
  }
  .audit-page-buttons button[aria-current='page'] {
    font-weight: 600;
  }
</style>
