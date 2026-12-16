<script setup lang="ts">
  import type { MailLocale } from '@/api/mail-template'
  import type { MailLanguageOption } from './content'

  import { computed } from 'vue'
  import { Modal } from '@/components/catalog/element-adapter'
  import { $t } from '@/locales'
  import { enabledMailLanguages } from './content'

  const props = defineProps<{
    editing: boolean
    error: string
    languages?: MailLanguageOption[]
    form: Record<string, string>
  }>()
  const emit = defineEmits<{
    name: [value: string]
    sample: [language: MailLocale, value: string]
    confirm: []
  }>()
  const open = defineModel<boolean>('open', { required: true })
  const t = (key: string, values?: Record<string, string | number>) =>
    $t(`mailTemplate.${key}`, values ?? {})
  const languageList = computed(() => props.languages ?? enabledMailLanguages())
  function previewLabel(language: MailLanguageOption) {
    if (language.tag === 'zh-CN') return t('previewValueZh')
    if (language.tag === 'en-US') return t('previewValueEn')
    return t('previewValueFor', { language: language.name })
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
    <ElForm class="parameter-form" label-position="left" label-width="auto" @submit.prevent>
      <ElFormItem :label="t('parameterName')">
        <ElInput
          v-if="!editing"
          :model-value="props.form.name ?? ''"
          :aria-label="t('parameterName')"
          :placeholder="t('parameterPlaceholder')"
          @update:model-value="emit('name', $event)"
        /><code v-else>{{ props.form.name }}</code> </ElFormItem
      ><ElFormItem
        v-for="language in languageList"
        :key="language.tag"
        :label="previewLabel(language)"
        :error="error ? t(error) : undefined"
      >
        <ElInput
          :model-value="props.form[language.tag] ?? ''"
          @update:model-value="emit('sample', language.tag, $event)"
          :aria-label="previewLabel(language)"
          :placeholder="t('valuePlaceholder')"
          @keyup.enter="emit('confirm')"
        />
      </ElFormItem>
    </ElForm>
  </Modal>
</template>

<style scoped>
  .parameter-form {
    display: grid;
    gap: 24px;
    padding-block-start: 16px;
  }
  .parameter-form .el-form-item {
    margin: 0;
    min-width: 0;
  }
  .parameter-form :deep(.el-form-item__content) {
    min-width: 0;
  }
  @media (max-width: 480px) {
    .parameter-form {
      gap: 16px;
    }
    .parameter-form .el-form-item {
      flex-direction: column;
      align-items: stretch;
    }
  }
</style>
