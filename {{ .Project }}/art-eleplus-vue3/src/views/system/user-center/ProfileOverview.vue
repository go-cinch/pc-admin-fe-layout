<script setup lang="ts">
  import {
    ref,
    shallowRef,
    computed,
    watch,
    onMounted,
    onBeforeUnmount,
    onActivated,
    onDeactivated
  } from 'vue'
  import { usePermissions } from '@/composables/use-permissions'
  import { $t } from '@/locales'
  import { useUserStore } from '@/store/modules/user'
  import { useAdminTimezone } from '@/utils/admin/preferences'
  import { adminDate, auditOutcome, auditTag, type AuditEvent } from '@/utils/admin/model'
  import { getSelfAuditList, auditProfileFields } from '@/utils/admin/service'
  import { msgApi, msgChanged, type Msg } from '@/api/msg'
  import MessageTypeIcon from '@/components/common/MessageTypeIcon.vue'

  const INITIAL_LIMIT = 3
  const MAX_ITEMS = 50
  const SKELETON_TITLE_WIDTHS = ['42%', '34%', '38%'] as const
  // Cumulative stages: 3 -> 6 (+3) -> 10 (+4) -> 20 (+10) -> 50 (+30).
  const LOAD_STAGES = [
    { p: 1, s: 3 },
    { p: 2, s: 3 },
    { p: 1, s: 10 },
    { p: 2, s: 10 },
    { p: 1, s: 50 }
  ] as const

  const { hasButton, hasPage, hasProfileAction } = usePermissions()
  const canControl = (control: string) => hasButton(`admin:btn:msg:inbox:${control}`, '/msg/inbox')
  const canOpenInbox = computed(() => hasPage('/msg/inbox'))
  const emit = defineEmits<{
      inbox: [id?: number, title?: string]
      count: [value: number | undefined]
    }>(),
    user = useUserStore(),
    timezone = useAdminTimezone()
  const profileAuditActions = {
    login: 'self_login_audit',
    operation: 'self_operation_audit'
  } as const
  const kinds = computed(() =>
    (['login', 'operation'] as const).filter((kind) =>
      hasProfileAction(profileAuditActions[kind])
    )
  )
  const kind = ref<'login' | 'operation'>('login'),
    activity = shallowRef<AuditEvent[]>([]),
    activityTotal = ref(0),
    activityStage = ref(0),
    activityLoading = ref(false),
    activityLoadingMore = ref(false),
    activityError = ref(false),
    activityLoadMoreError = ref(false),
    activityExhausted = ref(false),
    messages = ref<Msg[]>([]),
    unread = ref<number>(),
    messageLoading = ref(true),
    messageError = ref(false),
    busy = ref(false)
  let active = true,
    activityRun = 0,
    anchorFrom = 0,
    anchorTo = 0,
    messageRun = 0,
    timer: ReturnType<typeof setInterval>

  const displayCap = computed(() => Math.min(activityTotal.value, MAX_ITEMS))
  const hasMoreActivity = computed(
    () =>
      !activityLoading.value &&
      !activityError.value &&
      !activityExhausted.value &&
      activity.value.length > 0 &&
      activity.value.length < displayCap.value &&
      activityStage.value < LOAD_STAGES.length - 1
  )
  const canCollapseActivity = computed(() => activity.value.length > INITIAL_LIMIT)
  const activitySkeletonCount = computed(() =>
    activityLoading.value
      ? INITIAL_LIMIT
      : Math.max(1, Math.min(2, displayCap.value - activity.value.length))
  )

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
  function mergeActivityRows(
    existing: AuditEvent[],
    incoming: AuditEvent[]
  ): { added: number; merged: AuditEvent[] } {
    const seen = new Set(existing.map((item) => item.id))
    const merged = [...existing]
    let added = 0
    for (const item of incoming) {
      if (merged.length >= MAX_ITEMS) break
      if (seen.has(item.id)) continue
      seen.add(item.id)
      merged.push(item)
      added += 1
    }
    return { added, merged }
  }
  async function loadActivity() {
    const run = ++activityRun
    activity.value = []
    activityTotal.value = 0
    activityStage.value = 0
    activityError.value = false
    activityLoadMoreError.value = false
    activityLoading.value = false
    activityLoadingMore.value = false
    activityExhausted.value = false
    if (!active || !user.info.userId || !kinds.value.length) return
    if (!kinds.value.includes(kind.value)) {
      kind.value = kinds.value[0]!
      return
    }
    activityLoading.value = true
    anchorTo = Date.now()
    anchorFrom = anchorTo - 30 * 86400000
    const initialStage = LOAD_STAGES[0]
    try {
      const result = await getSelfAuditList(kind.value, {
        f: auditProfileFields[kind.value],
        from: anchorFrom,
        to: anchorTo,
        p: initialStage.p,
        s: initialStage.s,
        sort: 'newest',
        time_zone: timezone.value
      })
      if (active && run === activityRun) {
        const rows = result.items.slice(0, INITIAL_LIMIT)
        activity.value = rows
        activityTotal.value = Math.max(result.t ?? result.items.length, rows.length)
        activityExhausted.value = rows.length >= Math.min(activityTotal.value, MAX_ITEMS)
      }
    } catch {
      if (run === activityRun && active) activityError.value = true
    } finally {
      if (run === activityRun) activityLoading.value = false
    }
  }
  async function loadMoreActivity() {
    if (activityLoading.value || activityLoadingMore.value || !hasMoreActivity.value) return
    const nextStage = activityStage.value + 1
    const spec = LOAD_STAGES[nextStage]
    if (!spec) return
    const run = activityRun
    activityLoadingMore.value = true
    activityLoadMoreError.value = false
    try {
      const result = await getSelfAuditList(kind.value, {
        f: auditProfileFields[kind.value],
        from: anchorFrom,
        to: anchorTo,
        p: spec.p,
        s: spec.s,
        sort: 'newest',
        time_zone: timezone.value
      })
      if (!active || run !== activityRun) return
      const { added, merged } = mergeActivityRows(activity.value, result.items)
      activity.value = merged
      activityTotal.value = Math.max(result.t ?? merged.length, merged.length)
      activityStage.value = nextStage
      if (
        added === 0 ||
        merged.length >= Math.min(activityTotal.value, MAX_ITEMS) ||
        nextStage >= LOAD_STAGES.length - 1
      ) {
        activityExhausted.value = true
      }
    } catch {
      if (run === activityRun && active) activityLoadMoreError.value = true
    } finally {
      if (run === activityRun) activityLoadingMore.value = false
    }
  }
  function collapseActivity() {
    if (activityLoading.value || activityLoadingMore.value || !canCollapseActivity.value) return
    activity.value = activity.value.slice(0, INITIAL_LIMIT)
    activityStage.value = 0
    activityLoadMoreError.value = false
    activityExhausted.value = activity.value.length >= Math.min(activityTotal.value, MAX_ITEMS)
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
  <div class="profile-overview">
    <ElCard v-if="canOpenInbox" shadow="never" data-testid="profile-messages">
      <header>
        <h2>
          {{ text('msg.inbox') }}
          <ElTag v-if="unread !== undefined" size="small" data-testid="profile-unread">
            {{ text('msg.count', { count: unread }) }}
          </ElTag>
        </h2>
        <ElButton link type="primary" :disabled="busy" @click="emit('inbox')">{{
          text('profile-center.viewAll')
        }}</ElButton>
      </header>
      <div v-if="messageLoading && unread === undefined" aria-busy="true" aria-hidden="true">
        <div v-for="idx in 3" :key="idx" class="message-preview">
          <ElSkeleton animated style="display: contents">
            <template #template>
              <ElSkeletonItem variant="circle" style="width: 36px; height: 36px; flex: none" />
              <div class="message-preview-copy" style="flex: 1">
                <ElSkeletonItem variant="text" style="width: 68%; height: 15px" />
                <ElSkeletonItem variant="text" style="width: 46%; height: 12px" />
              </div>
              <ElSkeletonItem variant="circle" style="width: 8px; height: 8px; flex: none" />
            </template>
          </ElSkeleton>
        </div>
      </div>
      <ElAlert
        v-else-if="messageError"
        type="error"
        :closable="false"
        :title="text('msg.error')"
      >
        <ElButton @click="loadMessages">{{ text('msg.retry') }}</ElButton>
      </ElAlert>
      <div v-else>
        <ElEmpty v-if="!messages.length" :description="text('msg.empty')" :image-size="60" />
        <button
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
      </footer>
    </ElCard>

    <ElCard
      shadow="never"
      data-testid="profile-activity"
      :aria-busy="activityLoading || activityLoadingMore"
    >
      <header>
        <h2>{{ text('profile-center.recentActivity') }}</h2>
        <ElRadioGroup v-if="kinds.length > 1" v-model="kind" size="small">
          <ElRadioButton v-for="value in kinds" :key="value" :value="value">{{
            text(`profile-center.${value}`)
          }}</ElRadioButton>
        </ElRadioGroup>
        <span v-else-if="kinds.length" class="muted">{{ text(`profile-center.${kind}`) }}</span>
      </header>

      <ElEmpty
        v-if="!kinds.length"
        :description="text('profile-center.noActivityAccess')"
        :image-size="60"
      />
      <ElAlert
        v-else-if="activityError"
        type="error"
        :closable="false"
        :title="text('audit.loadError')"
      >
        <ElButton @click="loadActivity">{{ text('audit.retry') }}</ElButton>
      </ElAlert>
      <template v-else-if="activityLoading || activity.length">
        <ol
          class="activity-timeline"
          :data-testid="activityLoading ? 'profile-activity-skeleton' : undefined"
        >
          <li
            v-for="(row, index) in activity"
            :key="row.id"
            class="activity-row"
            data-testid="profile-event"
            :class="{
              'has-continuation':
                index === activity.length - 1 && (hasMoreActivity || activityLoadingMore)
            }"
          >
            <span
              class="activity-icon"
              :class="auditOutcome(row).replaceAll('_', '-')"
              aria-hidden="true"
            >
              <ArtSvgIcon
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
            </span>
            <div class="activity-copy">
              <div class="activity-heading">
                <div class="activity-title">
                  <span v-if="kind === 'operation' && row.module" class="activity-module">{{
                    text(`audit.modules.${row.module}`)
                  }}</span>
                  <strong>{{ activityTitle(row) }}</strong>
                  <ElTag size="small" :type="auditTag[auditOutcome(row)]">{{
                    text(`audit.${auditOutcome(row)}`)
                  }}</ElTag>
                </div>
                <time>{{ adminDate(row.occurred_at, timezone) }}</time>
              </div>
              <dl class="activity-details">
                <div v-if="kind === 'operation' && row.resource_id">
                  <dt>{{ text('audit.resourceId') }}</dt>
                  <dd>{{ row.resource_id }}</dd>
                </div>
                <div v-else>
                  <dt>{{ text('audit.username') }}</dt>
                  <dd>{{ row.username || text('audit.anonymous') }}</dd>
                </div>
                <div>
                  <dt>{{ text('audit.client') }}</dt>
                  <dd>{{ clientLabel(row.user_agent) }}</dd>
                </div>
                <div>
                  <dt>{{ text('audit.ip') }}</dt>
                  <dd>{{ row.ip || '—' }}</dd>
                </div>
                <div>
                  <dt>{{ text('audit.duration_ms') }}</dt>
                  <dd>{{ row.duration_ms }} ms</dd>
                </div>
              </dl>
              <p v-if="kind === 'operation' && row.path" class="muted">
                {{ row.method }} {{ row.path }} · {{ row.status }}
              </p>
            </div>
          </li>

          <template v-if="activityLoading || activityLoadingMore">
            <li
              v-for="idx in activitySkeletonCount"
              :key="`skeleton-${idx}`"
              class="timeline-skeleton-row"
              data-testid="profile-activity-skeleton-row"
              aria-hidden="true"
            >
              <span class="timeline-skeleton-node" />
              <div class="timeline-skeleton-body">
                <div class="timeline-skeleton-head">
                  <span
                    class="timeline-skeleton-bar"
                    :style="{
                      width: SKELETON_TITLE_WIDTHS[(idx - 1) % SKELETON_TITLE_WIDTHS.length]
                    }"
                  />
                  <span class="timeline-skeleton-bar timeline-skeleton-time" />
                </div>
                <div class="timeline-skeleton-grid">
                  <span class="timeline-skeleton-cell" />
                  <span class="timeline-skeleton-cell" />
                  <span class="timeline-skeleton-cell" />
                  <span class="timeline-skeleton-cell" />
                </div>
                <span v-if="kind === 'operation'" class="timeline-skeleton-request" />
              </div>
            </li>
          </template>
        </ol>

        <div
          v-if="activityLoadMoreError"
          class="load-more-error"
          role="alert"
          data-testid="profile-activity-load-more-error"
        >
          <span>{{ text('profile-center.loadMoreFailed') }}</span>
          <button type="button" class="load-more-retry" @click="loadMoreActivity">
            {{ text('audit.retry') }}
          </button>
        </div>

        <button
          v-if="hasMoreActivity && !activityLoadingMore"
          type="button"
          class="timeline-more-btn"
          data-testid="profile-activity-load-more"
          @click="loadMoreActivity"
        >
          <span class="more-node-circle" aria-hidden="true">
            <ArtSvgIcon icon="lucide:chevron-down" />
          </span>
          <span class="more-node-label">{{ text('profile-center.loadMore') }}</span>
        </button>
      </template>
      <ElEmpty v-else :description="text('profile-center.noActivity')" :image-size="60" />

      <footer v-if="!activityLoading && !activityError && activity.length">
        <span class="muted">
          {{
            activity.length < activityTotal
              ? text('profile-center.activityShownRange', {
                  shown: activity.length,
                  total: activityTotal
                })
              : text('profile-center.activityTotalRange', { total: activityTotal })
          }}
        </span>
        <button
          v-if="canCollapseActivity"
          type="button"
          class="activity-collapse-btn"
          data-testid="profile-activity-collapse"
          :disabled="activityLoadingMore"
          @click="collapseActivity"
        >
          <span>{{ text('profile-center.collapse') }}</span>
          <ArtSvgIcon icon="lucide:chevron-up" aria-hidden="true" />
        </button>
      </footer>
    </ElCard>
  </div>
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
    display: flex;
    align-items: center;
    gap: 8px;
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
  .message-preview {
    display: flex;
    align-items: center;
    justify-content: start;
    gap: 16px;
    width: 100%;
    padding: 18px 0;
    text-align: start;
    border: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: transparent;
    color: var(--el-text-color-primary);
    font-size: 13px;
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
  .activity-timeline {
    padding: 0;
    margin: 0;
    list-style: none;
  }
  .activity-timeline li {
    position: relative;
    display: flex;
    align-items: start;
    gap: 14px;
    padding-bottom: 20px;
    font-size: 13px;
  }
  .activity-timeline li:not(:last-child)::before {
    position: absolute;
    top: 32px;
    bottom: 4px;
    left: 13px;
    width: 1px;
    content: '';
    background: var(--el-border-color-lighter);
  }
  .activity-timeline li.has-continuation::before {
    position: absolute;
    top: 32px;
    bottom: 4px;
    left: 13px;
    width: 1px;
    content: '';
    background: repeating-linear-gradient(
      to bottom,
      var(--el-border-color-lighter) 0,
      var(--el-border-color-lighter) 4px,
      transparent 4px,
      transparent 8px
    );
  }
  .activity-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    color: #24875f;
    background: #2a9e7414;
  }
  .activity-icon.failure {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
  .activity-icon.mfa-challenge {
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
  }
  .activity-copy {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .activity-heading,
  .activity-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .activity-module {
    font-weight: 400;
    color: var(--el-text-color-secondary);
  }
  .activity-details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 8px 12px;
    margin-top: 10px;
  }
  .activity-details dt {
    margin-bottom: 4px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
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
    margin: 8px 0 0;
  }
  .activity-row time,
  .message-preview time {
    flex-shrink: 0;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  @keyframes activity-shimmer {
    0% {
      background-position: -200% 0;
    }
    100% {
      background-position: 200% 0;
    }
  }
  .timeline-skeleton-node,
  .timeline-skeleton-bar,
  .timeline-skeleton-cell,
  .timeline-skeleton-request {
    display: block;
    background: linear-gradient(
      90deg,
      var(--el-fill-color-light) 25%,
      var(--el-fill-color) 50%,
      var(--el-fill-color-light) 75%
    );
    background-size: 200% 100%;
    border-radius: 5px;
    animation: activity-shimmer 1.35s ease-in-out infinite;
  }
  .timeline-skeleton-node {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
  }
  .timeline-skeleton-body {
    flex: 1;
    min-width: 0;
    padding-top: 4px;
  }
  .timeline-skeleton-head {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
  }
  .timeline-skeleton-bar {
    height: 15px;
  }
  .timeline-skeleton-time {
    width: 112px;
    height: 12px;
  }
  .timeline-skeleton-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px 18px;
    margin-top: 12px;
  }
  .timeline-skeleton-cell {
    height: 26px;
  }
  .timeline-skeleton-request {
    height: 30px;
    margin-top: 10px;
  }
  @media (prefers-reduced-motion: reduce) {
    .timeline-skeleton-node,
    .timeline-skeleton-bar,
    .timeline-skeleton-cell,
    .timeline-skeleton-request {
      background: var(--el-fill-color-light);
      animation: none;
    }
  }
  .timeline-more-btn {
    display: flex;
    gap: 14px;
    align-items: center;
    width: calc(100% + 12px);
    padding: 6px 12px 6px 6px;
    margin: -4px -6px 10px;
    color: var(--el-text-color-secondary);
    text-align: left;
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: var(--el-border-radius-base);
    transition:
      background-color 180ms ease,
      color 180ms ease;
  }
  .timeline-more-btn:hover {
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
  }
  .more-node-circle {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    background: var(--el-bg-color);
    border: 1px dashed var(--el-border-color);
    border-radius: 50%;
  }
  .timeline-more-btn:hover .more-node-circle {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary);
  }
  .more-node-label {
    font-size: 12px;
    font-weight: 500;
  }
  .load-more-error {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    margin-bottom: 12px;
    font-size: 12px;
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
    border-radius: var(--el-border-radius-base);
  }
  .load-more-retry {
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    font-size: 12px;
    font-weight: 500;
    color: var(--el-color-danger);
    text-decoration: underline;
    cursor: pointer;
  }
  .activity-collapse-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    cursor: pointer;
  }
  .activity-collapse-btn:hover:not(:disabled) {
    color: var(--el-color-primary);
  }
  .activity-collapse-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  @media (max-width: 650px) {
    .activity-row,
    .message-preview {
      flex-direction: column;
      gap: 6px;
    }
    .timeline-skeleton-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
