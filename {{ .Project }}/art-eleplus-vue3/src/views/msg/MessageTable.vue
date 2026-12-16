<script setup lang="ts">
  import axios from 'axios'
  import { publishInput, type MessageDraft } from './publish-input'
  import { visitMessages } from '@/utils/message-attention'

  import type { Msg, MsgUser } from '@/api/msg'

  import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'

  import { useUserStore } from '@/store/modules/user'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { TableInstance } from 'element-plus'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { formatDateTime as formatInstant, parseDateTime } from '@/utils/msg-date-time'
  import { msgApi, msgChanged } from '@/api/msg'
  import { loadOptions, publicOptions } from '@/api/onboarding'
  import { scrollPaginationToTop } from '@/utils/ui/scroll-to-top'
  import { markMessageRead } from '@/utils/message-read-policy'
  import { usePermissions } from '@/composables/use-permissions'
  import { $t } from '@/locales'
  import ResultToolbar from '../system/components/ResultToolbar.vue'
  import { useDefaultPageSize } from '@/utils/admin/preferences'
  import AssociationEditor from '../system/components/AssociationEditor.vue'
  import SentSummary from './SentSummary.vue'
  import SentWorkspace from './SentWorkspace.vue'

  const timezone = ref(
    localStorage.getItem('art-timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone
  )
  function getCurrentTimezone() {
    return timezone.value
  }
  function updateTimezone(event: Event) {
    timezone.value = (event as CustomEvent<string>).detail
  }
  function formatDateTime(value: number) {
    return formatInstant(value, getCurrentTimezone())
  }
  function pickerValue(value: number) {
    return new Date(formatDateTime(value).replace(' ', 'T'))
  }
  function pickerChanged(value: Date | null) {
    form.value.expired_at = value
      ? parseDateTime(formatInstant(value.valueOf()), getCurrentTimezone())
      : null
  }
  const user = useUserStore()
  const props = withDefaults(defineProps<{ sent?: boolean; embedded?: boolean }>(), {
    sent: false,
    embedded: false
  })
  const emit = defineEmits<{ close: [] }>()
  const active = ref(true)
  const sent = computed(() => props.sent)

  const { hasPage, hasButton } = usePermissions()
  const canControl = (control: string) =>
    hasButton(
      `admin:btn:${sent.value ? 'system:msg' : 'msg:inbox'}:${control}`,
      sent.value ? '/system/msg' : '/msg/inbox'
    )
  const canRead = computed(() => hasPage(sent.value ? '/system/msg' : '/msg/inbox'))
  const canSend = computed(() => sent.value && canControl('send'))
  const canDelete = computed(() => canControl('delete'))
  const selectionVisible = ref(true)
  const table = ref<TableInstance>()
  const checkedRows = ref<Msg[]>([])
  const checkedVisible = computed(() =>
    checkedRows.value.filter((row) => rows.value.some((item) => item.id === row.id))
  )
  watch(selectionVisible, (visible) => {
    if (visible) return
    table.value?.clearSelection()
    checkedRows.value = []
  })
  const page = ref(1)
  const rows = ref<Msg[]>([])
  const msgSkeletonRows = computed(() =>
    Array.from({ length: Math.min(size.value || 10, 8) }, (_, index) => ({
      __skeleton: true,
      id: -(index + 1)
    }))
  )
  function isSkeletonRow(row: any): boolean {
    return Boolean(row?.__skeleton)
  }
  const defaultPageSize = useDefaultPageSize()
  const size = ref(defaultPageSize.value)
  watch(defaultPageSize, (value) => {
    size.value = value
    page.value = 1
  })
  const total = ref(0)
  const busy = ref(false)
  const error = ref(false)
  const loading = ref(false)
  const keyword = ref(''),
    query = ref(''),
    scope = ref(''),
    sentView = ref('split'),
    summaryRevision = ref(0),
    previewId = ref<number>(),
    publishedPreviewId = ref<number>(),
    preview = ref<Msg>(),
    previewLoading = ref(false),
    previewError = ref(false)
  const sentViewOptions = computed(() => [
    { value: 'split', label: $t('pc.msg.splitView'), icon: 'lucide:panel-left' },
    { value: 'table', label: $t('pc.msg.tableView'), icon: 'lucide:table-2' }
  ])
  let searchTimer: ReturnType<typeof setTimeout>,
    previewRun = 0
  const suggestions = ref<string[]>([])
  let suggestionRun = 0
  function suggestKeyword(value: string, callback: (items: Array<{ value: string }>) => void) {
    const run = ++suggestionRun
    suggestions.value = []
    if (!value.trim()) {
      callback([])
      return
    }
    void msgApi
      .list(true, { q: value.trim(), f: 'title', p: 1, s: 8 })
      .then((result) => {
        if (!active.value || run !== suggestionRun || keyword.value.trim() !== value.trim()) return
        suggestions.value = [...new Set(result.items.map((row) => row.title))]
        callback(suggestions.value.map((value) => ({ value })))
      })
      .catch(() => {
        if (active.value && run === suggestionRun) callback([])
      })
  }
  function applyKeyword() {
    clearTimeout(searchTimer)
    publishedPreviewId.value = undefined
    query.value = keyword.value.trim()
    search()
  }
  function scheduleKeyword() {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(applyKeyword, 300)
  }
  async function selectPreview(row: Msg) {
    const run = ++previewRun
    previewId.value = row.id
    preview.value = row
    previewLoading.value = true
    previewError.value = false
    try {
      const detail = await msgApi.get(row.id, true)
      if (run === previewRun && active.value) preview.value = detail
    } catch {
      if (run === previewRun) previewError.value = true
    } finally {
      if (run === previewRun) previewLoading.value = false
    }
  }
  function selectPublishedRow(row: Msg) {
    publishedPreviewId.value = undefined
    void selectPreview(row)
  }
  const regionRef = ref<HTMLElement>()
  function changePage(value: number) {
    publishedPreviewId.value = undefined
    page.value = value
    scrollPaginationToTop(
      regionRef.value,
      (table.value?.$el?.querySelector?.('.el-scrollbar__wrap') as HTMLElement | null) ??
        regionRef.value?.querySelector<HTMLElement>('.sent-list')
    )
  }
  const status = ref('')
  const type = ref('')
  const detailLoading = ref(false)
  const detailOpen = ref(false)
  const selected = ref<Msg>()
  const attempted = ref(false)
  const compose = ref(false)
  const sendError = ref('')
  const form = ref<MessageDraft>({
    title: '',
    content: '',
    type: 'notice',
    scope: '',
    recipient_ids: [],
    expired_at: null
  })
  const userLoading = ref(false)
  const users = ref<MsgUser[]>([])
  const density = ref<'large' | 'default' | 'small'>('default')
  const bordered = ref(true)
  const striped = ref(true)
  const sticky = ref(true)
  const visible = ref(['type', 'scope', 'published_at'])
  const listFields = computed(() =>
    [
      ...new Set([
        'id',
        'title',
        ...visible.value,
        ...(sent.value ? ['expired_at'] : ['read_at']),
        ...(sent.value && sentView.value === 'split' ? ['summary'] : [])
      ])
    ].join(',')
  )
  const isFullscreen = ref(false)
  let detailGeneration = 0
  let generation = 0
  let userGeneration = 0
  let userTimer: ReturnType<typeof setTimeout>
  const pendingSends = reactive(new Map<string, string>())
  const rejectedRecipients = ref('')
  const signature = computed(() => JSON.stringify(publishInput(form.value)))
  const awaitingReceipt = computed(() => pendingSends.has(signature.value))
  const sendLabel = computed(() =>
    awaitingReceipt.value ? 'confirmSend' : pendingSends.size ? 'sendAsNew' : 'send'
  )
  const recipientsRejected = computed(
    () =>
      form.value.scope === 'targeted' &&
      !!rejectedRecipients.value &&
      form.value.recipient_ids?.join(',') === rejectedRecipients.value
  )
  const DAY_MS = 24 * 60 * 60 * 1000
  const broadcastExpiryDays = computed(() => {
    const days = publicOptions.value?.msg_broadcast_expiry_days
    return typeof days === 'number' && Number.isInteger(days) && days > 0 ? days : 90
  })
  const expiryPlaceholder = computed(() =>
    form.value.scope === 'all'
      ? $t('msg.broadcastExpiryPlaceholder', { days: broadcastExpiryDays.value })
      : $t('msg.noExpiry')
  )
  function numberRange(start: number, end: number) {
    const result: number[] = []
    for (let i = start; i < end; i++) result.push(i)
    return result
  }
  function sameDay(a: Date, b: Date) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    )
  }
  function startOfDay(d: Date) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  function disabledExpiryDate(date: Date) {
    const now = Date.now()
    const min = pickerValue(now)
    if (startOfDay(date) < startOfDay(min)) return true
    if (form.value.scope !== 'all') return false
    const max = pickerValue(now + broadcastExpiryDays.value * DAY_MS)
    return startOfDay(date) > startOfDay(max)
  }
  function selectedWallDate(now: number) {
    return form.value.expired_at ? pickerValue(form.value.expired_at) : pickerValue(now)
  }
  function disabledExpiryHours() {
    const now = Date.now()
    const current = selectedWallDate(now)
    const min = pickerValue(now)
    const hours = new Set<number>()
    if (sameDay(current, min)) {
      for (const h of numberRange(0, min.getHours())) hours.add(h)
    }
    if (form.value.scope === 'all') {
      const max = pickerValue(now + broadcastExpiryDays.value * DAY_MS)
      if (sameDay(current, max)) {
        for (const h of numberRange(max.getHours() + 1, 24)) hours.add(h)
      }
    }
    return [...hours]
  }
  function disabledExpiryMinutes(hour: number) {
    const now = Date.now()
    const current = selectedWallDate(now)
    const min = pickerValue(now)
    const minutes = new Set<number>()
    if (sameDay(current, min) && hour === min.getHours()) {
      for (const m of numberRange(0, min.getMinutes())) minutes.add(m)
    }
    if (form.value.scope === 'all') {
      const max = pickerValue(now + broadcastExpiryDays.value * DAY_MS)
      if (sameDay(current, max) && hour === max.getHours()) {
        for (const m of numberRange(max.getMinutes() + 1, 60)) minutes.add(m)
      }
    }
    return [...minutes]
  }
  function disabledExpirySeconds(hour: number, minute: number) {
    const now = Date.now()
    const current = selectedWallDate(now)
    const min = pickerValue(now)
    const seconds = new Set<number>()
    if (sameDay(current, min) && hour === min.getHours() && minute === min.getMinutes()) {
      for (const s of numberRange(0, min.getSeconds() + 1)) seconds.add(s)
    }
    if (form.value.scope === 'all') {
      const max = pickerValue(now + broadcastExpiryDays.value * DAY_MS)
      if (sameDay(current, max) && hour === max.getHours() && minute === max.getMinutes()) {
        for (const s of numberRange(max.getSeconds() + 1, 60)) seconds.add(s)
      }
    }
    return [...seconds]
  }
  function expiryIssue() {
    if (awaitingReceipt.value || form.value.expired_at === null) return ''
    const now = Date.now()
    const max = form.value.scope === 'all' ? now + broadcastExpiryDays.value * DAY_MS : undefined
    if (
      !Number.isFinite(form.value.expired_at) ||
      form.value.expired_at <= now ||
      (max !== undefined && form.value.expired_at > max)
    ) {
      return form.value.scope === 'all'
        ? $t('msg.broadcastExpiryError', { days: broadcastExpiryDays.value })
        : $t('msg.expiryError')
    }
    return ''
  }
  const issues = computed(() => ({
    scope: form.value.scope ? '' : $t('msg.scopeError'),
    title:
      !form.value.title.trim() || [...form.value.title.trim()].length > 200
        ? $t('msg.titleError')
        : '',
    content:
      !form.value.content.trim() || [...form.value.content.trim()].length > 20000
        ? $t('msg.contentError')
        : '',
    recipients:
      form.value.scope === 'targeted' &&
      (!form.value.recipient_ids?.length || form.value.recipient_ids.length > 1000)
        ? $t('msg.recipientError')
        : '',
    expiry: expiryIssue()
  }))
  async function load() {
    if (!active.value && !props.embedded) return
    const current = ++generation
    if (!canRead.value) {
      publishedPreviewId.value = undefined
      rows.value = []
      total.value = 0
      return
    }
    loading.value = true
    error.value = false
    try {
      const result = await msgApi.list(sent.value, {
        f: listFields.value,
        p: page.value,
        s: size.value,
        ...(type.value ? { type: type.value } : {}),
        ...(query.value ? { q: query.value } : {}),
        ...(scope.value ? { scope: scope.value } : {}),
        ...(!sent.value && status.value ? { read: status.value === 'read' } : {})
      })
      if (current !== generation) return
      if (!result.items.length && page.value > 1 && result.t <= (page.value - 1) * size.value) {
        page.value--
        return
      }
      rows.value = result.items
      total.value = result.t
      if (sent.value && sentView.value === 'split') {
        const matchingPreview = result.items.find((item) => item.id === previewId.value)
        if (
          !matchingPreview &&
          publishedPreviewId.value !== undefined &&
          publishedPreviewId.value === previewId.value
        ) return
        const row = matchingPreview ?? result.items[0]
        if (!row) {
          previewRun++
          preview.value = undefined
          previewId.value = undefined
        } else if (row.id !== previewId.value || (!preview.value && !previewLoading.value)) {
          void selectPreview(row)
        }
      }
    } catch {
      if (current === generation) {
        error.value = true
        rows.value = []
      }
    } finally {
      if (current === generation) loading.value = false
    }
  }
  async function openDetail(row: Msg) {
    const current = ++detailGeneration
    selected.value = undefined
    detailOpen.value = true
    detailLoading.value = true
    try {
      const value = await msgApi.get(row.id, sent.value)
      if (current !== detailGeneration || !detailOpen.value) return
      selected.value = value
      if (
        !sent.value &&
        (await markMessageRead(value, () => canControl('mark-read'), msgApi.read))
      ) {
        msgChanged()
        await load()
      }
    } catch {
      if (current === detailGeneration) detailOpen.value = false
    } finally {
      if (current === detailGeneration) detailLoading.value = false
    }
  }
  async function mark(row: Msg) {
    if (sent.value || busy.value || !canControl('mark-read')) return
    busy.value = true
    try {
      if (!(await markMessageRead(row, () => canControl('mark-read'), msgApi.read))) return
      msgChanged()
      await load()
    } finally {
      busy.value = false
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
  async function requestBulk(read = false) {
    if (
      busy.value ||
      loading.value ||
      !selectionVisible.value ||
      !checkedVisible.value.length ||
      (read ? sent.value || !canControl('mark-selected-read') : !canControl('delete-selected'))
    )
      return
    const management = sent.value
    const ids = checkedVisible.value.map((row) => row.id)
    if (
      !(await ask(
        $t(
          read
            ? 'msg.readSelectedConfirm'
            : management
              ? 'msg.deleteSelectedGlobalConfirm'
              : 'msg.deleteSelectedConfirm'
        )
      ))
    )
      return
    if (read ? sent.value || !canControl('mark-selected-read') : !canControl('delete-selected'))
      return
    busy.value = true
    try {
      for (const id of ids) {
        if (!canControl(read ? 'mark-selected-read' : 'delete-selected')) break
        if (read) await msgApi.read(id)
        else await msgApi.remove(id, management)
        if (id === publishedPreviewId.value) publishedPreviewId.value = undefined
        const row = rows.value.find((value) => value.id === id)
        if (row) table.value?.toggleRowSelection(row, false)
        checkedRows.value = checkedRows.value.filter((value) => value.id !== id)
      }
    } catch (e) {
      ElMessage.error((e as Error).message)
    } finally {
      msgChanged()
      await load()
      busy.value = false
    }
  }
  async function remove(row: Msg) {
    if (
      busy.value ||
      !canDelete.value ||
      !(await ask($t(sent.value ? 'msg.deleteGlobalConfirm' : 'msg.deleteConfirm'))) ||
      !canDelete.value
    )
      return
    busy.value = true
    try {
      await msgApi.remove(row.id, sent.value)
      if (row.id === publishedPreviewId.value) publishedPreviewId.value = undefined
      detailOpen.value = false
      msgChanged()
      await load()
    } finally {
      busy.value = false
    }
  }
  async function readAll() {
    if (busy.value || sent.value || !canControl('read-all')) return
    busy.value = true
    try {
      await msgApi.readAll()
      msgChanged()
      await load()
    } finally {
      busy.value = false
    }
  }
  async function searchUsers(q: string) {
    clearTimeout(userTimer)
    const current = ++userGeneration
    userTimer = setTimeout(async () => {
      userLoading.value = true
      try {
        const result = await msgApi.users(q)
        if (current === userGeneration) users.value = result
      } catch {
        if (current === userGeneration) users.value = []
      } finally {
        if (current === userGeneration) userLoading.value = false
      }
    }, 250)
  }
  function newMessage() {
    if (!publicOptions.value) void loadOptions().catch(() => {})
    form.value = {
      title: '',
      content: '',
      type: 'notice',
      scope: '',
      recipient_ids: [],
      expired_at: null
    }
    attempted.value = false
    sendError.value = ''
    pendingSends.clear()
    rejectedRecipients.value = ''
    compose.value = true
    void searchUsers('')
  }
  async function send() {
    attempted.value = true
    const payload = publishInput(form.value)
    if (
      busy.value ||
      !canControl('send') ||
      recipientsRejected.value ||
      !payload ||
      Object.values(issues.value).some(Boolean)
    )
      return
    busy.value = true
    sendError.value = ''
    const serialized = signature.value
    const sendKey = pendingSends.get(serialized) ?? crypto.randomUUID()
    try {
      const published = await msgApi.send(payload, sendKey)
      pendingSends.clear()
      compose.value = false
      ElMessage.success($t('msg.sent'))
      if (sentView.value === 'split') {
        publishedPreviewId.value = published.id
        await selectPreview(published)
      }
      summaryRevision.value++
      msgChanged()
      if (page.value !== 1) page.value = 1
      else await load()
    } catch (e) {
      if (
        axios.isAxiosError(e) &&
        !axios.isCancel(e) &&
        (!e.response || e.response.status >= 500)
      ) {
        pendingSends.set(serialized, sendKey)
      } else if (
        axios.isAxiosError(e) &&
        e.response?.data?.error_code === 'MSG_INVALID_RECIPIENT'
      ) {
        rejectedRecipients.value = payload.recipient_ids?.join(',') ?? ''
      } else if (
        pendingSends.has(serialized) &&
        axios.isAxiosError(e) &&
        e.response?.data?.error_code === 'MSG_NOT_FOUND'
      ) {
        pendingSends.clear()
        compose.value = false
        ElMessage.info($t('msg.sendWithdrawn'))
        await load()
      } else {
        sendError.value = (e as Error).message
      }
    } finally {
      busy.value = false
    }
  }
  async function closeCompose(): Promise<boolean> {
    if (busy.value) return false
    if (
      compose.value &&
      (form.value.title ||
        form.value.content ||
        form.value.recipient_ids?.length ||
        form.value.expired_at !== null ||
        form.value.type !== 'notice' ||
        form.value.scope !== '') &&
      !(await ask($t('msg.unsaved')))
    )
      return false
    compose.value = false
    return true
  }
  onBeforeRouteLeave((to) => to.path.startsWith('/auth/') || closeCompose())
  function fullscreen() {
    isFullscreen.value = !isFullscreen.value
  }
  function search() {
    if (page.value === 1) void load()
    else page.value = 1
  }
  function resetSearch() {
    publishedPreviewId.value = undefined
    keyword.value = ''
    query.value = ''
    scope.value = ''
    status.value = ''
    type.value = ''
    search()
  }
  defineExpose({ closeCompose })
  watch([sent, status, type, size, scope], () => {
    publishedPreviewId.value = undefined
    page.value = 1
    detailOpen.value = false
    void load()
  })
  watch([sent, page, size, status, type], () => {
    table.value?.clearSelection()
    checkedRows.value = []
  })
  watch(listFields, () => void load())
  watch(sentView, () => (publishedPreviewId.value = undefined))
  watch(page, load)
  watch(canRead, load, { immediate: true })
  let timer: ReturnType<typeof setInterval>
  function refreshVisible() {
    if ((active.value || props.embedded) && !document.hidden && !busy.value) void load()
  }
  onMounted(() => {
    if (!sent.value) visitMessages(user.info.userId)
    window.addEventListener('art-timezone-change', updateTimezone)
    timer = setInterval(refreshVisible, 30000)
    window.addEventListener('cinch-msg-changed', refreshVisible)
  })
  onActivated(() => {
    if (!sent.value) visitMessages(user.info.userId)
    active.value = true
    void load()
  })
  onDeactivated(() => {
    active.value = false
    publishedPreviewId.value = undefined
    generation++
    loading.value = false
  })
  onBeforeUnmount(() => {
    clearTimeout(searchTimer)
    suggestionRun++
    previewRun++

    window.removeEventListener('art-timezone-change', updateTimezone)
    active.value = false
    clearInterval(timer)
    window.removeEventListener('cinch-msg-changed', refreshVisible)
    generation++
    userGeneration++
    detailGeneration++
    clearTimeout(userTimer)
  })
</script>
<template>
  <div class="message-page">
    <div
      ref="regionRef"
      data-testid="message-management"
      class="msg-region"
      :class="{ 'msg-fullscreen': isFullscreen }"
    >
      <SentSummary v-if="sent" :allowed="canRead" :revision="summaryRevision" />
      <ElCard shadow="never"
        ><ElForm class="message-filters" inline @submit.prevent="applyKeyword">
          <ElFormItem v-if="sent && canControl('query')" data-testid="message-search" :label="$t('pc.msg.keyword')"
            ><ElAutocomplete
              v-model="keyword"
              :aria-label="$t('pc.msg.searchMessages')"
              :placeholder="$t('pc.msg.searchMessages')"
              :fetch-suggestions="suggestKeyword"
              clearable
              style="width: 280px"
              @blur="scheduleKeyword"
              @select="applyKeyword"
              @keyup.enter="applyKeyword"
          /></ElFormItem>
          <ElFormItem v-if="!sent" :label="$t('msg.read')"
            ><ElSelect v-model="status" :empty-values="[null, undefined]" :aria-label="$t('msg.read')" style="width: 280px"
              ><ElOption
                v-for="v in ['', 'unread', 'read']"
                :key="v"
                :value="v"
                :label="$t(`msg.${v || 'allStatus'}`)" /></ElSelect></ElFormItem
          ><ElFormItem :label="$t('msg.type')"
            ><ElSelect v-model="type" :empty-values="[null, undefined]" :aria-label="$t('msg.type')" style="width: 280px"
              ><ElOption
                v-for="v in ['', 'system', 'notice']"
                :key="v"
                :value="v"
                :label="$t(`msg.${v || 'allTypes'}`)" /></ElSelect></ElFormItem
          ><ElFormItem v-if="sent" :label="$t('pc.msg.scope')">
            <ElSelect
              v-model="scope"
              :empty-values="[null, undefined]"
              data-testid="message-scope"
              :aria-label="$t('pc.msg.scope')"
              style="width: 200px"
            >
              <ElOption
                v-for="value in ['', 'all', 'targeted']"
                :key="value"
                :value="value"
                :label="$t(`pc.msg.${value || 'allScopes'}`)"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem v-if="canControl('reset-query') || canControl('query')" class="message-filter-actions">
            <ElButton v-if="canControl('reset-query')" @click="resetSearch">
              {{ $t('system.common.reset') }}
            </ElButton>
            <ElButton
              v-if="canControl('query')"
              type="primary"
              native-type="submit"
              :loading="loading"
              :aria-busy="loading"
            >
              {{ $t('system.common.search') }}
            </ElButton>
          </ElFormItem
          ></ElForm
        ></ElCard
      >
      <ElCard shadow="never" class="message-results">
        <div v-if="sent" class="mb-4 flex justify-end" data-testid="message-result-caption">
          <ElSegmented v-model="sentView" :options="sentViewOptions" data-testid="message-view">
            <template #default="{ item }">
              <span class="inline-flex items-center gap-1.5">
                <ArtSvgIcon :icon="item.icon" aria-hidden="true" /> {{ item.label }}
              </span>
            </template>
          </ElSegmented>
        </div>
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3"
          ><div class="flex flex-wrap items-center gap-2"
            ><ElButton v-if="canSend" type="primary" @click="newMessage">
              <template #icon><ArtSvgIcon icon="lucide:plus" /></template>
              {{ $t('msg.send') }}
            </ElButton
            ><ElButton
              v-if="!sent && canControl('read-all')"
              :disabled="loading || busy"
              @click="readAll"
              >{{ $t('msg.readAll') }}</ElButton
            >
            <template v-if="canRead && selectionVisible && checkedVisible.length">
              <ElButton
                data-testid="message-bulk-delete"
                v-if="canControl('delete-selected')"
                type="danger"
                plain
                :disabled="busy || loading"
                @click="requestBulk()"
                >{{ $t('msg.deleteSelected') }}</ElButton
              >
              <ElButton
                data-testid="message-bulk-read"
                v-if="!sent && canControl('mark-selected-read')"
                :disabled="busy || loading"
                @click="requestBulk(true)"
                >{{ $t('msg.markRead') }}</ElButton
              >
            </template></div
          >
          <ResultToolbar
            v-model:size="density"
            v-model:visible="visible"
            v-model:bordered="bordered"
            v-model:striped="striped"
            v-model:sticky="sticky"
            :fullscreen="embedded || isFullscreen"
            :can-refresh="canControl('refresh')"
            :loading="loading"
            :columns="
              ['type', 'scope', 'published_at'].map((key) => ({
                key,
                title: $t(`msg.${key === 'published_at' ? 'published' : key}`)
              }))
            "
            @refresh="
              () => {
                summaryRevision++
                load()
              }
            "
            @fullscreen="embedded ? emit('close') : fullscreen()"
          >
            <template #column-options>
              <ElCheckbox v-model="selectionVisible">
                {{ $t('system.common.selection') }}
              </ElCheckbox>
            </template>
          </ResultToolbar>
        </div>
        <ElAlert v-if="!canRead" :title="$t('msg.noPermission')" type="info" /><div
          v-else-if="error"
          role="alert"
          ><ElAlert :title="$t('msg.error')" type="error" /><ElButton @click="load">{{
            $t('msg.retry')
          }}</ElButton></div
        >

        <SentWorkspace
          v-if="sent && canRead && !error && sentView === 'split'"
          :rows="rows"
          :total="total"
          :loading="loading"
          :busy="busy"
          :checked="checkedVisible.map((row) => row.id)"
          :show-selection="selectionVisible"
          :selected="preview"
          :selected-id="previewId"
          :detail-loading="previewLoading"
          :detail-error="previewError"
          :can-delete="canDelete"
          :visible="visible"
          :density="density"
          :bordered="bordered"
          :striped="striped"
          :sticky="sticky"
          @check="(ids) => (checkedRows = rows.filter((row) => ids.includes(row.id)))"
          @select="selectPublishedRow"
          @view="openDetail"
          @remove="remove"
          @retry="preview && selectPreview(preview)" />
        <div
          v-if="canRead && !error && (!sent || sentView === 'table')"
          v-skeleton="loading && rows.length > 0"
          :aria-busy="loading"
        >
          <ElTable
            ref="table"
            @selection-change="(items: any[]) => (checkedRows = items.filter((item) => !isSkeletonRow(item)))"
            :data="loading && !rows.length ? msgSkeletonRows : rows"
            :size="density"
            :border="bordered"
            :stripe="striped"
            :max-height="sticky ? 'calc(100vh - 360px)' : undefined"
            row-key="id"
            ><ElTableColumn
              v-if="selectionVisible"
              type="selection"
              width="48"
              :label="$t('msg.selectAll')"
              :reserve-selection="true"
              :selectable="(row: any) => !loading && !isSkeletonRow(row)" /><ElTableColumn
              prop="title"
              :label="$t('msg.title')"
              min-width="280"
              ><template #default="{ row }"
                ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem variant="text" style="width: 72%; height: 15px" />
                  </template>
                </ElSkeleton
                ><div v-else class="msg-title-cell"
                  ><ElButton link type="primary" class="msg-title" @click="openDetail(row)">{{
                    row.title
                  }}</ElButton
                  ><ElTag v-if="row.expired_at && row.expired_at <= Date.now()" type="info">{{
                    $t('msg.expired')
                  }}</ElTag></div
                ></template
              ></ElTableColumn
            >
            <ElTableColumn v-if="visible.includes('type')" :label="$t('msg.type')" width="140"
              ><template #default="{ row }"
                ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem variant="rect" style="width: 56px; height: 22px; border-radius: 4px" />
                  </template>
                </ElSkeleton
                ><ElTag v-else type="primary" class="msg-cell-pill">{{ $t(`msg.${row.type}`) }}</ElTag></template
              ></ElTableColumn
            ><ElTableColumn v-if="visible.includes('scope')" :label="$t('msg.scope')" width="150"
              ><template #default="{ row }"
                ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem variant="rect" style="width: 64px; height: 22px; border-radius: 4px" />
                  </template>
                </ElSkeleton
                ><ElTag v-else class="msg-scope msg-cell-pill">{{ $t(`msg.${row.scope}`) }}</ElTag></template
              ></ElTableColumn
            ><ElTableColumn
              v-if="visible.includes('published_at')"
              :label="$t('msg.published')"
              width="190"
              ><template #default="{ row }"
                ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem variant="text" style="width: 136px; height: 14px" />
                  </template>
                </ElSkeleton
                ><span v-else class="msg-cell-date">{{
                  formatDateTime(row.published_at)
                }}</span></template
              ></ElTableColumn
            ><ElTableColumn v-if="!sent" :label="$t('msg.read')" width="110"
              ><template #default="{ row }"
                ><ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem variant="rect" style="width: 48px; height: 22px; border-radius: 4px" />
                  </template>
                </ElSkeleton
                ><ElTag v-else :type="row.read_at ? 'info' : 'primary'" class="msg-cell-pill">{{
                  $t(row.read_at ? 'msg.read' : 'msg.unread')
                }}</ElTag></template
              ></ElTableColumn
            ><ElTableColumn :label="$t('msg.actions')" width="250" fixed="right"
              ><template #default="{ row }"
                ><div v-if="isSkeletonRow(row)" class="msg-row-actions" aria-hidden="true">
                  <ElSkeleton animated style="display: contents">
                    <template #template>
                      <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
                      <ElSkeletonItem variant="text" style="width: 48px; height: 14px" />
                    </template>
                  </ElSkeleton>
                </div>
                <div v-else class="msg-row-actions"
                  ><ElButton link type="primary" @click="openDetail(row)">{{ $t('msg.view') }}</ElButton
                  ><ElButton
                    v-if="!sent && !row.read_at && canControl('mark-read')"
                    link
                    type="primary"
                    :disabled="busy"
                    @click="mark(row)"
                    >{{ $t('msg.markRead') }}</ElButton
                  ><ElButton v-if="canDelete" link type="danger" @click="remove(row)">{{
                    $t(sent ? 'msg.deleteGlobal' : 'msg.delete')
                  }}</ElButton></div
                ></template
              ></ElTableColumn
            ><template #empty><ElEmpty :description="$t('msg.empty')" /></template
          ></ElTable>
        </div>
        <ElPagination
          v-if="canRead && total > 0"
          class="mt-5 justify-end"
          :current-page="page"
          v-model:page-size="size"
          :total="total"
          :page-sizes="[10, 20, 50, 100]"
          layout="total,sizes,prev,pager,next"
          @update:current-page="changePage"
      /></ElCard>
    </div>
    <ElDrawer v-model="detailOpen" :title="$t('msg.detail')" size="min(640px,100vw)"
      ><div :aria-busy="detailLoading"
        ><ElSkeleton v-if="detailLoading" animated>
          <template #template>
            <ElSkeletonItem variant="text" style="width: 68%; height: 24px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 160px; height: 13px; margin-bottom: 24px" />
            <ElSkeletonItem variant="text" style="width: 100%; height: 14px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 92%; height: 14px; margin-bottom: 10px" />
            <ElSkeletonItem variant="text" style="width: 80%; height: 14px; margin-bottom: 24px" />
            <ElSkeletonItem variant="text" style="width: 45%; height: 13px" />
          </template>
        </ElSkeleton
        ><template v-else-if="selected"
          ><h2 class="text-xl font-semibold">{{ selected.title }}</h2
          ><p>{{ formatDateTime(selected.published_at) }}</p
          ><p class="msg-content my-5">{{ selected.content }}</p
          ><p
            >{{ $t('msg.expiry') }}:
            {{ selected.expired_at ? formatDateTime(selected.expired_at) : $t('msg.noExpiry') }}</p
          ><p v-if="sent && selected.recipient_ids"
            >{{ $t('msg.recipientIDs') }}: {{ selected.recipient_ids.join(', ') }}</p
          ><ElButton v-if="canDelete" type="danger" class="mt-5" @click="remove(selected)">{{
            $t(sent ? 'msg.deleteGlobal' : 'msg.delete')
          }}</ElButton></template
        ></div
      ></ElDrawer
    >
    <ElDrawer
      data-testid="message-compose-drawer"
      :model-value="compose"
      :title="$t('msg.send')"
      size="min(720px,100vw)"
      :close-on-click-modal="false"
      :before-close="
        async (done) => {
          if (await closeCompose()) done()
        }
      "
      ><ElForm
        data-testid="message-editor"
        label-position="top"
        :disabled="busy"
        @submit.prevent="send"
      >
        <ElFormItem :label="$t('msg.title')" :error="attempted ? issues.title : ''"
          ><ElInput v-model="form.title" :aria-label="$t('msg.title')" /></ElFormItem
        ><ElFormItem :label="$t('msg.content')" :error="attempted ? issues.content : ''"
          ><ElInput
            v-model="form.content"
            type="textarea"
            :rows="5"
            :aria-label="$t('msg.content')"
        /></ElFormItem>
        <ElFormItem :label="$t('msg.type')"
          ><ElSelect v-model="form.type" :aria-label="$t('msg.type')"
            ><ElOption
              v-for="v in ['system', 'notice']"
              :key="v"
              :value="v"
              :label="$t(`msg.${v}`)" /></ElSelect></ElFormItem
        ><ElFormItem :label="$t('msg.scope')" :error="attempted ? issues.scope : ''"
          ><ElSelect v-model="form.scope" :aria-label="$t('msg.scope')"
            ><ElOption
              v-for="v in ['all', 'targeted']"
              :key="v"
              :value="v"
              :label="$t(`msg.${v}`)" /></ElSelect></ElFormItem
        ><ElFormItem
          v-show="form.scope === 'targeted'"
          :label="$t('msg.recipients')"
          :error="attempted ? issues.recipients : ''"
          ><AssociationEditor
            resource="user"
            kind="recipient"
            :model-value="form.recipient_ids ?? []"
            @update:model-value="form.recipient_ids = $event.map(Number)" /></ElFormItem
        ><ElFormItem :label="$t('msg.expiry')" :error="attempted ? issues.expiry : ''"
          ><ElDatePicker
            :model-value="form.expired_at ? pickerValue(form.expired_at) : null"
            type="datetime"
            :disabled-date="disabledExpiryDate"
            :disabled-hours="disabledExpiryHours"
            :disabled-minutes="disabledExpiryMinutes"
            :disabled-seconds="disabledExpirySeconds"
            :placeholder="expiryPlaceholder"
            :aria-label="$t('msg.expiry')"
            @update:model-value="pickerChanged" /></ElFormItem
        ><ElAlert
          v-if="awaitingReceipt"
          :title="$t('msg.sendUnknown')"
          type="warning"
          :closable="false" />
        <ElAlert
          v-else-if="recipientsRejected"
          :title="$t('msg.invalidRecipients')"
          type="error"
          :closable="false" />
        <ElAlert v-else-if="sendError" :title="sendError" type="error" /></ElForm
      ><template #footer
        ><ElButton :disabled="busy" @click="closeCompose">{{ $t('msg.cancel') }}</ElButton
        ><ElButton :loading="busy" type="primary" @click="send">{{
          $t('msg.' + sendLabel)
        }}</ElButton></template
      ></ElDrawer
    >
  </div>
</template>
<style scoped>
  .msg-region {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .message-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 24px;
  }
  .message-filters :deep(.el-form-item) {
    margin: 0;
  }
  .message-filters .message-filter-actions {
    margin-inline-start: auto;
  }
  .message-results {
    flex: 1;
    min-height: 360px;
  }
  .msg-fullscreen {
    position: fixed;
    inset: 0;
    z-index: 2000;
    padding: 24px;
    overflow: auto;
    background: var(--el-bg-color-page);
  }
  .msg-title-cell {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .msg-title {
    height: auto;
    white-space: normal;
    text-align: start;
    overflow-wrap: anywhere;
    max-width: 320px;
  }
  .msg-cell-pill {
    white-space: nowrap;
  }
  .msg-cell-date {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .msg-row-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .msg-row-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
  .msg-content {
    max-height: 384px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .msg-scope {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }
</style>
