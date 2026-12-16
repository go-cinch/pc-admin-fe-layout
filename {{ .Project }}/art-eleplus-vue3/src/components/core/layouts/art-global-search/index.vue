<!-- 全局搜索组件 -->
<template>
  <div class="layout-search">
    <ElDialog
      v-model="showSearchDialog"
      :aria-label="$t('gate.searchNavigation')"
      width="600"
      :lock-scroll="false"
      modal-class="search-modal"
      @close="closeSearchDialog"
    >
      <template #header>
        <ElInput
          v-model.trim="searchVal"
          :placeholder="$t('gate.searchNavigation')"
          :aria-label="$t('gate.searchNavigation')"
          @input="search"
          ref="searchInput"
          :prefix-icon="Search"
        />
      </template>
      <ElScrollbar max-height="370px" ref="searchResultScrollbar" always>
        <div class="result w-full" v-show="searchResult.length">
          <p class="search-section-title">{{ $t('search.resultsTitle') }}</p>
          <div
            class="box !mt-0 c-p text-base leading-none"
            v-for="(item, index) in searchResult"
            :key="item.path || item.meta.link || index"
          >
            <button
              type="button"
              data-testid="search-backend-result"
              class="search-row"
              :class="{ highlighted: highlightedIndex === index }"
              @click="searchGoPage(item)"
              @mouseenter="highlightOnHover(index)"
            >
              <ArtSvgIcon :icon="item.meta.icon || 'lucide:search'" aria-hidden="true" />
              <span
                ><span
                  v-for="(part, partIndex) in resultLabel(item)"
                  :key="partIndex"
                  :class="{ 'search-match': part.match }"
                  v-text="part.text"
              /></span>
            </button>
          </div>
        </div>

        <div v-if="!searchVal && historyResult.length > 0" class="history-result">
          <p class="search-section-title">{{ $t('search.historyTitle') }}</p>
          <div class="w-full">
            <div
              class="box search-row"
              v-for="(item, index) in historyResult"
              :key="item.path || item.meta.link || index"
              :class="{ highlighted: historyHIndex === index }"
              @mouseenter="highlightOnHoverHistory(index)"
            >
              <button
                type="button"
                data-testid="search-history-option"
                class="search-history-label"
                @click="searchGoPage(item)"
                ><span>{{ formatMenuTitle(item.meta.title) }}</span></button
              >
              <button
                type="button"
                :aria-label="$t('gate.removeSearch', { name: formatMenuTitle(item.meta.title) })"
                class="size-5 selected-icon select-none rounded-full text-g-500 flex-cc c-p"
                @click.stop="deleteHistory(index)"
              >
                <ArtSvgIcon icon="lucide:x" class="text-xs" />
              </button>
            </div>
          </div>
        </div>
        <p v-else-if="!searchResult.length" class="search-empty" role="status">
          {{ $t(searchVal ? 'search.noResults' : 'search.noHistory') }}
        </p>
      </ElScrollbar>

      <template #footer>
        <div class="dialog-footer box-border flex-c border-t-d pt-4.5 pb-1">
          <div class="flex-cc">
            <ArtSvgIcon icon="lucide:corner-down-left" class="keyboard" />
            <span class="mr-3.5 text-xs text-g-700">{{ $t('search.selectKeydown') }}</span>
          </div>
          <div class="flex-c">
            <ArtSvgIcon icon="lucide:arrow-up" class="keyboard" />
            <ArtSvgIcon icon="lucide:arrow-down" class="keyboard" />
            <span class="mr-3.5 text-xs text-g-700">{{ $t('search.switchKeydown') }}</span>
          </div>
          <div class="flex-c">
            <i class="keyboard !w-8 flex-cc"><p class="text-[10px] font-medium">ESC</p></i>
            <span class="mr-3.5 text-xs text-g-700">{{ $t('search.exitKeydown') }}</span>
          </div>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script lang="ts" setup>
  import { useUserStore } from '@/store/modules/user'
  import { shortcutEnabled } from '@/store/art-preferences'
  import { AppRouteRecord } from '@/types/router'
  import { Search } from '@element-plus/icons-vue'
  import { mittBus } from '@/utils/sys'
  import { useMenuStore } from '@/store/modules/menu'
  import { formatMenuTitle } from '@/utils/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { type InputInstance, type ScrollbarInstance } from 'element-plus'

  defineOptions({ name: 'ArtGlobalSearch' })

  const userStore = useUserStore()
  const { menuList } = storeToRefs(useMenuStore())

  const showSearchDialog = ref(false)
  const searchVal = ref('')
  const searchResult = ref<AppRouteRecord[]>([])
  const historyMaxLength = 10

  const { searchHistory: historyResult } = storeToRefs(userStore)

  const searchInput = ref<InputInstance>()
  const highlightedIndex = ref(0)
  const historyHIndex = ref(0)
  const searchResultScrollbar = ref<ScrollbarInstance>()
  const isKeyboardNavigating = ref(false) // 新增状态：是否正在使用键盘导航

  // 生命周期钩子
  onMounted(() => {
    mittBus.on('openSearchDialog', openSearchDialog)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    mittBus.off('openSearchDialog', openSearchDialog)
    document.removeEventListener('keydown', handleKeydown)
  })

  // 键盘快捷键处理
  const handleKeydown = (event: KeyboardEvent) => {
    if (userStore.isLock) return
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
    const isCommandKey = isMac ? event.metaKey : event.ctrlKey

    if (shortcutEnabled('global_search') && isCommandKey && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      openSearchDialog()
    }

    // 当搜索对话框打开时，处理方向键和回车键
    if (showSearchDialog.value) {
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        highlightPrevious()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        highlightNext()
      } else if (event.key === 'Enter' && event.target === searchInput.value?.input) {
        event.preventDefault()
        selectHighlighted()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        showSearchDialog.value = false
      }
    }
  }

  const focusInput = () => {
    setTimeout(() => {
      searchInput.value?.focus()
    }, 100)
  }

  // 搜索逻辑
  const search = (val: string) => {
    highlightedIndex.value = 0
    if (val) {
      searchResult.value = flattenAndFilterMenuItems(menuList.value, val)
    } else {
      searchResult.value = []
    }
  }

  const flattenAndFilterMenuItems = (items: AppRouteRecord[], val: string): AppRouteRecord[] => {
    const lowerVal = val.toLowerCase()
    const result: AppRouteRecord[] = []

    const flattenAndMatch = (item: AppRouteRecord) => {
      if (item.meta?.isHide) return

      const lowerItemTitle = formatMenuTitle(item.meta.title).toLowerCase()

      if (item.children && item.children.length > 0) {
        item.children.forEach(flattenAndMatch)
        return
      }

      if (
        lowerItemTitle.includes(lowerVal) &&
        ((item.path && item.path.trim()) || item.meta.link || item.meta.isIframe)
      ) {
        result.push({ ...item, children: undefined })
      }
    }

    items.forEach(flattenAndMatch)
    return result
  }

  // 高亮控制并实现滚动条跟随
  const highlightPrevious = () => {
    if (!(searchVal.value ? searchResult.value.length : historyResult.value.length)) return
    isKeyboardNavigating.value = true
    if (searchVal.value) {
      highlightedIndex.value =
        (highlightedIndex.value - 1 + searchResult.value.length) % searchResult.value.length
      scrollToHighlightedItem()
    } else {
      historyHIndex.value =
        (historyHIndex.value - 1 + historyResult.value.length) % historyResult.value.length
      scrollToHighlightedHistoryItem()
    }
    // 延迟重置键盘导航状态，防止立即被 hover 覆盖
    setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  const highlightNext = () => {
    if (!(searchVal.value ? searchResult.value.length : historyResult.value.length)) return
    isKeyboardNavigating.value = true
    if (searchVal.value) {
      highlightedIndex.value = (highlightedIndex.value + 1) % searchResult.value.length
      scrollToHighlightedItem()
    } else {
      historyHIndex.value = (historyHIndex.value + 1) % historyResult.value.length
      scrollToHighlightedHistoryItem()
    }
    setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  const scrollToHighlightedItem = () => {
    nextTick(() => {
      if (!searchResultScrollbar.value || !searchResult.value.length) return

      const scrollWrapper = searchResultScrollbar.value.wrapRef
      if (!scrollWrapper) return

      const highlightedElements = scrollWrapper.querySelectorAll('.result .box')
      if (!highlightedElements[highlightedIndex.value]) return

      const highlightedElement = highlightedElements[highlightedIndex.value] as HTMLElement
      const itemHeight = highlightedElement.offsetHeight
      const scrollTop = scrollWrapper.scrollTop
      const containerHeight = scrollWrapper.clientHeight
      const itemTop = highlightedElement.offsetTop
      const itemBottom = itemTop + itemHeight

      if (itemTop < scrollTop) {
        searchResultScrollbar.value.setScrollTop(itemTop)
      } else if (itemBottom > scrollTop + containerHeight) {
        searchResultScrollbar.value.setScrollTop(itemBottom - containerHeight)
      }
    })
  }

  const scrollToHighlightedHistoryItem = () => {
    nextTick(() => {
      if (!searchResultScrollbar.value || !historyResult.value.length) return

      const scrollWrapper = searchResultScrollbar.value.wrapRef
      if (!scrollWrapper) return

      const historyItems = scrollWrapper.querySelectorAll('.history-result .box')
      if (!historyItems[historyHIndex.value]) return

      const highlightedElement = historyItems[historyHIndex.value] as HTMLElement
      const itemHeight = highlightedElement.offsetHeight
      const scrollTop = scrollWrapper.scrollTop
      const containerHeight = scrollWrapper.clientHeight
      const itemTop = highlightedElement.offsetTop
      const itemBottom = itemTop + itemHeight

      if (itemTop < scrollTop) {
        searchResultScrollbar.value.setScrollTop(itemTop)
      } else if (itemBottom > scrollTop + containerHeight) {
        searchResultScrollbar.value.setScrollTop(itemBottom - containerHeight)
      }
    })
  }

  const selectHighlighted = () => {
    if (searchVal.value && searchResult.value.length) {
      searchGoPage(searchResult.value[highlightedIndex.value])
    } else if (!searchVal.value && historyResult.value.length) {
      searchGoPage(historyResult.value[historyHIndex.value])
    }
  }

  function resultLabel(item: AppRouteRecord) {
    const title = formatMenuTitle(item.meta.title)
    const query = searchVal.value.toLowerCase()
    const match = title.toLowerCase().indexOf(query)
    if (!query || match < 0) return [{ text: title, match: false }]
    return [
      { text: title.slice(0, match), match: false },
      { text: title.slice(match, match + query.length), match: true },
      { text: title.slice(match + query.length), match: false }
    ]
  }

  const searchGoPage = (item: AppRouteRecord) => {
    showSearchDialog.value = false
    addHistory(item)
    handleMenuJump(item)
    searchVal.value = ''
    searchResult.value = []
  }

  // 历史记录管理
  const updateHistory = () => {
    if (Array.isArray(historyResult.value)) {
      userStore.setSearchHistory(historyResult.value)
    }
  }

  const addHistory = (item: AppRouteRecord) => {
    const itemKey = item.path || String(item.meta.link || '')
    const hasItemIndex = historyResult.value.findIndex(
      (historyItem: AppRouteRecord) =>
        (historyItem.path || String(historyItem.meta.link || '')) === itemKey
    )

    if (hasItemIndex !== -1) {
      historyResult.value.splice(hasItemIndex, 1)
    } else if (historyResult.value.length >= historyMaxLength) {
      historyResult.value.pop()
    }

    const cleanedItem = { ...item, meta: { ...item.meta } }
    delete cleanedItem.children
    delete cleanedItem.meta.authList
    historyResult.value.unshift(cleanedItem)
    updateHistory()
  }

  const deleteHistory = (index: number) => {
    historyResult.value.splice(index, 1)
    historyHIndex.value = Math.min(historyHIndex.value, Math.max(historyResult.value.length - 1, 0))
    updateHistory()
  }

  // 对话框控制
  const openSearchDialog = () => {
    if (userStore.isLock) return
    showSearchDialog.value = true
    focusInput()
  }

  const closeSearchDialog = () => {
    searchVal.value = ''
    searchResult.value = []
    highlightedIndex.value = 0
    historyHIndex.value = 0
  }

  watch(
    () => userStore.isLock,
    (locked) => {
      if (locked) showSearchDialog.value = false
    }
  )

  // 修改 hover 高亮逻辑，只有在非键盘导航时才生效
  const highlightOnHover = (index: number) => {
    if (!isKeyboardNavigating.value && searchVal.value) {
      highlightedIndex.value = index
    }
  }

  const highlightOnHoverHistory = (index: number) => {
    if (!isKeyboardNavigating.value && !searchVal.value) {
      historyHIndex.value = index
    }
  }
</script>
<style lang="scss" scoped>
  .layout-search {
    :deep(.search-modal) {
      background-color: rgb(0 0 0 / 20%);
    }

    :deep(.el-dialog__body) {
      padding: 5px 0 0 !important;
    }

    :deep(.el-dialog__header) {
      margin: 0;
      padding: 0 38px 8px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }

    .el-input {
      :deep(.el-input__wrapper) {
        background: transparent;
        box-shadow: none;
      }

      :deep(.el-input__inner) {
        color: var(--art-gray-800) !important;
      }
    }
  }

  .dark .layout-search {
    :deep(.search-modal) {
      background-color: rgb(23 23 26 / 60%);
      backdrop-filter: none;
    }

    :deep(.el-dialog) {
      background-color: #252526;
    }
  }
</style>

<style scoped>
  @reference '@styles/core/tailwind.css';

  .search-section-title {
    margin: 4px 0;
    padding: 6px 12px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .search-row {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 39px;
    padding: 6px 12px;
    border-radius: var(--el-border-radius-base);
    color: var(--el-text-color-primary);
    font-size: 14px;
    text-align: start;
  }
  button.search-row {
    cursor: pointer;
  }
  .search-row > :deep(svg) {
    flex: none;
    width: 16px;
    height: 16px;
  }
  .search-row.highlighted {
    background: var(--el-fill-color-light);
  }
  .search-match {
    padding: 0 2px;
    border-radius: 3px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
    font-weight: 600;
  }
  .search-history-label {
    flex: 1;
    min-width: 0;
    text-align: start;
  }
  .search-history-label span {
    display: inline-block;
    max-width: 100%;
    padding: 2px 8px;
    overflow: hidden;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .keyboard {
    @apply mr-2 
    box-border
    h-5 
    w-5.5
    rounded
    border 
    border-g-400 
    px-1 
    text-g-500
    shadow-[0_2px_0_var(--default-border-dashed)] 
    last-of-type:mr-1.5;
  }

  .search-empty {
    padding: 20px 16px 24px;
    color: var(--el-text-color-secondary);
    font-size: 14px;
    text-align: center;
  }
</style>
