import type { ProfileAction } from '#/api';

import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { auditProfileFields } from '#/api/audit';

import ProfileActivity from './profile-activity.vue';

const list = vi.hoisted(() => vi.fn());
const listSelf = vi.hoisted(() => vi.fn());
const profileActions = ref<ProfileAction[]>([
  'self_login_audit',
  'self_operation_audit',
]);
const userInfo = reactive<{ userId?: string; username?: string }>({
  userId: '7',
  username: 'alice',
});
const locale = ref('zh-CN');
const timezone = ref('Asia/Shanghai');

vi.mock('#/api/audit', () => ({
  auditApi: {
    list,
    listSelf,
  },
  auditProfileFields: {
    login:
      'id,occurred_at,username,status,user_agent,ip,duration_ms,outcome,operation',
    operation:
      'id,occurred_at,username,status,user_agent,ip,duration_ms,module,method,path,operation,resource_id',
  },
}));
vi.mock('#/composables/use-permissions', () => ({
  usePermissions: () => ({
    hasPage: () => false,
    hasProfileAction: (action: ProfileAction) =>
      profileActions.value.includes(action),
  }),
}));
vi.mock('@vben/icons', () => ({ IconifyIcon: { render: () => null } }));
vi.mock('@vben/preferences', () => ({
  preferences: {
    app: {
      get locale() {
        return locale.value;
      },
    },
  },
}));
vi.mock('@vben/stores', () => ({
  useTimezoneStore: () => ({
    get timezone() {
      return timezone.value;
    },
  }),
  useUserStore: () => ({ userInfo }),
}));
vi.mock('@vben/utils', () => ({
  formatDateTime: (value: number) => String(value),
}));
vi.mock('#/locales', () => ({
  $t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

function makeEvent(id: number, kind: 'login' | 'operation' = 'login') {
  return {
    id,
    occurred_at: 1_700_000_000_000 - id * 1000,
    username: 'alice',
    status: 200,
    user_agent: 'Mozilla/5.0',
    ip: '127.0.0.1',
    duration_ms: 12,
    outcome: 'success' as const,
    operation: kind === 'login' ? 'login' : 'change_email',
    ...(kind === 'operation'
      ? {
          module: 'auth',
          method: 'POST',
          path: '/api/auth/email/change',
        }
      : {}),
  };
}

function makeRange(start: number, count: number, kind: 'login' | 'operation' = 'login') {
  return Array.from({ length: count }, (_, idx) => makeEvent(start + idx, kind));
}

beforeEach(() => {
  vi.resetAllMocks();
  profileActions.value = ['self_login_audit', 'self_operation_audit'];
  userInfo.userId = '7';
  userInfo.username = 'alice';
});

describe('ProfileActivity', () => {
  it('loads 3 self login/operation events by default without audit page access or view-audit button', async () => {
    listSelf.mockResolvedValueOnce({
      items: [makeEvent(11)],
      p: 1,
      s: 3,
      t: 1,
    });
    const wrapper = mount(ProfileActivity);
    try {
      await flushPromises();
      expect(list).not.toHaveBeenCalled();
      expect(listSelf).toHaveBeenCalledTimes(1);
      expect(listSelf).toHaveBeenCalledWith(
        'login',
        expect.objectContaining({
          f: auditProfileFields.login,
          p: 1,
          s: 3,
          sort: 'newest',
          time_zone: 'Asia/Shanghai',
        }),
      );
      const loginParams = listSelf.mock.calls[0]?.[1] as Record<
        string,
        unknown
      >;
      expect(loginParams.username).toBeUndefined();
      expect(loginParams.user_id).toBeUndefined();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(1);
      expect(wrapper.find('.activity-footer').exists()).toBe(true);
      expect(
        wrapper.find('[data-testid="profile-activity-load-more"]').exists(),
      ).toBe(false);
      expect(
        wrapper.find('[data-testid="profile-activity-collapse"]').exists(),
      ).toBe(false);
      expect(wrapper.text()).not.toContain('profile-center.viewAudit');

      listSelf.mockResolvedValueOnce({ items: [], p: 1, s: 3, t: 0 });
      wrapper
        .findComponent({ name: 'ASegmented' })
        .vm.$emit('update:value', 'operation');
      await flushPromises();
      expect(listSelf).toHaveBeenCalledTimes(2);
      expect(listSelf).toHaveBeenLastCalledWith(
        'operation',
        expect.objectContaining({
          f: auditProfileFields.operation,
          p: 1,
          s: 3,
          sort: 'newest',
          time_zone: 'Asia/Shanghai',
        }),
      );
      const opParams = listSelf.mock.calls[1]?.[1] as Record<string, unknown>;
      expect(opParams.username).toBeUndefined();
      expect(opParams.user_id).toBeUndefined();
      expect(wrapper.find('.activity-footer').exists()).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it('expands in 3 -> 6 -> 10 -> 20 -> 50 stages, caps at 50, and collapses cleanly to 3', async () => {
    const all = makeRange(1, 65, 'operation');
    listSelf
      .mockResolvedValueOnce({ items: all.slice(0, 3), p: 1, s: 3, t: 65 })
      .mockResolvedValueOnce({ items: all.slice(3, 6), p: 2, s: 3, t: 65 })
      .mockResolvedValueOnce({ items: all.slice(0, 10), p: 1, s: 10, t: 65 })
      .mockResolvedValueOnce({ items: all.slice(10, 20), p: 2, s: 10, t: 65 })
      .mockResolvedValueOnce({ items: all.slice(0, 50), p: 1, s: 50, t: 65 });

    profileActions.value = ['self_operation_audit'];
    const wrapper = mount(ProfileActivity);
    try {
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(3);
      const initialCall = listSelf.mock.calls[0]?.[1] as Record<string, number>;
      expect(initialCall.p).toBe(1);
      expect(initialCall.s).toBe(3);
      expect(
        wrapper.find('[data-testid="profile-activity-load-more"]').exists(),
      ).toBe(true);
      expect(
        wrapper.find('[data-testid="profile-activity-collapse"]').exists(),
      ).toBe(false);

      const expectedStages = [
        { p: 2, s: 3, len: 6 },
        { p: 1, s: 10, len: 10 },
        { p: 2, s: 10, len: 20 },
        { p: 1, s: 50, len: 50 },
      ];
      for (const [idx, stage] of expectedStages.entries()) {
        await wrapper
          .find('[data-testid="profile-activity-load-more"]')
          .trigger('click');
        await flushPromises();
        const params = listSelf.mock.calls[idx + 1]?.[1] as Record<
          string,
          number
        >;
        expect(params.p).toBe(stage.p);
        expect(params.s).toBe(stage.s);
        expect(params.from).toBe(initialCall.from);
        expect(params.to).toBe(initialCall.to);
        expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(
          stage.len,
        );
      }

      // Cap reached at 50 even though total is 65 -> no more button, footer shows 50 / 65
      expect(
        wrapper.find('[data-testid="profile-activity-load-more"]').exists(),
      ).toBe(false);
      expect(wrapper.find('.activity-range').text()).toContain(
        'profile-center.activityShownRange:{"shown":50,"total":65}',
      );
      expect(
        wrapper.find('[data-testid="profile-activity-collapse"]').exists(),
      ).toBe(true);

      // Collapse back to 3 without extra request
      await wrapper
        .find('[data-testid="profile-activity-collapse"]')
        .trigger('click');
      await flushPromises();
      expect(listSelf).toHaveBeenCalledTimes(5);
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(3);
      expect(
        wrapper.find('[data-testid="profile-activity-load-more"]').exists(),
      ).toBe(true);
      expect(
        wrapper.find('[data-testid="profile-activity-collapse"]').exists(),
      ).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it('preserves loaded items and supports retry when loading more fails', async () => {
    const all = makeRange(1, 6, 'operation');
    listSelf
      .mockResolvedValueOnce({ items: all.slice(0, 3), p: 1, s: 3, t: 6 })
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({ items: all.slice(3, 6), p: 2, s: 3, t: 6 });

    profileActions.value = ['self_operation_audit'];
    const wrapper = mount(ProfileActivity);
    try {
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(3);

      await wrapper
        .find('[data-testid="profile-activity-load-more"]')
        .trigger('click');
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(3);
      expect(
        wrapper
          .find('[data-testid="profile-activity-load-more-error"]')
          .exists(),
      ).toBe(true);

      await wrapper.find('.load-more-retry').trigger('click');
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(6);
      expect(
        wrapper
          .find('[data-testid="profile-activity-load-more-error"]')
          .exists(),
      ).toBe(false);
      expect(
        wrapper.find('[data-testid="profile-activity-load-more"]').exists(),
      ).toBe(false);
      expect(wrapper.find('.activity-range').text()).toContain(
        'profile-center.activityTotalRange:{"total":6}',
      );
    } finally {
      wrapper.unmount();
    }
  });

  it('shows empty access notice and skips API calls when self-audit actions are revoked', async () => {
    profileActions.value = [];
    const wrapper = mount(ProfileActivity);
    try {
      await flushPromises();
      expect(list).not.toHaveBeenCalled();
      expect(listSelf).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain('profile-center.noActivityAccess');
      expect(wrapper.find('.activity-footer').exists()).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it('uses matching timeline skeleton rows for initial loading and load-more across login and operation views', async () => {
    const initialLoad = Promise.withResolvers<{
      items: ReturnType<typeof makeEvent>[];
      p: number;
      s: number;
      t: number;
    }>();
    const loadMoreRequest = Promise.withResolvers<{
      items: ReturnType<typeof makeEvent>[];
      p: number;
      s: number;
      t: number;
    }>();
    const operationLoad = Promise.withResolvers<{
      items: ReturnType<typeof makeEvent>[];
      p: number;
      s: number;
      t: number;
    }>();
    listSelf
      .mockReturnValueOnce(initialLoad.promise)
      .mockReturnValueOnce(loadMoreRequest.promise)
      .mockReturnValueOnce(operationLoad.promise);

    const wrapper = mount(ProfileActivity);
    try {
      await wrapper.vm.$nextTick();
      expect(
        wrapper.find('[data-testid="profile-activity-skeleton"]').exists(),
      ).toBe(true);
      expect(
        wrapper.findAll('[data-testid="profile-activity-skeleton-row"]'),
      ).toHaveLength(3);
      expect(wrapper.find('.timeline-skeleton-request').exists()).toBe(false);
      expect(wrapper.find('.ant-skeleton').exists()).toBe(false);

      initialLoad.resolve({
        items: makeRange(1, 3, 'login'),
        p: 1,
        s: 3,
        t: 5,
      });
      await flushPromises();
      expect(
        wrapper.findAll('[data-testid="profile-activity-skeleton-row"]'),
      ).toHaveLength(0);

      await wrapper
        .find('[data-testid="profile-activity-load-more"]')
        .trigger('click');
      expect(
        wrapper.findAll('[data-testid="profile-activity-skeleton-row"]'),
      ).toHaveLength(2);
      expect(wrapper.find('.timeline-skeleton-request').exists()).toBe(false);

      loadMoreRequest.resolve({
        items: makeRange(4, 2, 'login'),
        p: 2,
        s: 3,
        t: 5,
      });
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(5);

      wrapper
        .findComponent({ name: 'ASegmented' })
        .vm.$emit('update:value', 'operation');
      await wrapper.vm.$nextTick();
      expect(
        wrapper.findAll('[data-testid="profile-activity-skeleton-row"]'),
      ).toHaveLength(3);
      expect(wrapper.findAll('.timeline-skeleton-request')).toHaveLength(3);

      operationLoad.resolve({
        items: makeRange(1, 2, 'operation'),
        p: 1,
        s: 3,
        t: 2,
      });
      await flushPromises();
      expect(wrapper.findAll('[data-testid="profile-event"]')).toHaveLength(2);
    } finally {
      wrapper.unmount();
    }
  });
});
