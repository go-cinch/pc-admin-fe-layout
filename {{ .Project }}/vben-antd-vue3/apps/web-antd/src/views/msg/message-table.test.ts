import { flushPromises, mount } from '@vue/test-utils';

import { DatePicker, Select } from 'ant-design-vue';
import dayjs from 'dayjs';
import { expect, it, vi } from 'vitest';

import { required } from '../../../../../scripts/test-utils/required';
import MessageTable from './message-table.vue';

const send = vi.hoisted(() => vi.fn().mockResolvedValue({ id: 1 }));
const broadcastExpiryDays = vi.hoisted(() => ({ value: 30 }));
vi.mock('@vben/icons', async (original) => ({
  ...(await original<typeof import('@vben/icons')>()),
  IconifyIcon: { render: () => null },
}));
vi.mock('#/api/msg', () => ({ msgApi: { send }, msgChanged: vi.fn() }));
vi.mock('#/api', () => ({}));
vi.mock('#/api/system', () => ({}));
vi.mock('#/store/system-properties', async () => {
  const { computed } = await import('vue');
  return {
    loadSystemProperties: vi.fn().mockResolvedValue(undefined),
    msgBroadcastExpiryDays: computed(() => broadcastExpiryDays.value),
  };
});
vi.mock('#/locales', () => ({
  $t: (key: string, values?: Record<string, unknown>) =>
    values?.days === undefined ? key : `${key}:${values.days}`,
}));
vi.mock('#/composables/use-permissions', () => ({
  usePermissions: () => ({ hasButton: () => true, hasPage: () => false }),
}));
vi.mock('@vben/stores', () => ({
  useUserStore: () => ({}),
  useTimezoneStore: () => ({ timezone: 'UTC' }),
}));
vi.mock('#/composables/use-default-page-size', async () => {
  const { ref } = await import('vue');
  return { useDefaultPageSize: () => ref(10) };
});

it('requires an explicit audience for each new message', async () => {
  const wrapper = mount(MessageTable, {
    props: { sent: true },
    global: {
      stubs: {
        ManagementSearch: true,
        ManagementToolbar: true,
        ManagementViewSwitch: true,
        AssociationEditor: true,
        ManagementDrawer: {
          props: ['open'],
          template:
            '<section v-if="open" role="dialog"><slot /><footer><slot name="footer" /></footer></section>',
        },
      },
    },
  });
  try {
    const compose = () =>
      required(
        wrapper
          .findAll('button')
          .find((button) => button.text() === 'msg.send'),
      ).trigger('click');
    await compose();
    const dialog = wrapper.get('[role="dialog"]');
    const select = required(
      wrapper
        .findAllComponents(Select)
        .find((item) => item.props('id') === 'msg-scope'),
    );
    expect(select.props('value')).toBeUndefined();
    expect(dialog.text()).not.toContain('msg.broadcastHint');
    await dialog.get('input[aria-label="msg.title"]').setValue('Title');
    await dialog.get('textarea').setValue('Body');
    const submit = dialog.get('footer button:last-child');
    await submit.trigger('click');
    expect(dialog.get('.ant-form-item-explain-error').text()).toBe(
      'msg.chooseAudience',
    );
    expect(send).not.toHaveBeenCalled();
    select.vm.$emit('update:value', 'targeted');
    await submit.trigger('click');
    expect(send).not.toHaveBeenCalled();
    expect(dialog.text()).toContain('msg.recipientError');
    select.vm.$emit('update:value', 'all');
    await flushPromises();
    expect(dialog.text()).toContain('msg.broadcastHint');
    const picker = wrapper.findComponent(DatePicker);
    expect(picker.props('placeholder')).toBe('msg.broadcastExpiryPlaceholder:30');
    const disabledDate = picker.props('disabledDate') as (
      current: dayjs.Dayjs,
    ) => boolean;
    expect(disabledDate(dayjs().subtract(1, 'day'))).toBe(true);
    expect(disabledDate(dayjs().add(15, 'day'))).toBe(false);
    expect(disabledDate(dayjs().add(31, 'day'))).toBe(true);
    await submit.trigger('click');
    await flushPromises();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: 'Title',
        scope: 'all',
        recipient_ids: [],
      }),
      expect.any(String),
      expect.anything(),
    );
    await compose();
    expect(wrapper.get('[role="dialog"]').text()).toContain(
      'msg.chooseAudience',
    );
    expect(wrapper.get('[role="dialog"]').text()).not.toContain(
      'msg.broadcastHint',
    );
  } finally {
    wrapper.unmount();
  }
});
