<script setup lang="ts">
  import { ref, computed, nextTick, watch } from 'vue'
  import { $t } from '@/locales'
  import { useMenuStore } from '@/store/modules/menu'
  import { useUserStore } from '@/store/modules/user'
  import { usePermissions } from '@/composables/use-permissions'
  import type { AppRouteRecord } from '@/types/router'
  import { formatMenuTitle } from '@/utils/router'
  import ProfileOverview from './ProfileOverview.vue'
  import InboxFeed from '@/views/msg/InboxFeed.vue'
  const { hasPage, hasAllPermissions } = usePermissions()
  const menuStore = useMenuStore()
  const user = useUserStore(),
    route = useRoute(),
    tab = ref(
      ['overview', 'account', 'security'].includes(String(route.query.tab)) ||
        route.query.recover === 'totp' ||
        route.query.focus === 'email'
        ? route.query.recover === 'totp' || route.query.focus === 'email'
          ? 'security'
          : String(route.query.tab)
        : 'overview'
    ),
    inbox = ref(false),
    inboxMessageId = ref<number>(),
    inboxMessageTitle = ref(''),
    unread = ref<number>()
  const text = (key: string) => $t(`pc.profile-center.${key}`)
  const tabIcons = {
    overview: 'lucide:layout-grid',
    account: 'lucide:contact-round',
    security: 'lucide:shield-check'
  }
  const tabs = Object.keys(tabIcons) as (keyof typeof tabIcons)[]
  watch(
    [() => route.query.tab, () => route.query.recover, () => route.query.focus],
    ([target, recover, focus]) => {
      if (target === 'security' || recover === 'totp' || focus === 'email') tab.value = 'security'
    }
  )
  const canOpenInbox = computed(() => hasPage('/msg/inbox'))
  watch([canOpenInbox, () => user.info.userId], () => {
    inbox.value = false
    unread.value = undefined
  })
  function visibleFeatures(items: AppRouteRecord[]): AppRouteRecord[] {
    return items.flatMap((item) => {
      if (item.meta.isHide || item.meta.disabled) return []
      if (item.children?.length) return visibleFeatures(item.children)
      return item.path !== '/msg/inbox' && hasPage(item.path) ? [item] : []
    })
  }
  const features = computed(() => visibleFeatures(menuStore.menuList))
  let inboxTrigger: HTMLElement | undefined
  function openInbox(id?: number, title = '') {
    inboxTrigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    inboxMessageId.value = id
    inboxMessageTitle.value = title
    inbox.value = true
  }
  function restoreInboxFocus() {
    if (inboxTrigger?.isConnected) inboxTrigger.focus({ preventScroll: true })
  }
  async function move(event: KeyboardEvent) {
    const offset = (
      { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
    )[event.key]
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : offset === undefined
            ? -1
            : (tabs.findIndex((value) => value === tab.value) + offset + tabs.length) % tabs.length
    if (next < 0) return
    event.preventDefault()
    tab.value = tabs[next]
    await nextTick()
    document.getElementById(`profile-tab-${tab.value}`)?.focus()
  }
</script>
<template>
  <div class="profile-center" data-testid="profile-center"
    ><ElCard shadow="never" class="profile-identity" data-testid="profile-identity"
      ><div class="identity-top"
        ><ElAvatar :size="76" :src="user.info.avatar" class="identity-avatar">{{
          user.info.userName?.slice(0, 1).toLocaleUpperCase()
        }}</ElAvatar
        ><h2>{{ user.info.userName }}</h2
        ><ElTag v-if="user.info.role">{{ user.info.role.name }}</ElTag
        ><code><ArtSvgIcon icon="lucide:fingerprint" />{{ user.info.code || '—' }}</code
        ><ElButton
          v-if="canOpenInbox"
          type="primary"
          class="identity-inbox"
          data-testid="profile-open-inbox"
          :aria-label="text('openInbox')"
          @click="openInbox()"
          ><ArtSvgIcon icon="lucide:mail" />{{ $t('pc.msg.inbox') }}
          <span v-if="unread" class="identity-inbox-count">{{ unread > 99 ? '99+' : unread }}</span>
        </ElButton></div
      ><dl>
        <div
          ><dt>{{ $t('profile.fields.username') }}</dt
          ><dd>{{ user.info.userName || '—' }}</dd></div
        >
        <div
          ><dt>{{ text('accountId') }}</dt
          ><dd>{{ user.info.userId }}</dd></div
        >
        <div>
          <dt>{{ text('permissionScope') }}</dt>
          <dd>{{ text(hasAllPermissions ? 'allPermissions' : 'assignedPermissions') }}</dd>
        </div> </dl
      ><nav
        role="tablist"
        aria-orientation="vertical"
        :aria-label="$t('profile.title')"
        @keydown="move"
        ><button
          v-for="value in tabs"
          :id="`profile-tab-${value}`"
          :key="value"
          type="button"
          role="tab"
          :aria-selected="tab === value"
          :aria-controls="`profile-panel-${value}`"
          :tabindex="tab === value ? 0 : -1"
          @click="tab = value"
          ><ArtSvgIcon :icon="tabIcons[value]" />{{ text(value) }}</button
        ></nav
      ></ElCard
    ><div class="profile-content"
      ><section
        v-show="tab === 'overview'"
        id="profile-panel-overview"
        role="tabpanel"
        aria-labelledby="profile-tab-overview"
        ><ProfileOverview @inbox="openInbox" @count="unread = $event" /></section
      ><section
        v-if="tab !== 'overview'"
        :id="`profile-panel-${tab}`"
        role="tabpanel"
        :aria-labelledby="`profile-tab-${tab}`"
        ><ElCard v-if="tab === 'account'" shadow="never" data-testid="profile-account"
          ><h2>{{ text('account') }}</h2>
          <dl class="account-facts">
            <div>
              <dt>{{ $t('profile.fields.username') }}</dt>
              <dd>{{ user.info.userName || '—' }}</dd>
            </div>
            <div>
              <dt>{{ $t('profile.fields.role') }}</dt>
              <dd>
                <ElTag v-if="user.info.role">{{ user.info.role.name }}</ElTag>
                <span v-else>—</span>
              </dd>
            </div>
            <div>
              <dt>{{ text('accountId') }}</dt>
              <dd>{{ user.info.userId || '—' }}</dd>
            </div>
            <div>
              <dt>{{ text('accountCode') }}</dt>
              <dd>{{ user.info.code || '—' }}</dd>
            </div>
          </dl>
          <div v-if="features.length || canOpenInbox" class="account-access">
            <h3>{{ text('accessibleFeatures') }}</h3>
            <div class="feature-tags">
              <ElTag v-for="menu in features" :key="menu.path" effect="plain">
                {{ formatMenuTitle(menu.meta.title) }}
              </ElTag>
              <ElTag v-if="canOpenInbox" effect="plain">{{ $t('pc.msg.inbox') }}</ElTag>
            </div>
          </div>
        </ElCard>
        <ElCard v-else shadow="never" :body-style="{ padding: '0' }">
          <header class="security-panel-heading"
            ><h2>{{ text('security') }}</h2></header
          >
          <slot />
        </ElCard>
      </section> </div
    ><ElDrawer
      v-model="inbox"
      :show-close="false"
      :title="$t('pc.msg.feedCenter')"
      size="min(640px,100vw)"
      destroy-on-close
      @closed="restoreInboxFocus"
      ><InboxFeed
        v-if="inbox"
        v-model:message-id="inboxMessageId"
        :message-title="inboxMessageTitle"
        @close="inbox = false" /></ElDrawer
  ></div>
</template>
<style scoped>
  .profile-center {
    display: grid;
    grid-template-columns: 248px minmax(0, 1fr);
    align-items: start;
    gap: 22px;
    max-width: 1560px;
    margin-inline: auto;
  }
  .profile-identity {
    border-top: 4px solid var(--el-color-primary);
  }
  .identity-top {
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 14px;
  }
  .identity-top h2,
  .profile-content h2 {
    max-width: 100%;
    overflow-wrap: anywhere;
    font-size: 21px;
    font-weight: 600;
  }
  .identity-top :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.4;
    padding: 4px 8px;
  }
  .identity-top code {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    overflow-wrap: anywhere;
    color: var(--el-text-color-secondary);
  }
  .identity-top code :deep(svg) {
    flex: none;
  }
  .identity-avatar {
    font-size: 32px;
  }
  .identity-inbox {
    width: 100%;
  }
  .identity-inbox > :deep(span) {
    gap: 6px;
  }
  .identity-inbox-count {
    min-width: 18px;
    padding-inline: 5px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--art-primary-fg, #ffffff) 22%, transparent);
    color: var(--art-primary-fg, #ffffff);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
  }
  .profile-identity dl {
    display: grid;
    gap: 14px;
    margin: 22px 0;
    padding: 18px 0;
    border-top: 1px solid var(--el-border-color-lighter);
    border-bottom: 1px solid var(--el-border-color-lighter);
    font-size: 13px;
  }
  .profile-identity dl div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    overflow-wrap: anywhere;
  }
  .profile-identity dt {
    flex: none;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
  .profile-identity dd {
    margin: 0;
    text-align: end;
  }
  .profile-identity nav {
    display: grid;
    gap: 8px;
  }
  .profile-identity nav button {
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: start;
    padding: 13px;
    border: 0;
    border-radius: var(--el-border-radius-base);
    background: transparent;
    color: var(--el-text-color-primary);
    cursor: pointer;
    font-size: 13px;
  }
  .profile-identity nav button[aria-selected='true'] {
    background: var(--el-color-primary-light-9);
    color: var(--art-primary-text, var(--el-color-primary));
  }
  .profile-identity nav button:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
  .profile-content {
    min-width: 0;
  }
  .account-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px;
    margin: 28px 0;
  }
  .account-facts dt {
    margin-bottom: 8px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }
  .account-facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .account-access {
    padding-top: 24px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
  .account-access h3 {
    font-weight: 500;
  }
  .feature-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
  .security-panel-heading {
    padding: 22px 26px 18px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }
  .security-panel-heading h2 {
    font-size: 18px;
  }
  @media (max-width: 500px) {
    .account-facts {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 900px) {
    .profile-center {
      grid-template-columns: 1fr;
    }
    .profile-identity nav {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
