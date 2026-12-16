<script setup lang="ts">
import type { FormInstance, FormProps } from 'ant-design-vue';

import type { EmailRecoveryInspectResult } from '#/api/core/auth';

import type { LoginPagePreferences } from '#/store/login-page-preferences';

import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useId,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { VbenInputPassword, VbenPasswordStrength } from '@vben/common-ui';
import { LOGIN_PATH } from '@vben/constants';
import { loadLocaleMessages } from '@vben/locales';
import { preferences, updatePreferences } from '@vben/preferences';

import {
  Alert,
  Button,
  Form,
  FormItem,
  Skeleton,
} from 'ant-design-vue';

import {
  confirmEmailRecoveryApi,
  inspectEmailRecoveryApi,
} from '#/api/core/auth';
import { requestErrorMessage } from '#/api/request-error';
import { $t } from '#/locales';
import { resolveCatalogLocale } from '#/locales/catalog';
import {
  getLoginPagePreferences,
  updateLoginPagePreferences,
} from '#/store/login-page-preferences';
import { applyUIPreferences } from '#/store/ui-preferences-contract';
import { isValidUserPassword } from '#/user-validation';

type PageState = 'active' | 'done' | 'loading' | 'retry' | 'unavailable';

interface RecoveryReceipt {
  account?: string;
  restoredEmail?: string;
  status: 'done' | 'unavailable';
}

const route = useRoute();
const router = useRouter();

const state = ref<PageState>('loading');
const details = ref<EmailRecoveryInspectResult>();
const doneInfo = ref<{ account: string; restoredEmail: string }>();
const loadError = ref<unknown>();
const submitError = ref('');
const submitting = ref(false);
const form = reactive({
  confirmPassword: '',
  newPassword: '',
});

const formRef = ref<FormInstance>();
const errorId = useId();
const validationErrors = reactive<Record<string, string[]>>({});
const onValidate: NonNullable<FormProps['onValidate']> = (
  name,
  valid,
  messages,
) => {
  validationErrors[String(name)] = valid ? [] : (messages ?? []);
};
function validateField(field: 'confirmPassword' | 'newPassword') {
  void formRef.value?.validateFields([field]).catch(() => {});
}
function clearFieldValidation(field: 'confirmPassword' | 'newPassword') {
  if (validationErrors[field]?.length) {
    validateField(field);
  }
}

let alive = true;
let token = '';

const accountInitial = computed(() =>
  (details.value?.account?.trim().charAt(0) || '?').toUpperCase(),
);

const actionLabel = computed(() =>
  details.value?.action === 'unbind'
    ? $t('email-auth.recoverActionUnbind')
    : $t('email-auth.recoverActionChange'),
);

const isUnbind = computed(
  () => details.value?.action === 'unbind' || !details.value?.current_email,
);

const rules = computed<FormProps['rules']>(() => ({
  newPassword: [
    {
      validator: async (_rule: unknown, value: string) => {
        if (!isValidUserPassword(value || '')) {
          throw new Error($t('app.validation.password'));
        }
      },
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    {
      validator: async (_rule: unknown, value: string) => {
        if (!value || value !== form.newPassword) {
          throw new Error($t('page.profile.password.passwordMismatch'));
        }
      },
      trigger: 'blur',
    },
  ],
}));

function errorCode(cause: unknown): string {
  return (
    (cause as { response?: { data?: { error_code?: string } } })?.response?.data
      ?.error_code ?? ''
  );
}

function recordReceipt(receipt: RecoveryReceipt) {
  token = '';
  state.value = receipt.status;
  if (receipt.status === 'done' && receipt.account && receipt.restoredEmail) {
    doneInfo.value = {
      account: receipt.account,
      restoredEmail: receipt.restoredEmail,
    };
  }
  if (typeof window !== 'undefined') {
    window.history.replaceState(
      { ...window.history.state, emailRecoveryResult: receipt },
      '',
    );
  }
}

function readReceipt(): RecoveryReceipt | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = window.history.state?.emailRecoveryResult;
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<RecoveryReceipt>;
  if (candidate.status === 'done' || candidate.status === 'unavailable') {
    return candidate as RecoveryReceipt;
  }
  return undefined;
}

async function syncRemoteAppearance(result: EmailRecoveryInspectResult) {
  const localCached = getLoginPagePreferences();
  const remoteUI = result.ui_preferences?.vben_pc;
  if (remoteUI) {
    const remoteMode = remoteUI.theme?.mode;
    const remoteBuiltin = remoteUI.theme?.builtin_type;
    const remotePrimary = remoteUI.theme?.color_primary;
    const remoteLayout = remoteUI.app?.auth_page_layout;
    const localMismatch =
      !localCached ||
      (typeof remoteMode === 'string' &&
        (preferences.theme.mode !== remoteMode ||
          localCached.theme?.mode !== remoteMode)) ||
      (typeof remoteBuiltin === 'string' &&
        (preferences.theme.builtinType !== remoteBuiltin ||
          localCached.theme?.builtinType !== remoteBuiltin)) ||
      (typeof remotePrimary === 'string' &&
        (preferences.theme.colorPrimary !== remotePrimary ||
          localCached.theme?.colorPrimary !== remotePrimary)) ||
      (typeof remoteLayout === 'string' &&
        (preferences.app.authPageLayout !== remoteLayout ||
          localCached.app?.authPageLayout !== remoteLayout));
    if (localMismatch) {
      applyUIPreferences(remoteUI);
      const nextTheme: NonNullable<LoginPagePreferences['theme']> = {};
      if (typeof remoteMode === 'string' && remoteMode) {
        nextTheme.mode = remoteMode as NonNullable<
          LoginPagePreferences['theme']
        >['mode'];
      }
      if (typeof remoteBuiltin === 'string' && remoteBuiltin) {
        nextTheme.builtinType = remoteBuiltin as NonNullable<
          LoginPagePreferences['theme']
        >['builtinType'];
      }
      if (typeof remotePrimary === 'string' && remotePrimary) {
        nextTheme.colorPrimary = remotePrimary;
      }
      updateLoginPagePreferences({
        ...(typeof remoteLayout === 'string' && remoteLayout
          ? {
              app: {
                authPageLayout: remoteLayout as NonNullable<
                  LoginPagePreferences['app']
                >['authPageLayout'],
              },
            }
          : {}),
        ...(Object.keys(nextTheme).length > 0 ? { theme: nextTheme } : {}),
      });
    }
  }
  if (result.language) {
    const nextLocale = resolveCatalogLocale(result.language);
    if (
      nextLocale &&
      (preferences.app.locale !== nextLocale ||
        localCached?.app?.locale !== nextLocale)
    ) {
      await loadLocaleMessages(nextLocale).catch(() => {});
      if (!alive) return;
      updatePreferences({ app: { locale: nextLocale } });
      updateLoginPagePreferences({ app: { locale: nextLocale } });
    }
  }
}

async function inspect() {
  if (!token) {
    const receipt = readReceipt();
    if (receipt?.status === 'done') {
      if (receipt.account && receipt.restoredEmail) {
        doneInfo.value = {
          account: receipt.account,
          restoredEmail: receipt.restoredEmail,
        };
      }
      state.value = 'done';
      return;
    }
    state.value = 'unavailable';
    return;
  }
  loadError.value = undefined;
  state.value = 'loading';
  try {
    const result = await inspectEmailRecoveryApi(token);
    if (!alive) return;
    await syncRemoteAppearance(result);
    if (!alive) return;
    details.value = result;
    if (result.status === 'active') {
      state.value = 'active';
      return;
    }
    recordReceipt({ status: 'unavailable' });
  } catch (error) {
    if (!alive) return;
    loadError.value = error;
    state.value = 'retry';
  }
}

async function submit() {
  if (submitting.value || !token) return;
  submitError.value = '';
  submitting.value = true;
  try {
    const res = await confirmEmailRecoveryApi({
      new_password: form.newPassword,
      token,
    });
    if (!alive) return;
    form.newPassword = '';
    form.confirmPassword = '';
    recordReceipt({
      account: res.account,
      restoredEmail: res.restored_email,
      status: 'done',
    });
  } catch (error) {
    if (!alive) return;
    const code = errorCode(error);
    if (code === 'AUTH_EMAIL_RECOVERY_INVALID') {
      recordReceipt({ status: 'unavailable' });
      return;
    }
    if (code === 'AUTH_EMAIL_RECOVERY_CONFLICT') {
      submitError.value = $t('email-auth.recoverConflict');
      return;
    }
    if (code === 'AUTH_EMAIL_RECOVERY_ACCOUNT_UNAVAILABLE') {
      submitError.value = $t('email-auth.recoverAccountUnavailable');
      return;
    }
    submitError.value = requestErrorMessage(
      error,
      $t('email-auth.requestFailed'),
    );
  } finally {
    if (alive) submitting.value = false;
  }
}

onMounted(async () => {
  const rawHash =
    route.hash || (typeof window === 'undefined' ? '' : window.location.hash);
  const hashToken = new URLSearchParams(rawHash.slice(1)).get('token') ?? '';
  if (hashToken) {
    token = hashToken;
    // Strip the secret fragment in place without triggering AuthPageLayout's
    // `:key="route.fullPath"` + `<Transition mode="out-in">` remount.
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      const secondHash = hash.startsWith('#/') ? hash.indexOf('#', 1) : -1;
      const cleanHash = secondHash > 0 ? hash.slice(0, secondHash) : '';
      const cleanURL =
        window.location.pathname + window.location.search + cleanHash;
      const nextState =
        window.history.state && typeof window.history.state === 'object'
          ? { ...window.history.state, current: route.path }
          : window.history.state;
      window.history.replaceState(nextState, '', cleanURL);
    }
  }
  await inspect();
});

onBeforeUnmount(() => {
  alive = false;
  token = '';
  form.newPassword = '';
  form.confirmPassword = '';
});
</script>

<template>
  <section class="recover-email-page" :aria-busy="state === 'loading'">
    <div v-if="state === 'loading'" class="space-y-4" data-testid="recover-loading">
      <Skeleton :title="{ width: '48%' }" :paragraph="{ rows: 1 }" active />
      <Skeleton :title="false" :paragraph="{ rows: 3 }" active />
      <Skeleton.Button block active />
    </div>

    <div v-else-if="state === 'active' && details">
      <h1 class="recover-title">{{ $t('email-auth.recoverTitle') }}</h1>
      <p class="recover-subtitle">{{ $t('email-auth.recoverSubtitle') }}</p>

      <div class="summary-card" data-testid="recover-summary">
        <div class="account-header">
          <div class="account-left">
            <span class="account-avatar" aria-hidden="true">{{ accountInitial }}</span>
            <div class="account-meta">
              <span class="meta-label">{{ $t('email-auth.account') }}</span>
              <span class="account-name">{{ details.account }}</span>
            </div>
          </div>
          <span class="action-pill">{{ actionLabel }}</span>
        </div>

        <div class="email-flow">
          <div class="email-row email-row--from">
            <span class="row-label">{{ $t('email-auth.recoverCurrentEmail') }}</span>
            <span class="email-addr" :class="{ 'is-unbound': isUnbind }">
              {{ isUnbind ? $t('email-auth.recoverUnbound') : details.current_email }}
            </span>
          </div>
          <div class="flow-arrow" aria-hidden="true">↓</div>
          <div class="email-row email-row--to">
            <span class="row-label">{{ $t('email-auth.recoverRestoreTo') }}</span>
            <span class="email-addr">{{ details.restore_email }}</span>
          </div>
        </div>
      </div>

      <Alert
        v-if="submitError"
        class="mb-4"
        type="error"
        show-icon
        :message="submitError"
      />

      <Form
        ref="formRef"
        class="recover-form"
        :model="form"
        :rules="rules"
        layout="vertical"
        @finish="submit"
        @validate="onValidate"
      >
        <FormItem
          name="newPassword"
          :label="$t('page.profile.password.newPassword')"
        >
          <VbenInputPassword
            v-model="form.newPassword"
            class="h-11"
            autocomplete="new-password"
            :aria-invalid="!!validationErrors.newPassword?.length"
            :aria-describedby="
              validationErrors.newPassword?.length
                ? `${errorId}-newPassword`
                : undefined
            "
            :placeholder="$t('page.profile.password.newPassword')"
            :disabled="submitting"
            @blur="validateField('newPassword')"
            @input="clearFieldValidation('newPassword')"
          />
          <template v-if="validationErrors.newPassword?.length" #help>
            <span :id="`${errorId}-newPassword`">{{
              validationErrors.newPassword?.join(' ')
            }}</span>
          </template>
          <VbenPasswordStrength
            v-if="form.newPassword"
            class="mt-2"
            :password="form.newPassword"
          />
        </FormItem>

        <FormItem
          name="confirmPassword"
          :label="$t('page.profile.password.confirmPassword')"
        >
          <VbenInputPassword
            v-model="form.confirmPassword"
            class="h-11"
            autocomplete="new-password"
            :aria-invalid="!!validationErrors.confirmPassword?.length"
            :aria-describedby="
              validationErrors.confirmPassword?.length
                ? `${errorId}-confirmPassword`
                : undefined
            "
            :placeholder="$t('page.profile.password.confirmPassword')"
            :disabled="submitting"
            @blur="validateField('confirmPassword')"
            @input="clearFieldValidation('confirmPassword')"
          />
          <template v-if="validationErrors.confirmPassword?.length" #help>
            <span :id="`${errorId}-confirmPassword`">{{
              validationErrors.confirmPassword?.join(' ')
            }}</span>
          </template>
        </FormItem>

        <Button
          type="primary"
          html-type="submit"
          block
          class="recover-submit"
          data-testid="recover-confirm"
          :loading="submitting"
        >
          {{ $t('email-auth.recoverConfirm') }}
        </Button>

        <p class="recover-footnote">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
          <span>{{ $t('email-auth.recoverConsequence') }}</span>
        </p>
      </Form>
    </div>

    <div v-else-if="state === 'done'" class="result-panel" data-testid="recover-done">
      <div class="result-icon result-icon--success" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>
      <h1 class="result-title">{{ $t('email-auth.recoverDone') }}</h1>
      <p class="result-sub">{{ $t('email-auth.recoverDoneSub') }}</p>
      <div v-if="doneInfo" class="result-detail">
        <div class="result-detail-row">
          <span>{{ $t('email-auth.account') }}</span>
          <span class="mono">{{ doneInfo.account }}</span>
        </div>
        <div class="result-detail-row">
          <span>{{ $t('email-auth.recoverRestoredEmail') }}</span>
          <span class="mono">{{ doneInfo.restoredEmail }}</span>
        </div>
      </div>
      <Button
        type="primary"
        block
        class="recover-submit"
        @click="router.replace({ path: LOGIN_PATH })"
      >
        {{ $t('email-auth.recoverSignIn') }}
      </Button>
    </div>

    <div v-else class="result-panel" data-testid="recover-unavailable">
      <div class="result-icon result-icon--warn" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
          <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        </svg>
      </div>
      <h1 class="result-title">
        {{
          state === 'retry'
            ? requestErrorMessage(loadError)
            : $t('email-auth.recoverUnavailable')
        }}
      </h1>
      <div class="result-actions">
        <Button
          v-if="state === 'retry'"
          block
          class="recover-submit"
          data-testid="recover-retry"
          @click="inspect"
        >
          {{ $t('verification.retry') }}
        </Button>
        <Button
          type="primary"
          block
          class="recover-submit"
          @click="router.replace({ path: LOGIN_PATH })"
        >
          {{ $t('email-auth.recoverSignIn') }}
        </Button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.recover-email-page {
  width: 100%;
  max-width: 400px;
  margin-inline: auto;
}

.recover-title {
  margin: 0 0 8px;
  font-size: 28px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.02em;
}

.recover-subtitle {
  margin: 0 0 24px;
  font-size: 14px;
  line-height: 1.5;
  color: hsl(var(--muted-foreground));
}

.summary-card {
  padding: 16px;
  margin-bottom: 24px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
}

.account-header {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid hsl(var(--border));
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
  color: hsl(var(--primary-text, var(--primary)));
  background: hsl(var(--primary) / 14%);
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
  color: hsl(var(--muted-foreground));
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
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted) / 50%);
  border: 1px solid hsl(var(--border));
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
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted) / 45%);
}

.email-row--from .email-addr {
  text-decoration: line-through;
  text-decoration-color: hsl(var(--muted-foreground) / 45%);
}

.email-row--from .email-addr.is-unbound {
  font-style: italic;
  text-decoration: none;
}

.email-row--to {
  background: rgb(22 163 74 / 10%);
  border: 1px solid rgb(22 163 74 / 26%);
}

.row-label {
  flex-shrink: 0;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.email-row--to .row-label {
  font-weight: 500;
  color: rgb(34 197 94);
}

.email-addr {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  font-weight: 500;
  text-align: right;
  overflow-wrap: anywhere;
}

.email-row--to .email-addr {
  font-weight: 600;
  color: hsl(var(--foreground));
}

.flow-arrow {
  margin: -3px 0;
  font-size: 12px;
  line-height: 1;
  color: hsl(var(--muted-foreground));
  text-align: center;
}

.recover-form :deep(input[aria-invalid='true']) {
  border-color: hsl(var(--destructive));
}

.recover-submit {
  height: 44px;
  margin-top: 4px;
  font-size: 14px;
  font-weight: 550;
  border-radius: 8px;
}

.recover-footnote {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  margin: 14px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: hsl(var(--muted-foreground));
}

.recover-footnote svg {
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
  color: hsl(var(--muted-foreground));
}

.result-detail {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  margin-bottom: 22px;
  font-size: 13px;
  text-align: left;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
}

.result-detail-row {
  display: flex;
  gap: 12px;
  justify-content: space-between;
}

.result-detail-row span:first-child {
  color: hsl(var(--muted-foreground));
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
