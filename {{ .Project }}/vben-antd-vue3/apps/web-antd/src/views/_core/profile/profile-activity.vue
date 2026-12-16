<script setup lang="ts">
import type { AuditKind, AuditPreview } from '#/api/audit';
import type { LoadFailure } from '#/api/request-error';

import {
  computed,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { IconifyIcon } from '@vben/icons';
import { preferences } from '@vben/preferences';
import { useTimezoneStore, useUserStore } from '@vben/stores';
import { formatDateTime } from '@vben/utils';

import { Card, Empty, Segmented, Tag } from 'ant-design-vue';

import { auditApi, auditProfileFields } from '#/api/audit';
import { loadFailure } from '#/api/request-error';
import LoadWarning from '#/components/load-warning.vue';
import { usePermissions } from '#/composables/use-permissions';
import { $t } from '#/locales';

import {
  auditOutcome,
  clientLabel,
  operationLabel,
  outcomeColor,
} from '../../audit/audit-utils';

const INITIAL_LIMIT = 3;
const MAX_ITEMS = 50;
const SKELETON_TITLE_WIDTHS = ['42%', '34%', '38%'] as const;
// Cumulative stages: 3 -> 6 (+3) -> 10 (+4) -> 20 (+10) -> 50 (+30).
const LOAD_STAGES = [
  { p: 1, s: 3 },
  { p: 2, s: 3 },
  { p: 1, s: 10 },
  { p: 2, s: 10 },
  { p: 1, s: 50 },
] as const;

const user = useUserStore();
const timezone = useTimezoneStore();
const { hasProfileAction } = usePermissions();
const profileAuditActions = {
  login: 'self_login_audit',
  operation: 'self_operation_audit',
} as const;
const kinds = computed(() =>
  (['login', 'operation'] as const).filter((kind) =>
    hasProfileAction(profileAuditActions[kind]),
  ),
);
const kind = ref<AuditKind>('login');
const options = computed(() =>
  kinds.value.map((value) => ({ value, label: $t(`profile-center.${value}`) })),
);
const rows = shallowRef<AuditPreview[]>([]);
const total = ref(0);
const stage = ref(0);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref<LoadFailure>(false);
const loadMoreError = ref<LoadFailure>(false);
const exhausted = ref(false);
let active = true;
let generation = 0;
let anchorFrom = 0;
let anchorTo = 0;

const displayCap = computed(() => Math.min(total.value, MAX_ITEMS));
const hasMore = computed(
  () =>
    !loading.value &&
    !error.value &&
    !exhausted.value &&
    rows.value.length > 0 &&
    rows.value.length < displayCap.value &&
    stage.value < LOAD_STAGES.length - 1,
);
const canCollapse = computed(() => rows.value.length > INITIAL_LIMIT);
const skeletonCount = computed(() =>
  loading.value
    ? INITIAL_LIMIT
    : Math.max(1, Math.min(2, displayCap.value - rows.value.length)),
);

function time(value: number) {
  void timezone.timezone;
  return formatDateTime(value);
}
function title(event: AuditPreview) {
  if (event.operation === 'logout') return $t('audit.operationTypes.logout');
  if (kind.value === 'login' && auditOutcome(event) === 'mfa_challenge')
    return $t('audit.loginAttempt');
  if (kind.value === 'login')
    return $t(
      auditOutcome(event) === 'success'
        ? 'profile-center.loginSuccess'
        : 'profile-center.loginFailure',
    );
  return event.operation
    ? $t(`audit.operationTypes.${event.operation}`)
    : operationLabel(event);
}

function mergeRows(
  existing: AuditPreview[],
  incoming: AuditPreview[],
): { added: number; merged: AuditPreview[] } {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  let added = 0;
  for (const item of incoming) {
    if (merged.length >= MAX_ITEMS) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    added += 1;
  }
  return { added, merged };
}

async function load() {
  const run = ++generation;
  rows.value = [];
  total.value = 0;
  stage.value = 0;
  error.value = false;
  loadMoreError.value = false;
  loading.value = false;
  loadingMore.value = false;
  exhausted.value = false;
  const firstKind = kinds.value[0];
  if (!active || !user.userInfo?.userId || !firstKind) return;
  if (!kinds.value.includes(kind.value)) {
    kind.value = firstKind;
    return;
  }
  loading.value = true;
  anchorTo = Date.now();
  anchorFrom = anchorTo - 30 * 86_400_000;
  const initialStage = LOAD_STAGES[0];
  try {
    const data = await auditApi.listSelf(kind.value, {
      f: auditProfileFields[kind.value],
      from: anchorFrom,
      to: anchorTo,
      p: initialStage.p,
      s: initialStage.s,
      sort: 'newest',
      time_zone: timezone.timezone,
    });
    if (run === generation && active) {
      rows.value = data.items.slice(0, INITIAL_LIMIT);
      total.value = Math.max(data.t ?? data.items.length, rows.value.length);
      exhausted.value = rows.value.length >= Math.min(total.value, MAX_ITEMS);
    }
  } catch (requestError) {
    if (run === generation && active) error.value = loadFailure(requestError);
  } finally {
    if (run === generation) loading.value = false;
  }
}

async function loadMore() {
  if (loading.value || loadingMore.value || !hasMore.value) return;
  const nextStage = stage.value + 1;
  const spec = LOAD_STAGES[nextStage];
  if (!spec) return;
  const run = generation;
  loadingMore.value = true;
  loadMoreError.value = false;
  try {
    const data = await auditApi.listSelf(kind.value, {
      f: auditProfileFields[kind.value],
      from: anchorFrom,
      to: anchorTo,
      p: spec.p,
      s: spec.s,
      sort: 'newest',
      time_zone: timezone.timezone,
    });
    if (run !== generation || !active) return;
    const { added, merged } = mergeRows(rows.value, data.items);
    rows.value = merged;
    total.value = Math.max(data.t ?? merged.length, merged.length);
    stage.value = nextStage;
    if (
      added === 0 ||
      merged.length >= Math.min(total.value, MAX_ITEMS) ||
      nextStage >= LOAD_STAGES.length - 1
    ) {
      exhausted.value = true;
    }
  } catch (requestError) {
    if (run === generation && active) {
      loadMoreError.value = loadFailure(requestError);
    }
  } finally {
    if (run === generation) loadingMore.value = false;
  }
}

function collapse() {
  if (loading.value || loadingMore.value || !canCollapse.value) return;
  rows.value = rows.value.slice(0, INITIAL_LIMIT);
  stage.value = 0;
  loadMoreError.value = false;
  exhausted.value = rows.value.length >= Math.min(total.value, MAX_ITEMS);
}

function deactivate() {
  active = false;
  ++generation;
}
watch(
  [
    kind,
    kinds,
    () => user.userInfo?.userId,
    () => user.userInfo?.username,
    () => preferences.app.locale,
    () => timezone.timezone,
  ],
  () => {
    void load();
  },
);
onMounted(() => {
  void load();
});
onActivated(() => {
  if (!active) {
    active = true;
    void load();
  }
});
onDeactivated(deactivate);
onBeforeUnmount(deactivate);
</script>
<template>
  <Card
    class="profile-panel"
    :body-style="{ padding: 0 }"
    data-testid="profile-activity"
    :aria-busy="loading || loadingMore"
  >
    <template #title>
      <h2>{{ $t('profile-center.recentActivity') }}</h2>
    </template>
    <template #extra>
      <Segmented
        v-if="options.length > 1"
        v-model:value="kind"
        :options="options"
        :aria-label="$t('profile-center.activityType')"
      />
      <span v-else-if="options.length" class="activity-kind">{{
        options[0]?.label
      }}</span>
    </template>
    <div class="activity-body">
      <Empty
        v-if="!kinds.length"
        :image="Empty.PRESENTED_IMAGE_SIMPLE"
        :description="$t('profile-center.noActivityAccess')"
      />
      <LoadWarning
        v-else-if="error"
        :failure="error"
        :retry-label="$t('audit.retry')"
        retry-size="small"
        @retry="load"
      />
      <template v-else-if="loading || rows.length">
        <ol
          class="activity-timeline"
          :data-testid="loading ? 'profile-activity-skeleton' : undefined"
        >
          <li
            v-for="(event, index) in rows"
            :key="event.id"
            data-testid="profile-event"
            :class="{
              'has-continuation':
                index === rows.length - 1 && (hasMore || loadingMore),
            }"
          >
            <span
              class="event-icon"
              :class="auditOutcome(event).replaceAll('_', '-')"
              aria-hidden="true"
            >
              <IconifyIcon
                :icon="
                  auditOutcome(event) === 'mfa_challenge'
                    ? 'lucide:shield'
                    : auditOutcome(event) === 'success'
                      ? kind === 'login'
                        ? 'lucide:log-in'
                        : 'lucide:check'
                      : 'lucide:x'
                "
              />
            </span>
            <div class="event-copy">
              <div class="event-heading">
                <div class="event-title">
                  <span v-if="kind === 'operation'" class="event-module">{{
                    $t(`audit.modules.${event.module}`)
                  }}</span>
                  <span>{{ title(event) }}</span>
                  <Tag :color="outcomeColor[auditOutcome(event)]">
                    {{ $t(`audit.${auditOutcome(event)}`) }}
                  </Tag>
                </div>
                <time>{{ time(event.occurred_at) }}</time>
              </div>
              <dl class="event-details">
                <div v-if="kind === 'operation' && event.resource_id">
                  <dt>{{ $t('audit.resourceId') }}</dt>
                  <dd>{{ event.resource_id }}</dd>
                </div>
                <div v-else>
                  <dt>{{ $t('audit.username') }}</dt>
                  <dd>{{ event.username || $t('audit.anonymous') }}</dd>
                </div>
                <div>
                  <dt>{{ $t('audit.client') }}</dt>
                  <dd>{{ clientLabel(event.user_agent) }}</dd>
                </div>
                <div>
                  <dt>{{ $t('audit.ip') }}</dt>
                  <dd>{{ event.ip || '—' }}</dd>
                </div>
                <div>
                  <dt>{{ $t('audit.duration_ms') }}</dt>
                  <dd>{{ event.duration_ms }} ms</dd>
                </div>
              </dl>
              <div
                v-if="kind === 'operation' && event.path"
                class="event-request"
              >
                <span class="request-method">{{ event.method }}</span>
                <span class="request-path">{{ event.path }}</span>
                <span class="request-status"
                  >{{ $t('audit.httpStatus') }} {{ event.status }}</span
                >
              </div>
              <div v-if="auditOutcome(event) === 'failure'" class="event-error">
                {{ $t('audit.errorInfo') }} ·
                {{ event.error_code || $t('audit.requestFailed') }}
              </div>
            </div>
          </li>
          <template v-if="loading || loadingMore">
            <li
              v-for="idx in skeletonCount"
              :key="`skeleton-${idx}`"
              class="timeline-skeleton-row"
              data-testid="profile-activity-skeleton-row"
              aria-hidden="true"
            >
              <span class="timeline-skeleton-node"></span>
              <div class="timeline-skeleton-body">
                <div class="timeline-skeleton-head">
                  <span
                    class="timeline-skeleton-bar"
                    :style="{
                      width:
                        SKELETON_TITLE_WIDTHS[
                          (idx - 1) % SKELETON_TITLE_WIDTHS.length
                        ],
                    }"
                  ></span>
                  <span
                    class="timeline-skeleton-bar timeline-skeleton-time"
                  ></span>
                </div>
                <div class="timeline-skeleton-grid">
                  <span class="timeline-skeleton-cell"></span>
                  <span class="timeline-skeleton-cell"></span>
                  <span class="timeline-skeleton-cell"></span>
                  <span class="timeline-skeleton-cell"></span>
                </div>
                <span
                  v-if="kind === 'operation'"
                  class="timeline-skeleton-request"
                ></span>
              </div>
            </li>
          </template>
        </ol>

        <div
          v-if="loadMoreError"
          class="load-more-error"
          role="alert"
          data-testid="profile-activity-load-more-error"
        >
          <span>{{ $t('profile-center.loadMoreFailed') }}</span>
          <button type="button" class="load-more-retry" @click="loadMore">
            {{ $t('audit.retry') }}
          </button>
        </div>

        <button
          v-if="hasMore && !loadingMore"
          type="button"
          class="timeline-more-btn"
          data-testid="profile-activity-load-more"
          @click="loadMore"
        >
          <span class="more-node-circle" aria-hidden="true">
            <IconifyIcon icon="lucide:chevron-down" />
          </span>
          <span class="more-node-label">{{ $t('profile-center.loadMore') }}</span>
        </button>
      </template>
      <Empty
        v-else
        :image="Empty.PRESENTED_IMAGE_SIMPLE"
        :description="$t('profile-center.noActivity')"
      />
    </div>
    <div v-if="!loading && !error && rows.length" class="activity-footer">
      <span class="activity-range">
        {{
          rows.length < total
            ? $t('profile-center.activityShownRange', {
                shown: rows.length,
                total,
              })
            : $t('profile-center.activityTotalRange', { total })
        }}
      </span>
      <button
        v-if="canCollapse"
        type="button"
        class="activity-collapse-btn"
        data-testid="profile-activity-collapse"
        :disabled="loadingMore"
        @click="collapse"
      >
        <span>{{ $t('profile-center.collapse') }}</span>
        <IconifyIcon icon="lucide:chevron-up" aria-hidden="true" />
      </button>
    </div>
  </Card>
</template>
<style scoped>
h2 {
  margin: 0;
}

.activity-kind,
.activity-range {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--muted-foreground));
}

.activity-body {
  min-height: 200px;
  padding: 6px 24px 4px;
}

.activity-timeline {
  padding: 0;
  margin: 0;
  list-style: none;
}

.activity-timeline li {
  position: relative;
  display: flex;
  gap: 14px;
  padding-bottom: 20px;
}

.activity-timeline li:not(:last-child)::before {
  position: absolute;
  top: 32px;
  bottom: 4px;
  left: 13px;
  width: 1px;
  content: '';
  background: hsl(var(--border));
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
    hsl(var(--border)) 0,
    hsl(var(--border)) 4px,
    transparent 4px,
    transparent 8px
  );
}

.event-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  color: #24875f;
  background: #2a9e7414;
  border-radius: 50%;
}

.event-icon.failure {
  color: #d03e50;
  background: #d03e5012;
}

.dark .event-icon {
  color: #7ad7b3;
}

.dark .event-icon.failure {
  color: #ff8fa1;
}

.event-icon.mfa-challenge {
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted));
}

.event-copy {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}

.event-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  align-items: baseline;
  justify-content: space-between;
  font-size: 14px;
}

.event-title {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-weight: 500;
}

.event-module {
  font-weight: 400;
  color: hsl(var(--muted-foreground));
}

.event-heading time {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--muted-foreground));
}

.event-title :deep(.ant-tag) {
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
}

.event-details {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 18px;
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.6;
}

.event-details > div {
  min-width: 0;
}

.event-details dt {
  color: hsl(var(--muted-foreground));
}

.event-details dd {
  margin: 2px 0 0;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.event-request {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  padding: 6px 10px;
  margin-top: 10px;
  font-size: 12px;
  background: hsl(var(--muted) / 50%);
  border-radius: var(--radius);
}

.request-method {
  font-weight: 600;
}

.request-path {
  min-width: 0;
  overflow-wrap: anywhere;
}

.request-status {
  margin-left: auto;
  color: hsl(var(--muted-foreground));
}

.event-error {
  margin-top: 8px;
  font-size: 12px;
  color: hsl(var(--destructive));
  overflow-wrap: anywhere;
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
    hsl(var(--foreground) / 5%) 25%,
    hsl(var(--foreground) / 11%) 50%,
    hsl(var(--foreground) / 5%) 75%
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
    background: hsl(var(--foreground) / 7%);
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
  color: hsl(var(--muted-foreground));
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: calc(var(--radius) * 1.25);
  transition:
    background-color 180ms ease,
    color 180ms ease;
}

.timeline-more-btn:hover {
  color: hsl(var(--foreground));
  background: hsl(var(--foreground) / 4%);
}

.timeline-more-btn:focus-visible {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 1px;
}

.more-node-circle {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  font-size: 13px;
  color: hsl(var(--muted-foreground));
  background: hsl(var(--card));
  border: 1px dashed hsl(var(--foreground) / 24%);
  border-radius: 50%;
  transition:
    border-color 180ms ease,
    color 180ms ease,
    background-color 180ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.timeline-more-btn:hover .more-node-circle {
  color: hsl(var(--primary-text, var(--primary)));
  background: hsl(var(--primary) / 10%);
  border-color: hsl(var(--primary));
  transform: translateY(1px);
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
  color: hsl(var(--destructive));
  background: hsl(var(--destructive) / 8%);
  border-radius: var(--radius);
}

.load-more-retry {
  flex: none;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  color: hsl(var(--destructive));
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.activity-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 24px;
  border-top: 1px solid hsl(var(--border));
}

.activity-collapse-btn {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 2px 6px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: calc(var(--radius) * 0.75);
  transition:
    color 150ms ease,
    background-color 150ms ease;
}

.activity-collapse-btn:hover:not(:disabled) {
  color: hsl(var(--foreground));
  background: hsl(var(--foreground) / 5%);
}

.activity-collapse-btn:disabled {
  cursor: default;
  opacity: 0.5;
}

@media (max-width: 1100px) {
  .event-details,
  .timeline-skeleton-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .activity-body {
    padding-inline: 18px;
  }
}
</style>
