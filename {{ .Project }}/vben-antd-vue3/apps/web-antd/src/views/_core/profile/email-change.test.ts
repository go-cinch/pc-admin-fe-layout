import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, expect, it, vi } from 'vitest';

import EmailChange from './email-change.vue';

const mocks = vi.hoisted(() => ({
  changeEmail: vi.fn(),
  completeProfileEmailBinding: vi.fn(),
  getMailboxCooldown: vi.fn(),
  getStatus: vi.fn(),
  sendNewCode: vi.fn(),
  sendOldCode: vi.fn(),
  verify: vi.fn(),
}));

vi.mock('#/api/core/auth', () => ({
  changeEmailApi: mocks.changeEmail,
  getEmailChangeStatusApi: mocks.getStatus,
  getMailboxCooldownApi: mocks.getMailboxCooldown,
  sendChangeEmailCodeApi: mocks.sendNewCode,
  sendSensitiveEmailApi: mocks.sendOldCode,
  verifyEmailChangeApi: mocks.verify,
}));

vi.mock('#/store', () => ({
  useAuthStore: () => ({
    captureSession: () => () => true,
    completeProfileEmailBinding: mocks.completeProfileEmailBinding,
  }),
}));

vi.mock('#/locales', () => ({
  $t: (key: string, params?: { email?: string; seconds?: number }) =>
    [key, params?.email, params?.seconds].filter((v) => v !== undefined).join(' '),
}));

vi.mock('#/security/verification-tip', () => ({
  useVerificationTip: () => ({
    showFailure: vi.fn(),
    TipHolder: { render: () => null },
  }),
}));

vi.mock('ant-design-vue', async () => {
  const actual =
    await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue');
  return {
    ...actual,
    message: { success: vi.fn() },
  };
});

const stubs = {
  AModal: {
    props: ['open'],
    template:
      '<section v-if="open" role="dialog"><slot/><footer><slot name="footer"/></footer></section>',
  },
  AAlert: {
    props: ['message'],
    template: '<aside>{{ message }}</aside>',
  },
  AButton: {
    props: ['disabled', 'loading', 'htmlType', 'form'],
    template:
      '<button :type="htmlType || \'button\'" :form="form" :disabled="disabled || loading"><slot/></button>',
  },
  ASkeleton: true,
  ASkeletonAvatar: true,
  VerificationCodeInput: {
    props: ['modelValue', 'disabled', 'id', 'feedback'],
    emits: ['update:modelValue'],
    template:
      '<input :id="id" :data-feedback="feedback" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
};

function render() {
  return mount(EmailChange, {
    props: {
      email: 'old@example.test',
      masked: 'ol***@example.test',
    },
    global: { stubs },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getMailboxCooldown.mockResolvedValue({ retry_at: 0, server_time: 1000 });
});

it('completes unbound-TOTP password fallback rebind flow and rotates session', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const now = Date.now();
  mocks.getStatus.mockResolvedValue({
    address: 'ol***@example.test',
    email: true,
    email_code: { retry_at: 0, server_time: now },
    fallback: 'password',
    grant_expired_at: 0,
    server_time: now,
    totp: false,
  });
  mocks.verify.mockResolvedValue({
    change_token: 'tok-1',
    expired_at: now + 600_000,
  });
  mocks.sendNewCode.mockResolvedValue({
    expired_at: now + 300_000,
    retry_at: now + 60_000,
    server_time: now,
    verification_id: 'ver-new',
  });
  const loginResult = {
    access_token: 'new-access',
    expired_at: now + 900_000,
    refresh_token: 'new-refresh',
  };
  mocks.changeEmail.mockResolvedValue(loginResult);
  mocks.completeProfileEmailBinding.mockResolvedValue(undefined);

  const page = render();
  try {
    await page.get('[data-testid="profile-change-email"]').trigger('click');
    await flushPromises();

    // Unbound TOTP exposes password fallback when old email cannot receive
    await page.get('[data-testid="rebind-method-password"]').trigger('click');
    await flushPromises();

    await page.get('#change-password-proof').setValue('Secret123!');
    await page.get('#email-change-step1').trigger('submit');
    await flushPromises();

    expect(mocks.verify).toHaveBeenCalledWith(
      { mode: 'password', password: 'Secret123!' },
      expect.any(Function),
    );

    // Step 2a: address only (code input hidden), same email is blocked before Next
    expect(page.find('#change-new-code').exists()).toBe(false);
    await page.get('#change-new-email').setValue('old@example.test');
    expect(
      page.get('[data-testid="rebind-send-new-code"]').attributes('disabled'),
    ).toBeDefined();

    // Step 2a -> 2b: valid new email -> Next sends code and reveals EmailCodeLabel + code input + resend
    await page.get('#change-new-email').setValue('new@example.test');
    await page.get('#email-change-step2').trigger('submit');
    await flushPromises();
    expect(mocks.sendNewCode).toHaveBeenCalledWith({
      browser_uuid: expect.any(String),
      change_token: 'tok-1',
      email: 'new@example.test',
    });
    expect(page.find('#change-new-email').exists()).toBe(false);
    expect(page.find('#change-new-code').exists()).toBe(true);
    expect(page.find('[data-testid="rebind-resend-new-code"]').exists()).toBe(
      true,
    );
    expect(page.text()).toContain('new@example.test');

    await page.get('#change-new-code').setValue('246810');
    await page.get('#email-change-step2').trigger('submit');
    await flushPromises();

    expect(page.get('#change-new-code').attributes('data-feedback')).toBe(
      'success',
    );
    await vi.advanceTimersByTimeAsync(720);
    await flushPromises();

    expect(mocks.changeEmail).toHaveBeenCalledWith(
      {
        browser_uuid: expect.any(String),
        change_token: 'tok-1',
        email: 'new@example.test',
        verification_code: '246810',
        verification_id: 'ver-new',
      },
      expect.any(Function),
    );
    expect(mocks.completeProfileEmailBinding).toHaveBeenCalledWith(
      loginResult,
      'new@example.test',
    );
    expect(page.find('[role="dialog"]').exists()).toBe(false);
  } finally {
    page.unmount();
    vi.useRealTimers();
  }
});

it('asks for method first and jumps directly to Step 2 via grant when choosing authenticator', async () => {
  const now = Date.now();
  mocks.getStatus.mockResolvedValue({
    address: 'ol***@example.test',
    email: true,
    email_code: { retry_at: 0, server_time: now },
    fallback: 'totp',
    grant_expired_at: now + 600_000,
    server_time: now,
    totp: true,
  });
  mocks.verify.mockResolvedValue({
    change_token: 'tok-grant',
    expired_at: now + 600_000,
  });

  const page = render();
  try {
    await page.get('[data-testid="profile-change-email"]').trigger('click');
    await flushPromises();

    // Still asks how to verify identity before jumping to Step 2
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(page.find('[data-testid="rebind-method-totp"]').exists()).toBe(true);
    expect(page.find('#change-new-email').exists()).toBe(false);

    // Selecting authenticator directly reuses grant and moves to Step 2 without a grant banner
    await page.get('[data-testid="rebind-method-totp"]').trigger('click');
    await flushPromises();

    expect(mocks.verify).toHaveBeenCalledWith(
      { mode: 'grant' },
      expect.any(Function),
    );
    expect(page.find('[data-testid="rebind-grant-tag"]').exists()).toBe(false);
    expect(page.find('#change-new-email').exists()).toBe(true);
  } finally {
    page.unmount();
  }
});

it('uses confirm-then-code old-email flow with cantReceive fallback card when authenticator is bound', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const now = Date.now();
  mocks.getStatus.mockResolvedValue({
    address: 'ol***@example.test',
    email: true,
    email_code: { retry_at: 0, server_time: now },
    fallback: 'totp',
    grant_expired_at: 0,
    server_time: now,
    totp: true,
  });
  mocks.sendOldCode.mockResolvedValue({
    expired_at: now + 300_000,
    retry_at: now + 60_000,
    server_time: now,
    verification_id: 'ver-old',
  });
  mocks.verify.mockResolvedValue({
    change_token: 'tok-email',
    expired_at: now + 600_000,
  });

  const page = render();
  try {
    await page.get('[data-testid="profile-change-email"]').trigger('click');
    await flushPromises();

    // Method selection uses "Can't receive email?" matching unlink modal
    expect(page.get('[data-testid="rebind-method-totp"]').text()).toContain(
      'email-auth.cantReceive',
    );
    expect(page.get('[data-testid="rebind-method-totp"]').text()).toContain(
      'email-auth.rebindTotpHint',
    );

    // Clicking old email shows confirmation step before sending
    await page.get('[data-testid="rebind-method-old-email"]').trigger('click');
    await flushPromises();
    expect(page.find('#change-old-code').exists()).toBe(false);
    expect(page.find('[data-testid="rebind-send-old-code"]').exists()).toBe(
      true,
    );

    // Sending transitions to code input with top-right email and resend link button
    await page.get('[data-testid="rebind-send-old-code"]').trigger('click');
    await flushPromises();
    expect(mocks.sendOldCode).toHaveBeenCalledTimes(1);
    expect(page.find('#change-old-code').exists()).toBe(true);
    expect(page.get('.code-label-row').text()).toContain('ol***@example.test');
    expect(page.find('[data-testid="rebind-send-old-code"]').exists()).toBe(
      false,
    );
    expect(page.find('[data-testid="rebind-resend-old-code"]').exists()).toBe(
      true,
    );

    await page.get('#change-old-code').setValue('123456');
    await page.get('#email-change-step1').trigger('submit');
    await flushPromises();

    expect(page.get('#change-old-code').attributes('data-feedback')).toBe(
      'success',
    );
    await vi.advanceTimersByTimeAsync(720);
    await flushPromises();

    expect(mocks.verify).toHaveBeenCalledWith(
      {
        mode: 'email',
        ticket: {
          browser_uuid: expect.any(String),
          verification_id: 'ver-old',
        },
        verification_code: '123456',
      },
      expect.any(Function),
    );
    expect(page.find('#change-new-email').exists()).toBe(true);
  } finally {
    page.unmount();
    vi.useRealTimers();
  }
});
