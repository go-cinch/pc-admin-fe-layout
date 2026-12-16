<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue'
  import { $t } from '@/locales'
  import { getGroupMembers } from '@/utils/admin/service'
  import type { AdminRecord } from '@/utils/admin/model'
  import { scrollPaginationToTop } from '@/utils/ui/scroll-to-top'
  const props = withDefaults(
    defineProps<{ id: number; removed?: number[]; editable?: boolean; hideHeading?: boolean }>(),
    { removed: () => [], editable: false }
  )
  const emit = defineEmits<{ remove: [AdminRecord] }>()
  const sectionRef = ref<HTMLElement>()
  const rowsRef = ref<HTMLElement>()
  const page = ref(1),
    pageSize = ref(20),
    query = ref(''),
    rows = ref<AdminRecord[]>([]),
    total = ref(0),
    loading = ref(false),
    error = ref(false),
    retry = ref(0)
  let generation = 0,
    timer: ReturnType<typeof setTimeout>
  function handlePaginationChange() {
    scrollPaginationToTop(sectionRef.value, rowsRef.value)
  }
  watch(
    () => [props.id, page.value, pageSize.value, query.value, retry.value],
    () => {
      const run = ++generation
      clearTimeout(timer)
      loading.value = true
      error.value = false
      timer = setTimeout(async () => {
        try {
          const result = await getGroupMembers(props.id, {
            p: page.value,
            s: pageSize.value,
            q: query.value.trim()
          })
          if (run === generation) {
            rows.value = result.items
            total.value = result.t
          }
        } catch {
          if (run === generation) error.value = true
        } finally {
          if (run === generation) loading.value = false
        }
      }, 200)
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    generation++
    clearTimeout(timer)
  })
</script>
<template>
  <section ref="sectionRef" class="member-list" data-testid="group-members">
    <header>
      <strong v-if="!hideHeading">{{ $t('system.fields.members') }}</strong>
      <span>{{ $t('pc.system-members.count', { count: total }) }}</span>
    </header>
    <ElInput
      v-model="query"
      :aria-label="$t('pc.system-editor.searchMember')"
      :placeholder="$t('pc.system-editor.searchMember')"
      clearable
      @input="page = 1"
    >
      <template #prefix><ArtSvgIcon icon="lucide:search" /></template>
    </ElInput>
    <ElAlert v-if="error" :title="$t('pc.system-cards.loadError')" type="error" :closable="false"
      ><ElButton @click="retry++">{{ $t('pc.system-cards.retry') }}</ElButton></ElAlert
    ><div
      ref="rowsRef"
      v-skeleton="loading && rows.length > 0"
      class="member-rows"
      :aria-busy="loading"
    >
      <template v-if="loading && !rows.length">
        <div v-for="idx in 5" :key="idx" class="member-row" aria-hidden="true">
          <ElSkeleton animated style="display: contents">
            <template #template>
              <ElSkeletonItem variant="circle" style="width: 32px; height: 32px; flex: none" />
              <div class="member-identity">
                <ElSkeletonItem variant="text" style="width: 46%; height: 14px" />
                <ElSkeletonItem variant="text" style="width: 30%; height: 11px" />
              </div>
              <ElSkeletonItem
                v-if="editable"
                variant="rect"
                style="width: 56px; height: 24px; border-radius: 4px; flex: none"
              />
            </template>
          </ElSkeleton>
        </div>
      </template>
      <template v-else>
        <article v-for="member in rows" :key="member.id" class="member-row">
          <ElAvatar :size="32" aria-hidden="true">
            {{ [...String(member.username ?? '')][0]?.toUpperCase() || '?' }}
          </ElAvatar>
          <div class="member-identity" :class="{ removed: removed.includes(member.id) }">
            <strong>{{ member.username }}</strong>
            <small v-if="member.code">{{ member.code }}</small>
          </div>
          <ElButton
            v-if="editable"
            size="small"
            :disabled="loading"
            :aria-label="
              $t(
                removed.includes(member.id) ? 'pc.system-editor.undo' : 'pc.system-editor.removeItem',
                { name: String(member.username) }
              )
            "
            @click="emit('remove', member)"
          >
            {{
              $t(removed.includes(member.id) ? 'pc.system-editor.undo' : 'pc.system-members.remove')
            }}
          </ElButton>
        </article>
        <p v-if="!loading && !error && !rows.length" class="member-empty">
          {{ $t(query ? 'pc.system-editor.noMatches' : 'pc.system-cards.noMembers') }}
        </p>
      </template></div
    ><ElPagination
      v-if="total > 0"
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-sizes="[10, 20, 50, 100]"
      layout="total, sizes, prev, pager, next"
      size="small"
      @change="handlePaginationChange"
  /></section>
</template>
<style scoped>
  .member-list {
    display: grid;
    gap: 12px;
  }
  .member-list header {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .member-list header span,
  .member-empty {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .member-rows {
    max-height: 360px;
    min-height: 54px;
    overflow: auto;
  }
  .member-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .member-identity {
    display: grid;
    flex: 1;
    min-width: 0;
    gap: 3px;
    overflow-wrap: anywhere;
  }
  .member-identity small {
    color: var(--el-text-color-secondary);
  }
  .member-row .el-avatar {
    flex: none;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
  .removed {
    text-decoration: line-through;
    opacity: 0.5;
  }
</style>
