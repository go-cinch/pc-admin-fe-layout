<script setup lang="ts">
import type { MailLocale } from '#/api/mail-template';
import type { MailLanguageOption } from './content';

import { computed } from 'vue';

import { Form, FormItem, Input, Modal } from 'ant-design-vue';

import { $t } from '#/locales';

import { enabledMailLanguages } from './content';

const props = defineProps<{
  editing: boolean;
  error: string;
  languages?: MailLanguageOption[];
  form: Record<string, string>;
}>();
const emit = defineEmits<{
  name: [value: string];
  sample: [language: MailLocale, value: string];
  confirm: [];
}>();
const open = defineModel<boolean>('open', { required: true });
const t = (key: string, values?: Record<string, unknown>) =>
  $t(`mail-template.${key}`, values ?? {});
const languageList = computed(() => props.languages ?? enabledMailLanguages());
function previewLabel(language: MailLanguageOption) {
  if (language.tag === 'zh-CN') return t('previewValueZh');
  if (language.tag === 'en-US') return t('previewValueEn');
  return t('previewValueFor', { language: language.name });
}
</script>

<template>
  <Modal
    v-model:open="open"
    :title="t(editing ? 'setPreview' : 'insertParameter')"
    :ok-text="t(editing ? 'confirm' : 'insert')"
    :cancel-text="t('cancel')"
    :mask-closable="false"
    @ok="emit('confirm')"
  >
    <Form class="parameter-form" layout="horizontal" @submit.prevent>
      <FormItem :label="t('parameterName')">
        <Input
          v-if="!editing"
          :value="props.form.name"
          :aria-label="t('parameterName')"
          :placeholder="t('parameterPlaceholder')"
          @update:value="emit('name', $event)"
        /><code v-else>{{ props.form.name }}</code> </FormItem
      ><FormItem
        v-for="language in languageList"
        :key="language.tag"
        :label="previewLabel(language)"
        :validate-status="error ? 'error' : undefined"
        :help="error ? t(error) : undefined"
      >
        <Input
          :value="props.form[language.tag] ?? ''"
          @update:value="emit('sample', language.tag, $event)"
          :aria-label="previewLabel(language)"
          :placeholder="t('valuePlaceholder')"
          @press-enter="emit('confirm')"
        />
      </FormItem>
    </Form>
  </Modal>
</template>

<style scoped>
.parameter-form {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 24px 12px;
  padding-top: 16px;
}

.parameter-form :deep(.ant-form-item),
.parameter-form :deep(.ant-form-item-row) {
  display: contents;
}

.parameter-form :deep(.ant-form-item-label) {
  align-self: center;
  padding: 0;
}

.parameter-form :deep(.ant-form-item-control) {
  min-width: 0;
}

.parameter-form :deep(.ant-input:not(textarea)),
.parameter-form :deep(.ant-input-affix-wrapper) {
  min-height: var(--vben-input-height, 2.75rem);
}

.parameter-form :deep(.ant-input-affix-wrapper .ant-input) {
  min-height: 0;
}

@media (max-width: 480px) {
  .parameter-form {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .parameter-form :deep(.ant-form-item-label) {
    text-align: start;
  }

  .parameter-form :deep(.ant-form-item-control) {
    margin-bottom: 16px;
  }
}
</style>
