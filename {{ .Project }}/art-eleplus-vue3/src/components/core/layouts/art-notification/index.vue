<script setup lang="ts">
  import { usePermissions } from '@/composables/use-permissions'
  import { markMessageRead } from '@/utils/message-read-policy'
  import MessageTypeIcon from '@/components/common/MessageTypeIcon.vue'
  import { onBeforeUnmount, ref, watch, onMounted } from 'vue'
  import { useRoute } from 'vue-router'
  import InboxFeed from '@/views/msg/InboxFeed.vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessageBox } from 'element-plus'
  import { msgApi, msgChanged, type Msg } from '@/api/msg'
  import { formatDateTime } from '@/utils/msg-date-time'
  import { $t } from '@/locales'
  defineProps<{ anchor?: HTMLElement }>()
  const { hasButton } = usePermissions()
  const canControl = (control: string) => hasButton(`admin:btn:msg:inbox:${control}`, '/msg/inbox')
  const timezone = ref(
    localStorage.getItem('art-timezone') || new Intl.DateTimeFormat().resolvedOptions().timeZone
  )
  function updateTimezone(event: Event) {
    timezone.value = (event as CustomEvent<string>).detail
  }
  const open = defineModel<boolean>('value', { default: false })
  const { t: translate } = useI18n()
  const route = useRoute()
  const historyOpen = ref(false)
  const historyId = ref<number>()
  const historyTitle = ref<string>()
  watch(
    () => route.fullPath,
    () => {
      open.value = false
      historyOpen.value = false
    }
  )
  const rows = ref<Msg[]>([]),
    loading = ref(false),
    error = ref(''),
    busy = ref(false)
  function history(row?: Msg) {
    historyId.value = row?.id
    historyTitle.value = row?.title
    open.value = false
    historyOpen.value = true
  }
  let generation = 0
  async function load() {
    if (!open.value || document.hidden) return
    const current = ++generation
    loading.value = true
    error.value = ''
    try {
      const result = await msgApi.list(false, { p: 1, s: 5 })
      if (current === generation) rows.value = result.items
    } catch (e) {
      if (current === generation) error.value = (e as Error).message
    } finally {
      if (current === generation) loading.value = false
    }
  }
  async function ask(title: string) {
    try {
      await ElMessageBox.confirm(title, $t('msg.confirm'), {
        confirmButtonText: $t('msg.confirm'),
        cancelButtonText: $t('msg.cancel')
      })
      return true
    } catch {
      return false
    }
  }
  async function mark(row: Msg) {
    if (busy.value || !canControl('mark-read')) return
    busy.value = true
    try {
      if (!(await markMessageRead(row, () => canControl('mark-read'), msgApi.read))) return
      msgChanged()
      await load()
    } finally {
      busy.value = false
    }
  }
  async function remove(row: Msg) {
    if (
      busy.value ||
      !canControl('delete') ||
      !(await ask($t('msg.deleteConfirm'))) ||
      !canControl('delete')
    )
      return
    busy.value = true
    try {
      await msgApi.remove(row.id, false)
      msgChanged()
      await load()
    } finally {
      busy.value = false
    }
  }
  async function clearPreview() {
    const ids = rows.value.map((row) => row.id)
    if (
      busy.value ||
      !canControl('delete-selected') ||
      !ids.length ||
      !(await ask(translate('msg.clearPreviewConfirm', { count: ids.length }))) ||
      !canControl('delete-selected')
    )
      return
    busy.value = true
    try {
      for (const id of ids) {
        if (!canControl('delete-selected')) break
        await msgApi.remove(id, false)
      }
    } finally {
      busy.value = false
      msgChanged()
      await load()
    }
  }
  async function readAll() {
    if (busy.value || !canControl('read-all')) return
    busy.value = true
    try {
      await msgApi.readAll()
      msgChanged()
      await load()
    } finally {
      busy.value = false
    }
  }
  watch(open, (v) => {
    if (v) void load()
    else generation++
  })
  let timer: ReturnType<typeof setInterval>
  onMounted(() => {
    window.addEventListener('art-timezone-change', updateTimezone)
    timer = setInterval(load, 30000)
    window.addEventListener('cinch-msg-changed', load)
  })
  onBeforeUnmount(() => {
    generation++
    window.removeEventListener('art-timezone-change', updateTimezone)
    clearInterval(timer)
    window.removeEventListener('cinch-msg-changed', load)
  })
</script>
<template>
  <ElPopover
    :visible="open"
    role="dialog"
    virtual-triggering
    :virtual-ref="anchor"
    placement="bottom-end"
    :offset="8"
    :show-arrow="false"
    width="max-content"
    :popper-style="{
      padding: 0,
      minWidth: 'min(18rem, calc(100vw - 1.5rem))',
      maxWidth: 'min(25rem, calc(100vw - 1.5rem))'
    }"
  >
    <section
      class="art-notification-panel"
      data-testid="notification-preview"
      role="region"
      :aria-busy="loading"
      :aria-label="$t('msg.notifications')"
      @click.stop
    >
      <header class="notification-heading"
        ><h2>{{ $t('msg.notifications') }}</h2
        ><ElButton
          text
          circle
          :disabled="busy || loading || !rows.length"
          v-if="canControl('read-all')"
          :aria-label="$t('msg.readAll')"
          :title="$t('msg.readAll')"
          @click="readAll"
          ><ArtSvgIcon icon="lucide:mail-check" /></ElButton
      ></header>
      <ElAlert v-if="error" :title="error" type="error" />
      <div v-skeleton="loading && rows.length > 0" class="notification-scroll"
        ><ul v-if="loading && !rows.length" class="notification-skeleton-list" aria-busy="true"
          ><li v-for="item in 4" :key="item" class="notification-row">
            <ElSkeleton animated style="display: contents">
              <template #template>
                <ElSkeletonItem variant="circle" style="width: 36px; height: 36px" />
                <div class="notification-copy">
                  <ElSkeletonItem variant="text" style="width: 68%; height: 14px" />
                  <ElSkeletonItem variant="text" style="width: 92%; height: 12px" />
                  <ElSkeletonItem variant="text" style="width: 44%; height: 11px" />
                </div>
                <ElSkeletonItem variant="circle" style="width: 24px; height: 24px" />
              </template>
            </ElSkeleton>
          </li></ul
        ><ul v-else-if="rows.length"
          ><li
            v-for="row in rows"
            :key="row.id"
            class="notification-row"
            :aria-busy="busy || loading"
          >
            <div data-testid="notification-avatar"><MessageTypeIcon :type="row.type" /></div>
            <button
              type="button"
              class="notification-copy"
              :aria-label="row.title"
              :disabled="busy || loading"
              @click="history(row)"
              ><span class="notification-title" data-testid="notification-title">{{
                row.title
              }}</span
              ><span class="notification-message" data-testid="notification-content">{{
                row.summary ?? row.content
              }}</span
              ><time class="notification-date">{{
                formatDateTime(row.published_at, timezone)
              }}</time></button
            >
            <ElButton
              text
              circle
              v-if="row.read_at ? canControl('delete') : canControl('mark-read')"
              :type="row.read_at ? 'danger' : undefined"
              :disabled="busy || loading"
              :aria-label="$t(row.read_at ? 'msg.delete' : 'msg.markRead')"
              :title="$t(row.read_at ? 'msg.delete' : 'msg.markRead')"
              @click="row.read_at ? remove(row) : mark(row)"
              ><ArtSvgIcon :icon="row.read_at ? 'lucide:circle-x' : 'lucide:circle-check'"
            /></ElButton> </li></ul
        ><div v-else class="notification-empty">{{ $t('msg.empty') }}</div></div
      >
      <footer class="notification-footer"
        ><ElButton
          v-if="canControl('delete-selected')"
          text
          :disabled="busy || loading || !rows.length"
          @click="clearPreview"
          >{{ $t('msg.clear') }}</ElButton
        ><ElButton type="primary" size="small" @click="history()">{{
          $t('msg.viewAll')
        }}</ElButton></footer
      >
    </section>
  </ElPopover>
  <ElDrawer
    v-model="historyOpen"
    :title="$t('msg.history')"
    size="min(640px,100vw)"
    :with-header="false"
  >
    <InboxFeed
      v-if="historyOpen"
      v-model:message-id="historyId"
      :message-title="historyTitle"
      @close="historyOpen = false"
    />
  </ElDrawer>
</template>
<style scoped>
  .art-notification-panel {
    color: var(--el-text-color-primary);
  }
  .notification-heading,
  .notification-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 16px;
  }
  .notification-heading h2 {
    font-size: 14px;
    font-weight: 500;
    margin: 0;
  }
  .notification-footer {
    border-top: 1px solid var(--el-border-color);
  }
  .notification-scroll {
    max-height: 360px;
    overflow-y: auto;
  }
  .notification-row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-top: 1px solid var(--el-border-color);
  }
  .notification-row:hover {
    background: var(--el-fill-color-light);
  }
  .notification-row > [data-testid='notification-avatar'] {
    align-self: start;
  }
  .notification-avatar {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
    font-size: 14px;
    font-weight: 500;
  }
  .notification-copy {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 4px;
    text-align: start;
  }
  .notification-title,
  .notification-message,
  .notification-date {
    display: block;
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 20px;
  }
  .notification-title {
    font-size: 14px;
    font-weight: 600;
  }
  .notification-message,
  .notification-date {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .notification-empty {
    display: flex;
    min-height: 144px;
    align-items: center;
    justify-content: center;
    padding: 16px;
    color: var(--el-text-color-secondary);
  }
</style>
