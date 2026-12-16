<script setup lang="ts">
import type { EmailChangeStatus } from '#/api/core/auth';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  watch,
} from 'vue';

import { VbenInput, VbenInputPassword } from '@vben/common-ui';
import {
  ArrowRightLeft,
  Check,
  ChevronRight,
  Info,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from '@vben/icons';

import {
  Alert,
  Button,
  message,
  Modal,
  Skeleton,
} from 'ant-design-vue';

import {
  changeEmailApi,
  getEmailChangeStatusApi,
  getMailboxCooldownApi,
  sendChangeEmailCodeApi,
  sendSensitiveEmailApi,
  verifyEmailChangeApi,
} from '#/api/core/auth';
import { requestErrorMessage } from '#/api/request-error';
import { $t } from '#/locales';
import { isValidEmailAddress } from '#/security/email-address';
import { emailBrowserUUID, useEmailCode } from '#/security/email-code';
import EmailCodeLabel from '#/security/email-code-label.vue';
import SecurityMethodCard from '#/security/security-method-card.vue';
import VerificationCodeInput from '#/security/verification-code-input.vue';
import { useVerificationTip } from '#/security/verification-tip';
import { useAuthStore } from '#/store';

const props = defineProps<{
  email: string;
  masked: string;
}>();

const auth = useAuthStore();
const oldClock = useEmailCode();
const newClock = useEmailCode();
const { showFailure, TipHolder } = useVerificationTip();

type Step1Mode = 'choose' | 'old_email' | 'password' | 'totp';

const open = ref(false);
const loading = ref(false);
const busy = ref(false);
const sendingOld = ref(false);
const sendingNew = ref(false);
const status = ref<EmailChangeStatus>();
const step = ref<1 | 2>(1);
const step1Mode = ref<Step1Mode>('choose');
const changeToken = ref('');

// Step 1 fields
const oldEmailCode = ref('');
const totpCode = ref('');
const password = ref('');
const step1FieldError = ref('');
const step1Failure = ref<unknown>();
const step1CodeFailures = ref(0);
const step1CodeVerified = ref(false);
const expiredNotice = ref('');

// Step 2 fields
const step2Stage = ref<'address' | 'code'>('address');
const newEmail = ref('');
const newEmailInvalid = ref(false);
const newEmailSame = ref(false);
const newEmailFailure = ref<unknown>();
const newCode = ref('');
const newCodeFailure = ref<unknown>();
const newCodeFailures = ref(0);
const newCodeVerified = ref(false);

const oldCodeInput = ref<{ focus?: () => void }>();
const totpCodeInput = ref<{ focus?: () => void }>();
const passwordInput = ref<{ $el?: HTMLElement; focus?: () => void }>();
const newEmailInput = ref<{ $el?: HTMLElement; focus?: () => void }>();
const newCodeInput = ref<{ focus?: () => void }>();

function focusPasswordInput() {
  if (typeof passwordInput.value?.focus === 'function') {
    passwordInput.value.focus();
    return;
  }
  passwordInput.value?.$el?.querySelector?.('input')?.focus?.();
}

function focusNewEmail() {
  if (typeof newEmailInput.value?.focus === 'function') {
    newEmailInput.value.focus();
    return;
  }
  newEmailInput.value?.$el?.focus?.();
}

const SUCCESS_CUE_MS = 720;

let alive = true;
let loadSeq = 0;
let successTimer: ReturnType<typeof setTimeout> | undefined;

onBeforeUnmount(() => {
  alive = false;
  loadSeq++;
  clearTimeout(successTimer);
});

function waitSuccessCue(): Promise<void> {
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reducedMotion) return Promise.resolve();
  return new Promise((resolve) => {
    clearTimeout(successTimer);
    successTimer = setTimeout(resolve, SUCCESS_CUE_MS);
  });
}

function captureOperation() {
  const sameSession = auth.captureSession();
  return () => alive && sameSession();
}

function errorCode(cause: unknown): string {
  return (
    (cause as { response?: { data?: { error_code?: string } } })?.response?.data
      ?.error_code ?? ''
  );
}

function maskAddress(address: string) {
  const trimmed = address.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 1) return '';
  return `${trimmed.slice(0, Math.min(2, at))}***${trimmed.slice(at)}`;
}

const modalBusy = computed(
  () => busy.value || sendingOld.value || sendingNew.value,
);

const displayMasked = computed(() => status.value?.address || props.masked);

const fallbackMode = computed<'password' | 'totp'>(() =>
  status.value?.fallback === 'totp' || status.value?.totp ? 'totp' : 'password',
);

const hasOldTicket = computed(() => !!oldClock.state.value?.verification_id);
const oldCodeExpired = computed(
  () => hasOldTicket.value && oldClock.expired.value,
);

const step1ErrorMessage = computed(() => {
  if (step1FieldError.value) return $t(step1FieldError.value);
  if (!step1Failure.value) return '';
  const code = errorCode(step1Failure.value);
  if (code === 'AUTH_EMAIL_CHANGE_THROTTLED') {
    return $t('email-auth.rebindThrottled');
  }
  if (code === 'AUTH_INCORRECT_PASSWORD') {
    return $t('verification.errors.password');
  }
  if (code === 'AUTH_VERIFICATION_RATE_LIMITED') {
    return $t('verification.errors.rateLimited');
  }
  if (code === 'AUTH_EMAIL_CODE_INVALID' || code === 'AUTH_VERIFICATION_INVALID') {
    return $t('verification.errors.invalidCode');
  }
  return requestErrorMessage(step1Failure.value, $t('email-auth.requestFailed'));
});

const newEmailValid = computed(() => isValidEmailAddress(newEmail.value));

const isSameAsCurrent = computed(
  () =>
    newEmail.value.trim().toLowerCase() === props.email.trim().toLowerCase(),
);

const newEmailError = computed(() => {
  if (newEmailInvalid.value) return $t('email-auth.emailRequired');
  if (newEmailSame.value) return $t('email-auth.rebindSameEmail');
  if (!newEmailFailure.value) return '';
  const code = errorCode(newEmailFailure.value);
  if (code === 'AUTH_EMAIL_SAME') return $t('email-auth.rebindSameEmail');
  if (code === 'AUTH_EMAIL_OCCUPIED') return $t('email-auth.unavailableAddress');
  if (code === 'AUTH_EMAIL_ADDRESS_INVALID') return $t('email-auth.emailRequired');
  if (code === 'AUTH_EMAIL_COOLDOWN') return $t('email-auth.throttled');
  if (code === 'AUTH_EMAIL_UNAVAILABLE')
    return $t('email-auth.deliveryUnavailable');
  return requestErrorMessage(
    newEmailFailure.value,
    $t('email-auth.requestFailed'),
  );
});

const hasNewTicket = computed(() => !!newClock.state.value?.verification_id);
const newCodeExpired = computed(
  () => hasNewTicket.value && newClock.expired.value,
);
const canEnterNewCode = computed(
  () => hasNewTicket.value && !newCodeExpired.value && !modalBusy.value,
);

const newCodeError = computed(() => {
  if (newCodeExpired.value) return $t('email-auth.expired');
  if (newCodeFailure.value) {
    const code = errorCode(newCodeFailure.value);
    if (code === 'AUTH_EMAIL_CODE_INVALID') {
      return $t('profile-center.incorrectEmailCode');
    }
    return requestErrorMessage(
      newCodeFailure.value,
      $t('email-auth.requestFailed'),
    );
  }
  return newCodeFailures.value ? $t('profile-center.incorrectEmailCode') : '';
});

const newMaskedPreview = computed(() =>
  newEmailValid.value ? maskAddress(newEmail.value) : '—',
);

watch(newEmail, () => {
  newClock.clearVerification();
  step2Stage.value = 'address';
  newEmailInvalid.value = false;
  newEmailSame.value = false;
  newEmailFailure.value = undefined;
  newCode.value = '';
  newCodeFailure.value = undefined;
  newCodeFailures.value = 0;
  newCodeVerified.value = false;
});

function resetState() {
  clearTimeout(successTimer);
  status.value = undefined;
  step.value = 1;
  step1Mode.value = 'choose';
  step2Stage.value = 'address';
  changeToken.value = '';
  oldEmailCode.value = '';
  totpCode.value = '';
  password.value = '';
  step1FieldError.value = '';
  step1Failure.value = undefined;
  step1CodeFailures.value = 0;
  step1CodeVerified.value = false;
  expiredNotice.value = '';
  newEmail.value = '';
  newEmailInvalid.value = false;
  newEmailSame.value = false;
  newEmailFailure.value = undefined;
  newCode.value = '';
  newCodeFailure.value = undefined;
  newCodeFailures.value = 0;
  newCodeVerified.value = false;
  oldClock.reset();
  newClock.reset();
}

function close() {
  if (modalBusy.value) return;
  open.value = false;
  resetState();
}

async function load() {
  const current = captureOperation();
  const req = ++loadSeq;
  loading.value = true;
  expiredNotice.value = '';
  try {
    const result = await getEmailChangeStatusApi(emailBrowserUUID());
    if (!current() || req !== loadSeq) return;
    status.value = result;
    newClock.accept(result.email_code);
    step.value = 1;
    step1Mode.value = 'choose';
  } catch (error) {
    if (!current() || req !== loadSeq) return;
    showFailure(error);
  } finally {
    if (alive && req === loadSeq) loading.value = false;
  }
}

async function start() {
  resetState();
  open.value = true;
  await load();
}

async function selectStep1Mode(mode: Step1Mode) {
  step1FieldError.value = '';
  step1Failure.value = undefined;
  step1CodeFailures.value = 0;
  expiredNotice.value = '';
  if (
    mode === 'totp' &&
    status.value &&
    status.value.grant_expired_at > status.value.server_time
  ) {
    const current = captureOperation();
    if (modalBusy.value || !current()) return;
    busy.value = true;
    try {
      const verified = await verifyEmailChangeApi({ mode: 'grant' }, current);
      if (!current()) return;
      changeToken.value = verified.change_token;
      step.value = 2;
      await nextTick();
      focusNewEmail();
      return;
    } catch {
      if (!current()) return;
      if (status.value) status.value.grant_expired_at = 0;
    } finally {
      if (alive) busy.value = false;
    }
  }
  step1Mode.value = mode;
  if (mode === 'old_email') {
    const current = captureOperation();
    try {
      const cooldown = await getMailboxCooldownApi(
        emailBrowserUUID(),
        'sensitive',
      );
      if (current()) oldClock.accept(cooldown);
    } catch {
      /* Cooldown prefetch is optional. */
    }
    await nextTick();
    if (hasOldTicket.value) oldCodeInput.value?.focus?.();
    return;
  }
  await nextTick();
  if (mode === 'totp') totpCodeInput.value?.focus?.();
  if (mode === 'password') focusPasswordInput();
}

async function sendOldEmailCode() {
  const current = captureOperation();
  if (modalBusy.value || oldClock.remaining.value > 0 || !current()) return;
  sendingOld.value = true;
  step1FieldError.value = '';
  step1Failure.value = undefined;
  try {
    const res = await sendSensitiveEmailApi(emailBrowserUUID());
    if (!current()) return;
    oldClock.accept(res);
    oldEmailCode.value = '';
    await nextTick();
    oldCodeInput.value?.focus?.();
  } catch (error) {
    if (current() && !oldClock.acceptError(error)) {
      step1Failure.value = error;
    }
  } finally {
    if (alive) sendingOld.value = false;
  }
}

async function submitStep1() {
  const current = captureOperation();
  if (modalBusy.value || !current()) return;
  step1FieldError.value = '';
  step1Failure.value = undefined;

  let proof: Parameters<typeof verifyEmailChangeApi>[0];
  if (step1Mode.value === 'old_email') {
    const id = oldClock.state.value?.verification_id;
    if (!id || oldClock.expired.value) {
      step1FieldError.value = 'email-auth.expired';
      step1CodeFailures.value++;
      return;
    }
    if (!/^\d{6}$/.test(oldEmailCode.value)) {
      step1FieldError.value = 'verification.codeRequired';
      step1CodeFailures.value++;
      return;
    }
    proof = {
      mode: 'email',
      ticket: {
        browser_uuid: emailBrowserUUID(),
        verification_id: id,
      },
      verification_code: oldEmailCode.value,
    };
  } else if (step1Mode.value === 'totp') {
    if (!/^\d{6}$/.test(totpCode.value)) {
      step1FieldError.value = 'verification.codeRequired';
      step1CodeFailures.value++;
      return;
    }
    proof = { mode: 'totp', verification_code: totpCode.value };
  } else if (step1Mode.value === 'password') {
    if (!password.value.trim()) {
      step1FieldError.value = 'email-auth.passwordRequired';
      return;
    }
    proof = { mode: 'password', password: password.value };
  } else {
    return;
  }

  busy.value = true;
  try {
    const verified = await verifyEmailChangeApi(proof, current);
    if (!current()) return;
    changeToken.value = verified.change_token;
    if (proof.mode === 'email' || proof.mode === 'totp') {
      step1CodeVerified.value = true;
      await waitSuccessCue();
      if (!current()) return;
    }
    step1CodeVerified.value = false;
    password.value = '';
    oldEmailCode.value = '';
    totpCode.value = '';
    step.value = 2;
    await nextTick();
    focusNewEmail();
  } catch (error) {
    if (!current()) return;
    step1Failure.value = error;
    if (step1Mode.value === 'old_email' || step1Mode.value === 'totp') {
      step1CodeFailures.value++;
    }
  } finally {
    if (alive) busy.value = false;
  }
}

function handleExpiredToken() {
  changeToken.value = '';
  newClock.clearVerification();
  step2Stage.value = 'address';
  newCode.value = '';
  step.value = 1;
  step1Mode.value = 'choose';
  expiredNotice.value = $t('email-auth.rebindTokenExpired');
}

async function editNewEmail() {
  step2Stage.value = 'address';
  newClock.clearVerification();
  newCode.value = '';
  newCodeFailure.value = undefined;
  newCodeFailures.value = 0;
  await nextTick();
  focusNewEmail();
}

async function sendNewEmailCode() {
  const current = captureOperation();
  if (modalBusy.value || newClock.remaining.value > 0 || !current()) return;
  if (!newEmailValid.value) {
    newEmailInvalid.value = true;
    focusNewEmail();
    return;
  }
  if (isSameAsCurrent.value) {
    newEmailSame.value = true;
    focusNewEmail();
    return;
  }
  sendingNew.value = true;
  newEmailFailure.value = undefined;
  newCodeFailure.value = undefined;
  try {
    const res = await sendChangeEmailCodeApi({
      browser_uuid: emailBrowserUUID(),
      change_token: changeToken.value,
      email: newEmail.value.trim().toLowerCase(),
    });
    if (!current()) return;
    newClock.accept(res);
    newCode.value = '';
    newCodeFailures.value = 0;
    step2Stage.value = 'code';
    await nextTick();
    newCodeInput.value?.focus?.();
  } catch (error) {
    if (!current()) return;
    if (errorCode(error) === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
      handleExpiredToken();
      return;
    }
    if (!newClock.acceptError(error)) {
      newEmailFailure.value = error;
    }
  } finally {
    if (alive) sendingNew.value = false;
  }
}

async function confirmChange() {
  const current = captureOperation();
  if (modalBusy.value || !current()) return;
  const id = newClock.state.value?.verification_id;
  if (!id || newClock.expired.value || !/^\d{6}$/.test(newCode.value)) {
    newCodeFailures.value++;
    return;
  }
  busy.value = true;
  newCodeFailure.value = undefined;
  const normalized = newEmail.value.trim().toLowerCase();
  const sameSession = auth.captureSession();
  try {
    const result = await changeEmailApi(
      {
        browser_uuid: emailBrowserUUID(),
        change_token: changeToken.value,
        email: normalized,
        verification_code: newCode.value,
        verification_id: id,
      },
      current,
    );
    if (!sameSession()) return;
    if (alive) newCodeVerified.value = true;
    await Promise.all([
      auth.acceptSession?.(result),
      alive ? waitSuccessCue() : Promise.resolve(),
    ]);
    await auth.completeProfileEmailBinding(result, normalized);
    if (!alive) return;
    open.value = false;
    resetState();
    message.success($t('email-auth.rebindDone'));
  } catch (error) {
    if (!current()) return;
    if (errorCode(error) === 'AUTH_EMAIL_CHANGE_TOKEN_INVALID') {
      handleExpiredToken();
      return;
    }
    newCodeFailures.value++;
    if (errorCode(error) !== 'AUTH_EMAIL_CODE_INVALID') {
      newCodeFailure.value = error;
    }
  } finally {
    if (alive) busy.value = false;
  }
}

function backFromStep1Detail() {
  step1Mode.value = 'choose';
  step1FieldError.value = '';
  step1Failure.value = undefined;
  step1CodeFailures.value = 0;
  password.value = '';
  oldEmailCode.value = '';
  totpCode.value = '';
  oldClock.reset();
}
</script>

<template>
  <TipHolder />
  <Button
    class="email-change-trigger"
    data-testid="profile-change-email"
    @click="start"
  >
    <ArrowRightLeft aria-hidden="true" :size="15" />
    {{ $t('email-auth.rebind') }}
  </Button>
  <Modal
    :open="open"
    wrap-class-name="profile-email-change-modal"
    :width="520"
    :closable="!modalBusy"
    :keyboard="!modalBusy"
    :mask-closable="!modalBusy"
    destroy-on-close
    @cancel="close"
  >
    <template #title>
      <span class="flex items-center gap-3">
        <span class="change-icon"
          ><ArrowRightLeft :size="20" aria-hidden="true"
        /></span>
        {{ $t('email-auth.rebind') }}
      </span>
    </template>

    <div class="rebind-steps" aria-label="rebind-progress">
      <div class="rebind-step" :class="step === 1 ? 'is-active' : 'is-done'">
        <span class="rebind-step-num">
          <Check v-if="step === 2" :size="12" aria-hidden="true" />
          <template v-else>1</template>
        </span>
        <span>{{ $t('email-auth.rebindStepIdentity') }}</span>
      </div>
      <div class="rebind-step-line" :class="{ 'is-done': step === 2 }"></div>
      <div class="rebind-step" :class="{ 'is-active': step === 2 }">
        <span class="rebind-step-num">2</span>
        <span>{{ $t('email-auth.rebindStepNewEmail') }}</span>
      </div>
    </div>

    <div
      v-if="loading || !status"
      class="change-skeleton"
      data-testid="email-change-loading"
      :aria-busy="loading"
    >
      <div class="change-skeleton-card">
        <Skeleton.Avatar :active="loading" size="small" shape="square" />
        <Skeleton :active="loading" :title="false" :paragraph="{ rows: 2 }" />
      </div>
      <div class="change-skeleton-card">
        <Skeleton.Avatar :active="loading" size="small" shape="square" />
        <Skeleton :active="loading" :title="false" :paragraph="{ rows: 2 }" />
      </div>
    </div>

    <!-- Step 1: Identity verification -->
    <template v-else-if="step === 1">
      <Alert
        v-if="expiredNotice"
        type="warning"
        show-icon
        class="mb-3"
        :message="expiredNotice"
      />

      <div v-if="step1Mode === 'choose'" class="choices">
        <p class="intro">{{ $t('email-auth.rebindChooseMethod') }}</p>
        <SecurityMethodCard
          v-if="status.email"
          action
          data-testid="rebind-method-old-email"
          :title="$t('email-auth.rebindByOldEmail')"
          :description="
            $t('email-auth.rebindByOldEmailHint', {
              email: displayMasked || '—',
            })
          "
          :disabled="modalBusy"
          @click="selectStep1Mode('old_email')"
        >
          <template #icon><Mail /></template>
        </SecurityMethodCard>
        <SecurityMethodCard
          action
          :data-testid="
            fallbackMode === 'totp'
              ? 'rebind-method-totp'
              : 'rebind-method-password'
          "
          :title="$t('email-auth.cantReceive')"
          :description="
            $t(
              fallbackMode === 'totp'
                ? 'email-auth.rebindTotpHint'
                : 'email-auth.rebindByPasswordHint',
            )
          "
          :disabled="modalBusy"
          @click="selectStep1Mode(fallbackMode)"
        >
          <template #icon>
            <ShieldCheck v-if="fallbackMode === 'totp'" />
            <LockKeyhole v-else />
          </template>
        </SecurityMethodCard>
      </div>

      <div
        v-else-if="step1Mode === 'old_email' && !hasOldTicket"
        class="old-email-confirmation"
      >
        <SecurityMethodCard
          :title="$t('email-auth.rebindByOldEmail')"
          :description="
            $t('verification.sendTo', { email: displayMasked || '—' })
          "
        >
          <template #icon><Mail /></template>
        </SecurityMethodCard>
        <p class="change-note">
          <Info :size="15" aria-hidden="true" />
          {{ $t('email-auth.rebindOldMailHelp') }}
        </p>
        <p v-if="step1ErrorMessage" class="field-error" role="alert">
          {{ step1ErrorMessage }}
        </p>
      </div>

      <form
        v-else-if="step1Mode === 'old_email'"
        id="email-change-step1"
        novalidate
        @submit.prevent="submitStep1"
      >
        <div class="code-label-row">
          <label for="change-old-code">{{ $t('email-auth.code') }}</label>
          <span class="code-email-address">{{ displayMasked || '—' }}</span>
        </div>

        <VerificationCodeInput
          id="change-old-code"
          ref="oldCodeInput"
          v-model="oldEmailCode"
          :described-by="
            step1ErrorMessage || oldCodeExpired
              ? 'change-old-code-error'
              : undefined
          "
          :label="$t('email-auth.rebindOldEmailCode')"
          :disabled="modalBusy || oldCodeExpired"
          :feedback="
            step1CodeVerified
              ? 'success'
              : step1ErrorMessage || oldCodeExpired
                ? 'failure'
                : 'idle'
          "
          :animation="
            step1CodeVerified
              ? 'success'
              : step1CodeFailures
                ? 'failure'
                : 'idle'
          "
          :animation-attempt="step1CodeFailures"
          @update:model-value="
            step1FieldError = '';
            step1Failure = undefined;
            step1CodeFailures = 0;
            step1CodeVerified = false;
          "
        />
        <p
          v-if="step1ErrorMessage || oldCodeExpired"
          id="change-old-code-error"
          class="sr-only"
          role="alert"
        >
          {{ step1ErrorMessage || $t('email-auth.expired') }}
        </p>

        <div class="resend-row">
          <Button
            type="link"
            size="small"
            data-testid="rebind-resend-old-code"
            :loading="sendingOld"
            :disabled="modalBusy || oldClock.remaining.value > 0"
            @click="sendOldEmailCode"
          >
            {{
              oldClock.remaining.value
                ? $t('email-auth.countdown', {
                    seconds: oldClock.remaining.value,
                  })
                : $t('email-auth.resend')
            }}
          </Button>
        </div>
      </form>

      <form
        v-else-if="step1Mode === 'totp'"
        id="email-change-step1"
        novalidate
        @submit.prevent="submitStep1"
      >
        <SecurityMethodCard
          :title="$t('email-auth.rebindByTotp')"
          :description="$t('email-auth.rebindByTotpHint')"
        >
          <template #icon><ShieldCheck /></template>
        </SecurityMethodCard>

        <label class="field-label" for="change-totp-code">{{
          $t('verification.code')
        }}</label>
        <VerificationCodeInput
          id="change-totp-code"
          ref="totpCodeInput"
          v-model="totpCode"
          :described-by="
            step1ErrorMessage ? 'change-totp-code-error' : undefined
          "
          :label="$t('verification.code')"
          :disabled="modalBusy"
          :feedback="
            step1CodeVerified
              ? 'success'
              : step1ErrorMessage
                ? 'failure'
                : 'idle'
          "
          :animation="
            step1CodeVerified
              ? 'success'
              : step1CodeFailures
                ? 'failure'
                : 'idle'
          "
          :animation-attempt="step1CodeFailures"
          @update:model-value="
            step1FieldError = '';
            step1Failure = undefined;
            step1CodeFailures = 0;
            step1CodeVerified = false;
          "
        />
        <p
          v-if="step1ErrorMessage"
          id="change-totp-code-error"
          class="sr-only"
          role="alert"
        >
          {{ step1ErrorMessage }}
        </p>
      </form>

      <form
        v-else
        id="email-change-step1"
        novalidate
        @submit.prevent="submitStep1"
      >
        <SecurityMethodCard
          :title="$t('email-auth.verifyPassword')"
          :description="$t('email-auth.rebindByPasswordHint')"
        >
          <template #icon><LockKeyhole /></template>
        </SecurityMethodCard>

        <label class="field-label" for="change-password-proof">{{
          $t('email-auth.currentPassword')
        }}</label>
        <VbenInputPassword
          id="change-password-proof"
          ref="passwordInput"
          v-model="password"
          class="h-11"
          data-testid="rebind-password-input"
          autocomplete="current-password"
          :placeholder="$t('email-auth.currentPassword')"
          :aria-invalid="!!step1ErrorMessage"
          :disabled="modalBusy"
          @input="
            step1FieldError = '';
            step1Failure = undefined;
          "
        />
        <p v-if="step1ErrorMessage" class="field-error" role="alert">
          {{ step1ErrorMessage }}
        </p>
      </form>
    </template>

    <!-- Step 2: New email verification -->
    <template v-else>
      <div class="email-swap-bar">
        <div class="swap-col">
          <div class="swap-label">{{ $t('email-auth.rebindCurrentLabel') }}</div>
          <div class="swap-value">{{ displayMasked }}</div>
        </div>
        <ChevronRight :size="16" class="swap-arrow" aria-hidden="true" />
        <div class="swap-col">
          <div class="swap-label">{{ $t('email-auth.rebindNewLabel') }}</div>
          <div class="swap-value" :class="{ 'is-new': newEmailValid }">
            {{ newMaskedPreview }}
          </div>
        </div>
      </div>

      <form
        v-if="step2Stage === 'address'"
        id="email-change-step2"
        novalidate
        @submit.prevent="sendNewEmailCode"
      >
        <div class="profile-field">
          <label for="change-new-email">{{
            $t('email-auth.rebindNewEmail')
          }}</label>
          <div class="profile-control">
            <VbenInput
              id="change-new-email"
              ref="newEmailInput"
              v-model="newEmail"
              class="h-11"
              data-testid="rebind-new-email-input"
              autocomplete="email"
              inputmode="email"
              autocapitalize="none"
              :spellcheck="false"
              placeholder="name@example.com"
              :aria-invalid="!!newEmailError"
              :disabled="modalBusy"
              @blur="
                newEmailInvalid = !!newEmail.trim() && !newEmailValid;
                newEmailSame = newEmailValid && isSameAsCurrent;
              "
            />
            <p v-if="newEmailError" class="field-error" role="alert">
              {{ newEmailError }}
            </p>
          </div>
        </div>
      </form>

      <form
        v-else
        id="email-change-step2"
        novalidate
        @submit.prevent="confirmChange"
      >
        <div class="profile-field">
          <EmailCodeLabel
            input-id="change-new-code"
            :account="newEmail.trim().toLowerCase()"
            :disabled="modalBusy"
            @change="editNewEmail"
          />
          <div class="profile-control">
            <VerificationCodeInput
              id="change-new-code"
              ref="newCodeInput"
              v-model="newCode"
              name="email_change_code"
              :described-by="newCodeError ? 'change-new-code-error' : undefined"
              :label="$t('email-auth.rebindNewEmailCode')"
              :disabled="!canEnterNewCode"
              :feedback="
                newCodeVerified ? 'success' : newCodeError ? 'failure' : 'idle'
              "
              :animation="
                newCodeVerified
                  ? 'success'
                  : newCodeFailures
                    ? 'failure'
                    : 'idle'
              "
              :animation-attempt="newCodeFailures"
              @update:model-value="
                newCodeFailure = undefined;
                newCodeFailures = 0;
                newCodeVerified = false;
              "
            />
            <p
              v-if="newCodeError"
              id="change-new-code-error"
              class="sr-only"
              role="alert"
            >
              {{ newCodeError }}
            </p>
            <div class="resend-row">
              <Button
                type="link"
                size="small"
                data-testid="rebind-resend-new-code"
                :loading="sendingNew"
                :disabled="modalBusy || newClock.remaining.value > 0"
                @click="sendNewEmailCode"
              >
                {{
                  newClock.remaining.value
                    ? $t('email-auth.countdown', {
                        seconds: newClock.remaining.value,
                      })
                    : $t('email-auth.resend')
                }}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </template>

    <template #footer>
      <template v-if="step === 1">
        <Button
          v-if="step1Mode !== 'choose' && status"
          :disabled="modalBusy"
          @click="backFromStep1Detail"
        >
          {{ $t('common.back') }}
        </Button>
        <Button v-else :disabled="modalBusy" @click="close">
          {{ $t('common.cancel') }}
        </Button>
        <Button
          v-if="!status"
          type="primary"
          :loading="loading"
          @click="load"
        >
          {{ $t('verification.retry') }}
        </Button>
        <Button
          v-else-if="step1Mode === 'old_email' && !hasOldTicket"
          type="primary"
          data-testid="rebind-send-old-code"
          :loading="sendingOld"
          :disabled="modalBusy || oldClock.remaining.value > 0"
          @click="sendOldEmailCode"
        >
          {{
            oldClock.remaining.value
              ? $t('email-auth.countdown', {
                  seconds: oldClock.remaining.value,
                })
              : $t('email-auth.send')
          }}
        </Button>
        <Button
          v-else-if="step1Mode !== 'choose'"
          type="primary"
          html-type="submit"
          form="email-change-step1"
          data-testid="rebind-verify-submit"
          :loading="busy"
          :disabled="
            modalBusy ||
            (step1Mode === 'old_email' &&
              (oldCodeExpired || oldEmailCode.length !== 6)) ||
            (step1Mode === 'totp' && totpCode.length !== 6) ||
            (step1Mode === 'password' && !password.trim())
          "
        >
          {{ $t('verification.verify') }}
        </Button>
      </template>

      <template v-else>
        <Button :disabled="modalBusy" @click="close">
          {{ $t('common.cancel') }}
        </Button>
        <Button
          v-if="step2Stage === 'address'"
          type="primary"
          html-type="submit"
          form="email-change-step2"
          data-testid="rebind-send-new-code"
          :loading="sendingNew"
          :disabled="
            modalBusy ||
            !newEmailValid ||
            isSameAsCurrent ||
            newClock.remaining.value > 0
          "
        >
          {{
            newClock.remaining.value
              ? $t('email-auth.countdown', {
                  seconds: newClock.remaining.value,
                })
              : $t('profile-center.next')
          }}
        </Button>
        <Button
          v-else
          type="primary"
          html-type="submit"
          form="email-change-step2"
          data-testid="rebind-confirm-submit"
          :loading="busy"
          :disabled="!canEnterNewCode || newCode.length !== 6"
        >
          {{ $t('email-auth.rebindConfirm') }}
        </Button>
      </template>
    </template>
  </Modal>
</template>

<style scoped>
.email-change-trigger {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.change-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  color: hsl(var(--primary-text, var(--primary)));
  background: hsl(var(--primary) / 8%);
  border-radius: var(--radius);
}

.rebind-steps {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 14px;
  margin-bottom: 16px;
  background: hsl(var(--muted) / 45%);
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
}

.rebind-step {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 500;
  color: hsl(var(--muted-foreground));
}

.rebind-step-num {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  font-size: 12px;
  font-weight: 600;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 50%;
}

.rebind-step.is-active {
  font-weight: 600;
  color: hsl(var(--foreground));
}

.rebind-step.is-active .rebind-step-num {
  color: hsl(var(--primary-foreground));
  background: hsl(var(--primary));
  border-color: hsl(var(--primary));
}

.rebind-step.is-done {
  color: hsl(var(--primary-text, var(--primary)));
}

.rebind-step.is-done .rebind-step-num {
  color: hsl(var(--primary-text, var(--primary)));
  border-color: hsl(var(--primary));
}

.rebind-step-line {
  flex: 1;
  height: 1px;
  background: hsl(var(--border));
}

.rebind-step-line.is-done {
  background: hsl(var(--primary));
}

.change-skeleton {
  display: grid;
  gap: 10px;
}

.change-skeleton-card {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
}

.choices {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.intro,
.change-note {
  margin: 0;
  font-size: 13px;
  line-height: 21px;
  color: hsl(var(--muted-foreground));
}

.change-note {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin-top: 14px;
}

.change-note svg {
  flex: none;
  align-self: flex-start;
  margin-top: 3px;
}

.code-label-row {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 13px;
}

.code-label-row label {
  flex: none;
}

.code-email-address {
  min-width: 0;
  font-weight: 500;
  color: hsl(var(--muted-foreground));
  overflow-wrap: anywhere;
}

.field-label {
  display: block;
  margin: 16px 0 8px;
  font-size: 13px;
}

.profile-field {
  display: grid;
  gap: 6px;
  margin-bottom: 16px;
}

.profile-field:last-child {
  margin-bottom: 0;
}

.profile-field label {
  font-size: 13px;
}

.profile-control {
  min-width: 0;
}

:deep(input[aria-invalid='true']) {
  border-color: hsl(var(--destructive));
}

.field-error {
  margin: 6px 0 0;
  font-size: 12px;
  color: hsl(var(--destructive));
}

.resend-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.resend-row :deep(button) {
  padding-inline: 0;
}

.email-swap-bar {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  margin-bottom: 16px;
  background: hsl(var(--muted) / 45%);
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius);
}

.swap-col {
  flex: 1;
  min-width: 0;
}

.swap-label {
  font-size: 11px;
  color: hsl(var(--muted-foreground));
}

.swap-value {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.swap-value.is-new {
  color: hsl(var(--primary-text, var(--primary)));
}

.swap-arrow {
  flex: none;
  color: hsl(var(--muted-foreground));
}

:global(.profile-email-change-modal .ant-modal-content) {
  padding: 0;
  overflow: hidden;
  border-radius: var(--radius);
}

:global(.profile-email-change-modal .ant-modal-header) {
  padding: 21px 48px 18px 24px;
  margin: 0;
}

:global(.profile-email-change-modal .ant-modal-title) {
  font-size: 18px;
}

:global(.profile-email-change-modal .ant-modal-body) {
  padding: 0 24px 22px;
}

:global(.profile-email-change-modal .ant-modal-footer) {
  padding: 14px 24px;
  margin: 0;
  border-top: 1px solid hsl(var(--border));
}

:global(.profile-email-change-modal .ant-modal-footer .ant-btn) {
  min-height: 36px;
  border-radius: calc(var(--radius) * 0.75);
}
</style>
