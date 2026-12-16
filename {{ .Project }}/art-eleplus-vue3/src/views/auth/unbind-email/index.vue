<script setup lang="ts">
  import { isAxiosError } from 'axios'
  import {
    confirmEmailUnlink,
    inspectEmailUnlink,
    type EmailUnlinkInspectResult
  } from '@/api/auth-service'
  import { isEnabledLanguage, localeKey } from '@/locales/choices'
  import { i18n } from '@/locales/instance'
  import { $t } from '@/locales'
  import { applyPreferences, desktopOptions } from '@/store/art-preferences'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import {
    extractArtLoginPageUI,
    readArtLoginPagePreferences,
    writeArtLoginPagePreferences
  } from '@/utils/art-preferences'

  defineOptions({ name: 'UnbindEmail' })

  type PageState = 'active' | 'done' | 'loading' | 'retry' | 'unavailable'

  interface UnlinkReceipt {
    account?: string
    email?: string
    status: 'done' | 'unavailable'
  }

  const route = useRoute()
  const router = useRouter()

  const state = ref<PageState>('loading')
  const details = ref<EmailUnlinkInspectResult>()
  const doneInfo = ref<{ account: string; email: string }>()
  const loadError = ref('')
  const submitError = ref('')
  const submitting = ref(false)

  let alive = true
  let token = ''

  const accountInitial = computed(() =>
    (details.value?.account?.trim().charAt(0) || '?').toUpperCase()
  )

  function errorCode(cause: unknown): string {
    return isAxiosError(cause) ? cause.response?.data?.error_code || '' : ''
  }

  function errorMessage(cause: unknown, fallback = $t('securityMethods.error')): string {
    if (isAxiosError(cause)) {
      return cause.response?.data?.msg || cause.message || fallback
    }
    return cause instanceof Error && cause.message ? cause.message : fallback
  }

  function recordReceipt(receipt: UnlinkReceipt) {
    token = ''
    state.value = receipt.status
    if (receipt.status === 'done' && receipt.account && receipt.email) {
      doneInfo.value = {
        account: receipt.account,
        email: receipt.email
      }
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState({ ...window.history.state, emailUnlinkResult: receipt }, '')
    }
  }

  function readReceipt(): UnlinkReceipt | undefined {
    if (typeof window === 'undefined') return undefined
    const raw = window.history.state?.emailUnlinkResult
    if (!raw || typeof raw !== 'object') return undefined
    const candidate = raw as Partial<UnlinkReceipt>
    if (candidate.status === 'done' || candidate.status === 'unavailable') {
      return candidate as UnlinkReceipt
    }
    return undefined
  }

  function syncRemoteAppearance(result: EmailUnlinkInspectResult) {
    const localCached = readArtLoginPagePreferences()
    const settingStore = useSettingStore()
    const remoteUI = result.ui_preferences?.art_pc
    if (remoteUI) {
      const remoteMode = remoteUI.theme?.mode
      const remotePrimary = remoteUI.theme?.color_primary
      const remoteLayout = remoteUI.app?.auth_page_layout
      const localMismatch =
        (typeof remoteMode === 'string' &&
          (settingStore.systemThemeMode !== remoteMode ||
            localCached.theme?.mode !== remoteMode)) ||
        (typeof remotePrimary === 'string' &&
          (settingStore.systemThemeColor !== remotePrimary ||
            localCached.theme?.color_primary !== remotePrimary)) ||
        (typeof remoteLayout === 'string' &&
          (desktopOptions.authPageLayout !== remoteLayout ||
            localCached.app?.auth_page_layout !== remoteLayout))
      if (localMismatch) {
        applyPreferences(remoteUI)
        const loginUI = extractArtLoginPageUI(remoteUI)
        if (loginUI.app || loginUI.theme) writeArtLoginPagePreferences(loginUI)
      }
    }
    if (result.language && isEnabledLanguage(result.language)) {
      const nextKey = localeKey(result.language)
      const currentLocale =
        typeof i18n.global.locale === 'string' ? i18n.global.locale : i18n.global.locale.value
      if (currentLocale !== nextKey || localCached.language !== result.language) {
        if (typeof i18n.global.locale !== 'string') i18n.global.locale.value = nextKey
        useUserStore().setLanguage(nextKey)
        writeArtLoginPagePreferences({ language: result.language })
      }
    }
  }

  async function inspect() {
    if (!token) {
      const receipt = readReceipt()
      if (receipt?.status === 'done') {
        if (receipt.account && receipt.email) {
          doneInfo.value = {
            account: receipt.account,
            email: receipt.email
          }
        }
        state.value = 'done'
        return
      }
      state.value = 'unavailable'
      return
    }
    loadError.value = ''
    state.value = 'loading'
    try {
      const result = await inspectEmailUnlink(token)
      if (!alive) return
      syncRemoteAppearance(result)
      details.value = result
      if (result.status === 'active') {
        state.value = 'active'
        return
      }
      recordReceipt({ status: 'unavailable' })
    } catch (error) {
      if (!alive) return
      loadError.value = errorMessage(error)
      state.value = 'retry'
    }
  }

  async function submit() {
    if (submitting.value || !token) return
    submitError.value = ''
    submitting.value = true
    try {
      const res = await confirmEmailUnlink(token)
      if (!alive) return
      if (res.already_confirmed) {
        recordReceipt({ status: 'unavailable' })
        return
      }
      recordReceipt({
        account: details.value?.account,
        email: details.value?.email,
        status: 'done'
      })
    } catch (error) {
      if (!alive) return
      if (errorCode(error) === 'AUTH_UNLINK_INVALID') {
        recordReceipt({ status: 'unavailable' })
        return
      }
      submitError.value = errorMessage(error)
    } finally {
      if (alive) submitting.value = false
    }
  }

  onMounted(async () => {
    const rawHash = route.hash || (typeof window === 'undefined' ? '' : window.location.hash)
    const hashToken = new URLSearchParams(rawHash.slice(1)).get('token') ?? ''
    if (hashToken) {
      token = hashToken
      if (typeof window !== 'undefined') {
        const hash = window.location.hash
        const secondHash = hash.startsWith('#/') ? hash.indexOf('#', 1) : -1
        const cleanHash = secondHash > 0 ? hash.slice(0, secondHash) : ''
        const cleanURL = window.location.pathname + window.location.search + cleanHash
        const nextState =
          window.history.state && typeof window.history.state === 'object'
            ? { ...window.history.state, current: route.path }
            : window.history.state
        window.history.replaceState(nextState, '', cleanURL)
      }
    }
    await inspect()
  })

  onBeforeUnmount(() => {
    alive = false
    token = ''
  })
</script>

<template>
  <div class="auth-page flex w-full h-screen">
    <LoginLeftView />
    <div class="relative flex-1">
      <AuthTopBar />
      <div class="auth-right-wrap">
        <section class="unbind-email-page form" :aria-busy="state === 'loading'">
          <div v-if="state === 'loading'" class="space-y-4" data-testid="unbind-loading">
            <ElSkeleton animated>
              <template #template>
                <ElSkeletonItem variant="h1" style="width: 48%; height: 28px; margin-bottom: 10px" />
                <ElSkeletonItem variant="text" style="width: 78%; height: 16px; margin-bottom: 22px" />
                <ElSkeletonItem
                  variant="rect"
                  style="width: 100%; height: 146px; border-radius: 10px; margin-bottom: 20px"
                />
                <ElSkeletonItem
                  variant="button"
                  style="width: 100%; height: 44px; border-radius: 8px"
                />
              </template>
            </ElSkeleton>
          </div>

          <div v-else-if="state === 'active' && details">
            <h1 class="unbind-title">{{ $t('securityMethods.unlink') }}</h1>
            <p class="unbind-subtitle">{{ $t('securityMethods.unlinkSubtitle') }}</p>

            <div class="summary-card" data-testid="unbind-summary">
              <div class="account-header">
                <div class="account-left">
                  <span class="account-avatar" aria-hidden="true">{{ accountInitial }}</span>
                  <div class="account-meta">
                    <span class="meta-label">{{ $t('securityMethods.account') }}</span>
                    <span class="account-name">{{ details.account }}</span>
                  </div>
                </div>
                <span class="action-pill">{{ $t('securityMethods.unlinkActionBadge') }}</span>
              </div>

              <div class="email-flow">
                <div class="email-row email-row--from">
                  <span class="row-label">{{ $t('securityMethods.recoverCurrentEmail') }}</span>
                  <span class="email-addr">{{ details.email }}</span>
                </div>
                <div class="flow-arrow" aria-hidden="true">↓</div>
                <div class="email-row email-row--to-warn">
                  <span class="row-label">{{ $t('securityMethods.unlinkAfterLabel') }}</span>
                  <span class="email-addr">{{ $t('securityMethods.unlinkAfterValue') }}</span>
                </div>
              </div>
            </div>

            <ElAlert
              v-if="submitError"
              class="mb-4"
              type="error"
              role="alert"
              show-icon
              :closable="false"
              :title="submitError"
            />

            <ElButton
              type="primary"
              size="large"
              class="unbind-submit w-full"
              data-testid="unbind-confirm"
              :loading="submitting"
              @click="submit"
            >
              {{ $t('securityMethods.confirmUnlink') }}
            </ElButton>

            <p class="unbind-footnote">
              <ArtSvgIcon icon="lucide:info" aria-hidden="true" />
              <span>{{ $t('securityMethods.unlinkConsequence') }}</span>
            </p>
          </div>

          <div v-else-if="state === 'done'" class="result-panel" data-testid="unbind-done">
            <div class="result-icon result-icon--success" aria-hidden="true">
              <ArtSvgIcon icon="lucide:check" />
            </div>
            <h1 class="result-title">{{ $t('securityMethods.unlinkDone') }}</h1>
            <p class="result-sub">{{ $t('securityMethods.unlinkDoneSub') }}</p>
            <div v-if="doneInfo" class="result-detail">
              <div class="result-detail-row">
                <span>{{ $t('securityMethods.account') }}</span>
                <span class="mono">{{ doneInfo.account }}</span>
              </div>
              <div class="result-detail-row">
                <span>{{ $t('securityMethods.unlinkRemovedEmail') }}</span>
                <span class="mono">{{ doneInfo.email }}</span>
              </div>
            </div>
            <ElButton
              type="primary"
              size="large"
              class="unbind-submit w-full"
              data-testid="unbind-sign-in"
              @click="router.replace({ name: 'Login' })"
            >
              {{ $t('securityMethods.recoverSignIn') }}
            </ElButton>
          </div>

          <div v-else class="result-panel" data-testid="unbind-unavailable">
            <div class="result-icon result-icon--warn" aria-hidden="true">
              <ArtSvgIcon icon="lucide:triangle-alert" />
            </div>
            <h1 class="result-title">
              {{
                state === 'retry'
                  ? loadError || $t('securityMethods.error')
                  : $t('securityMethods.unlinkUnavailable')
              }}
            </h1>
            <div class="result-actions">
              <ElButton
                v-if="state === 'retry'"
                size="large"
                class="unbind-submit w-full"
                data-testid="unbind-retry"
                @click="inspect"
              >
                {{ $t('securityMethods.retry') }}
              </ElButton>
              <ElButton
                type="primary"
                size="large"
                class="unbind-submit w-full"
                data-testid="unbind-sign-in"
                @click="router.replace({ name: 'Login' })"
              >
                {{ $t('securityMethods.recoverSignIn') }}
              </ElButton>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped src="../login/style.css" />

<style scoped>
  .unbind-email-page {
    width: 100%;
    max-width: 400px;
    margin-inline: auto;
  }

  .unbind-title {
    margin: 0 0 8px;
    font-size: 28px;
    font-weight: 650;
    line-height: 1.3;
    letter-spacing: -0.02em;
  }

  .unbind-subtitle {
    margin: 0 0 24px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

  .summary-card {
    padding: 16px;
    margin-bottom: 24px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }

  .account-header {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 12px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .account-left {
    display: flex;
    gap: 10px;
    align-items: center;
    min-width: 0;
  }

  .account-avatar {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 30px;
    height: 30px;
    font-size: 13px;
    font-weight: 650;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-radius: 50%;
  }

  .account-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .meta-label {
    font-size: 11px;
    line-height: 1.3;
    color: var(--el-text-color-secondary);
  }

  .account-name {
    font-size: 14px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .action-pill {
    flex-shrink: 0;
    padding: 3px 8px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 999px;
  }

  .email-flow {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .email-row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 9px 11px;
    font-size: 13px;
    border-radius: 8px;
  }

  .email-row--from {
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
  }

  .email-row--from .email-addr {
    color: var(--el-text-color-primary);
  }

  .email-row--to-warn {
    background: rgb(245 158 11 / 10%);
    border: 1px solid rgb(245 158 11 / 25%);
  }

  .row-label {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .email-row--to-warn .row-label {
    font-weight: 500;
    color: rgb(245 158 11);
  }

  .email-addr {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
    font-weight: 500;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .email-row--to-warn .email-addr {
    font-family: inherit;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .flow-arrow {
    margin: -3px 0;
    font-size: 12px;
    line-height: 1;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  .unbind-submit {
    height: 44px;
    margin-top: 4px;
    font-size: 14px;
    font-weight: 550;
    border-radius: 8px;
  }

  .unbind-footnote {
    display: flex;
    gap: 7px;
    align-items: flex-start;
    margin: 14px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .unbind-footnote :deep(svg) {
    flex-shrink: 0;
    margin-top: 2px;
    opacity: 0.85;
  }

  .result-panel {
    padding: 12px 0;
    text-align: center;
  }

  .result-icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin: 0 auto 18px;
    font-size: 26px;
    border-radius: 50%;
  }

  .result-icon--success {
    color: rgb(34 197 94);
    background: rgb(22 163 74 / 10%);
    border: 1px solid rgb(22 163 74 / 26%);
  }

  .result-icon--warn {
    color: rgb(245 158 11);
    background: rgb(245 158 11 / 10%);
    border: 1px solid rgb(245 158 11 / 25%);
  }

  .result-title {
    margin: 0 0 8px;
    font-size: 20px;
    font-weight: 650;
    line-height: 1.4;
  }

  .result-sub {
    margin: 0 0 22px;
    font-size: 14px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .result-detail {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    margin-bottom: 22px;
    font-size: 13px;
    text-align: left;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }

  .result-detail-row {
    display: flex;
    gap: 12px;
    justify-content: space-between;
  }

  .result-detail-row span:first-child {
    color: var(--el-text-color-secondary);
  }

  .result-detail-row .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .result-actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 18px;
  }
</style>
