<script setup lang="ts">
  import { ref, computed, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated } from 'vue'
  import { useRouter } from 'vue-router'
  import { usePermissions } from '@/composables/use-permissions'
  import { $t } from '@/locales'
  import { useUserStore } from '@/store/modules/user'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { adminDate, auditOutcome, auditTag, type AuditEvent } from '@/utils/admin/model'
  import { getAuditList, auditProfileFields } from '@/utils/admin/service'
  import { msgApi, msgChanged, type Msg } from '@/api/msg'
  import MessageTypeIcon from '@/components/common/MessageTypeIcon.vue'
  const { hasButton, hasPage } = usePermissions()
  const canControl = (control: string) => hasButton(`admin:btn:msg:inbox:${control}`, '/msg/inbox')
  const canOpenInbox = computed(() => hasPage('/msg/inbox'))
  const emit = defineEmits<{
      inbox: [id?: number, title?: string]
      count: [value: number | undefined]
    }>(),
    user = useUserStore(),
    timezone = useAdminTimezone(),
    router = useRouter()
  const kinds = computed(() =>
    (['login', 'operation'] as const).filter((kind) => hasPage(`/audit/${kind}`))
  )
  const kind = ref<'login' | 'operation'>('login'),
    activity = ref<AuditEvent[]>([]),
    activityLoading = ref(false),
    activityError = ref(false),
    messages = ref<Msg[]>([]),
    unread = ref<number>(),
    messageLoading = ref(true),
    messageError = ref(false),
    busy = ref(false)
  let active = true,
    activityRun = 0,
    messageRun = 0,
    timer: ReturnType<typeof setInterval>
  const text = (key: string, params: Record<string, string | number> = {}) =>
    $t(`pc.${key}`, params)
  function activityTitle(row: AuditEvent) {
    if (row.operation === 'logout') return text('audit.operationTypes.logout')
    if (kind.value === 'operation')
      return row.operation ? text(`audit.operationTypes.${row.operation}`) : row.method
    const outcome = auditOutcome(row)
    if (outcome === 'mfa_challenge') return text('audit.loginAttempt')
    return text(
      outcome === 'success' ? 'profile-center.loginSuccess' : 'profile-center.loginFailure'
    )
  }
  function clientLabel(agent = '') {
    const browser = /Edg\//.test(agent) ? 'Edge' : agent.match(/(Firefox|Chrome|Safari)\//)?.[1]
    const platform = /iPhone|iPad/.test(agent)
      ? 'iOS'
      : /Macintosh|Mac OS/.test(agent)
        ? 'macOS'
        : agent.match(/Android|Windows|Linux/)?.[0]
    return [browser, platform].filter(Boolean).join(' / ') || text('audit.otherClient')
  }
  async function loadActivity() {
    const run = ++activityRun
    activity.value = []
    if (!active || !user.info.userName || !kinds.value.length) return
    if (!kinds.value.includes(kind.value)) {
      kind.value = kinds.value[0]!
      return
    }
    activityLoading.value = true
    activityError.value = false
    const to = Date.now()
    try {
      const result = await getAuditList(kind.value, {
        f: auditProfileFields[kind.value],
        username: user.info.userName,
        from: to - 30 * 86400000,
        to,
        p: 1,
        s: 6,
        sort: 'newest',
        time_zone: timezone.value
      })
      if (active && run === activityRun) activity.value = result.items
    } catch {
      if (run === activityRun) activityError.value = true
    } finally {
      if (run === activityRun) activityLoading.value = false
    }
  }
  async function loadMessages() {
    if (!active || document.hidden || !user.info.userId || !canOpenInbox.value) return
    const run = ++messageRun
    messageLoading.value = true
    messageError.value = false
    try {
      const [list, status] = await Promise.all([
        msgApi.list(false, {
          f: 'id,title,type,published_at,read_at',
          p: 1,
          s: 3
        }),
        msgApi.count(user.info.userId)
      ])
      if (active && run === messageRun) {
        messages.value = list.items
        unread.value = status.count
      }
    } catch {
      if (run === messageRun) {
        messageError.value = true
        unread.value = undefined
      }
    } finally {
      if (run === messageRun) messageLoading.value = false
    }
  }
  async function readAll() {
    if (busy.value || !unread.value || !canControl('read-all')) return
    busy.value = true
    try {
      await msgApi.readAll()
      msgChanged()
    } catch {
      messageError.value = true
    } finally {
      busy.value = false
    }
  }
  function openAudit() {
    if (!user.info.userName) return
    void router.push({
      path: `/audit/${kind.value}`,
      query: { username: user.info.userName, days: '30' }
    })
  }
  watch(
    () => [
      user.info.userId,
      user.info.userName,
      user.language,
      kind.value,
      timezone.value,
      kinds.value.join(',')
    ],
    () => {
      void loadActivity()
    }
  )
  watch([() => user.info.userId, canOpenInbox], () => {
    messageRun++
    messages.value = []
    unread.value = undefined
    void loadMessages()
  })
  watch(unread, (count) => emit('count', count))
  onMounted(() => {
    void loadMessages()
    void loadActivity()
    timer = setInterval(loadMessages, 30000)
    window.addEventListener('cinch-msg-changed', loadMessages)
    document.addEventListener('visibilitychange', loadMessages)
  })
  onDeactivated(() => {
    active = false
    activityRun++
    messageRun++
  })
  onActivated(() => {
    if (!active) {
      active = true
      void loadMessages()
      void loadActivity()
    }
  })
  onBeforeUnmount(() => {
    active = false
    activityRun++
    messageRun++
    clearInterval(timer)
    window.removeEventListener('cinch-msg-changed', loadMessages)
    document.removeEventListener('visibilitychange', loadMessages)
  })
</script>
<template>
  <div class="profile-overview"
    ><ElCard v-if="canOpenInbox" shadow="never" data-testid="profile-messages"
      ><header>
        <h2
          >{{ text('msg.inbox') }}
          <ElTag v-if="unread !== undefined" size="small" data-testid="profile-unread">
            {{ text('msg.count', { count: unread }) }}
          </ElTag>
        </h2>
        <ElButton link type="primary" :disabled="busy" @click="emit('inbox')">{{
          text('profile-center.viewAll')
        }}</ElButton> </header
      ><ElSkeleton v-if="messageLoading && unread === undefined" animated :rows="5" /><ElAlert
        v-else-if="messageError"
        type="error"
        :closable="false"
        :title="text('msg.error')"
        ><ElButton @click="loadMessages">{{ text('msg.retry') }}</ElButton></ElAlert
      ><div v-else
        ><ElEmpty
          v-if="!messages.length"
          :description="text('msg.empty')"
          :image-size="60"
        /><button
          v-for="row in messages"
          :key="row.id"
          type="button"
          class="message-preview"
          data-testid="profile-message"
          :disabled="busy || !canControl('view-detail')"
          @click="emit('inbox', row.id, row.title)"
        >
          <MessageTypeIcon :type="row.type" />
          <span class="message-preview-copy">
            <strong :class="{ read: row.read_at }">{{ row.title }}</strong>
            <small
              >{{ text(`msg.${row.type}`) }} · {{ adminDate(row.published_at, timezone) }}</small
            >
          </span>
          <span v-if="!row.read_at" class="unread-dot" :aria-label="text('msg.unread')" />
        </button>
      </div>
      <footer v-if="unread && !messageError && canControl('read-all')" class="message-footer">
        <ElButton
          link
          type="primary"
          :loading="busy"
          :disabled="messageLoading || busy"
          @click="readAll"
          >{{ text('msg.readAll') }}</ElButton
        >
      </footer></ElCard
    ><ElCard shadow="never" data-testid="profile-activity"
      ><header
        ><h2>{{ text('profile-center.recentActivity') }}</h2
        ><ElRadioGroup v-if="kinds.length > 1" v-model="kind" size="small"
          ><ElRadioButton v-for="value in kinds" :key="value" :value="value">{{
            text(`profile-center.${value}`)
          }}</ElRadioButton></ElRadioGroup
        ><span v-else-if="kinds.length" class="muted">{{ text(`profile-center.${kind}`) }}</span
        ></header
      ><p class="muted">{{ text('profile-center.activityRange', { count: 6 }) }}</p
      ><ElEmpty
        v-if="!kinds.length"
        :description="text('profile-center.noActivityAccess')"
        :image-size="60"
      /><ElSkeleton v-else-if="activityLoading" animated :rows="8" /><ElAlert
        v-else-if="activityError"
        type="error"
        :closable="false"
        :title="text('audit.loadError')"
        ><ElButton @click="loadActivity">{{ text('audit.retry') }}</ElButton></ElAlert
      ><div v-else
        ><ElEmpty
          v-if="!activity.length"
          :description="text('profile-center.noActivity')"
          :image-size="60"
        /><div
          v-for="row in activity"
          :key="row.id"
          class="activity-row"
          data-testid="profile-event"
        >
          <ArtSvgIcon
            class="activity-icon"
            :icon="
              auditOutcome(row) === 'mfa_challenge'
                ? 'lucide:shield'
                : auditOutcome(row) === 'failure'
                  ? 'lucide:x'
                  : kind === 'login'
                    ? 'lucide:log-in'
                    : 'lucide:check'
            "
          />
          <div class="activity-copy">
            <div class="activity-heading">
              <div class="activity-title">
                <strong>{{ activityTitle(row) }}</strong>
                <ElTag size="small" :type="auditTag[auditOutcome(row)]">{{
                  text(`audit.${auditOutcome(row)}`)
                }}</ElTag>
              </div>
              <time>{{ adminDate(row.occurred_at, timezone) }}</time>
            </div>
            <dl class="activity-details">
              <div
                ><dt>{{ text('audit.username') }}</dt
                ><dd>{{ row.username || text('audit.anonymous') }}</dd></div
              >
              <div
                ><dt>{{ text('audit.client') }}</dt
                ><dd>{{ clientLabel(row.user_agent) }}</dd></div
              >
              <div
                ><dt>{{ text('audit.ip') }}</dt
                ><dd>{{ row.ip || '—' }}</dd></div
              >
              <div
                ><dt>{{ text('audit.duration_ms') }}</dt
                ><dd>{{ row.duration_ms }} ms</dd></div
              >
            </dl>
            <p v-if="kind === 'operation' && row.path" class="muted"
              >{{ row.method }} {{ row.path }} · {{ row.status }}</p
            >
          </div>
        </div></div
      ><footer
        v-if="
          kinds.length &&
          (user.info.menus?.includes('*') || user.info.menus?.includes(`/audit/${kind}`))
        "
      >
        <span class="muted">{{
          text('profile-center.activityRange', { count: activity.length })
        }}</span>
        <ElButton link type="primary" @click="openAudit">{{
          text('profile-center.viewAudit')
        }}</ElButton>
      </footer></ElCard
    ></div
  >
</template>
<style scoped>
  .profile-overview {
    display: grid;
    gap: 20px;
  }
  .profile-overview header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 18px;
  }
  .profile-overview h2 {
    font-size: 17px;
    font-weight: 600;
  }
  .profile-overview footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 18px;
    border-top: 1px solid var(--el-border-color-lighter);
    padding-top: 16px;
  }
  .message-preview,
  .activity-row {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    padding: 18px 0;
    text-align: start;
    border: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: transparent;
    color: var(--el-text-color-primary);
    font-size: 13px;
  }
  .message-preview {
    justify-content: start;
    align-items: center;
    cursor: pointer;
  }
  .message-preview:disabled {
    cursor: default;
  }
  .message-preview-copy {
    display: grid;
    min-width: 0;
    gap: 4px;
    overflow-wrap: anywhere;
  }
  .message-preview small {
    color: var(--el-text-color-secondary);
  }
  .unread-dot {
    flex: none;
    width: 7px;
    height: 7px;
    margin-inline-start: auto;
    border-radius: 50%;
    background: var(--el-color-primary);
  }
  .profile-overview .message-footer {
    justify-content: end;
  }
  .activity-copy {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .activity-icon {
    flex: none;
    margin-top: 4px;
  }
  .activity-heading,
  .activity-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .activity-details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 8px 12px;
    margin-top: 12px;
  }
  .activity-details dt {
    margin-bottom: 4px;
    color: var(--el-text-color-secondary);
  }
  .message-preview strong {
    font-weight: 600;
  }
  .message-preview strong.read {
    font-weight: 400;
  }
  .muted,
  time {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .muted {
    margin: 8px 0;
  }
  .activity-row time,
  .message-preview time {
    flex-shrink: 0;
  }
  @media (max-width: 650px) {
    .activity-row,
    .message-preview {
      flex-direction: column;
      gap: 6px;
    }
  }
</style>
