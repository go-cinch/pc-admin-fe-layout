<script setup lang="ts">
  import { authClient } from '@/api/auth-service'
  import {
    sendMailTemplateTest,
    type MailContent,
    type MailLocale,
    type MailTemplate
  } from '@/api/mail-template'
  import { publicOptions } from '@/api/onboarding'
  import { $t } from '@/locales'
  import {
    emptyContent,
    emptyTranslation,
    enabledMailLanguages,
    firstTranslationError,
    mailLanguageLabel,
    parameterNames
  } from './content'

  const props = defineProps<{ record: MailTemplate; locale: MailLocale }>()
  const open = defineModel<boolean>({ required: true }),
    router = useRouter()
  const selected = ref<MailLocale>(props.locale),
    recipient = ref(''),
    loading = ref(false),
    sending = ref(false),
    error = ref(''),
    accountError = ref(false),
    attempted = ref(false)
  const snapshot = ref<MailContent>(emptyContent())
  const source = computed(() => {
    snapshot.value[selected.value] ??= emptyTranslation()
    return snapshot.value[selected.value]!
  })
  const values = computed(() => source.value.preview_values)
  const invalidContent = computed(() =>
    firstTranslationError({ [selected.value]: source.value }, true, [selected.value])
  )
  const names = computed(() =>
    parameterNames([source.value.subject, source.value.html, source.value.text].join('\n'))
  )
  const t = (key: string) => $t('mailTemplate.' + key)
  const languageOptions = computed(() => {
    const configured = enabledMailLanguages()
    const tags = [
      ...new Set([...configured.map((item) => item.tag), ...Object.keys(snapshot.value)])
    ]
    return tags.map((tag) => ({
      value: tag,
      label: mailLanguageLabel(tag, configured)
    }))
  })
  let generation = 0,
    pending: { input: string; key: string } | undefined
  function clearFailure() {
    attempted.value = false
    error.value = ''
    pending = undefined
  }
  async function loadRecipient() {
    const run = ++generation
    recipient.value = ''
    accountError.value = false
    loading.value = true
    try {
      const { data } = await authClient.get<{
        id: number
        email?: string
        email_verified_at?: number
      }>('/info', { params: { f: 'id,email,email_verified_at' } })
      if (run === generation) recipient.value = data.email_verified_at ? (data.email ?? '') : ''
    } catch {
      if (run === generation) accountError.value = true
    } finally {
      if (run === generation) loading.value = false
    }
  }
  watch(selected, clearFailure)
  watch(
    open,
    (shown) => {
      generation++
      if (!shown) return
      selected.value = props.locale
      snapshot.value = JSON.parse(JSON.stringify(props.record.content))
      clearFailure()
      void loadRecipient()
    },
    { immediate: true }
  )
  onBeforeUnmount(() => {
    generation++
  })
  async function send() {
    if (!recipient.value || sending.value || loading.value || accountError.value) return
    attempted.value = true
    error.value = ''
    if (invalidContent.value || names.value.some((name) => !values.value[name]?.trim())) return
    const { subject, html, text } = source.value
    const input = {
      locale: selected.value,
      content: { subject, html, text },
      values: Object.fromEntries(names.value.map((name) => [name, values.value[name]]))
    }
    const fingerprint = JSON.stringify(input)
    if (pending?.input !== fingerprint) pending = { input: fingerprint, key: crypto.randomUUID() }
    const run = generation
    sending.value = true
    try {
      await sendMailTemplateTest(props.record.id, input, pending.key)
      if (run === generation) {
        pending = undefined
        open.value = false
        ElMessage.success(t('testSent'))
      }
    } catch (cause: any) {
      if (run !== generation) return
      const code = cause.response?.data?.error_code
      if (code === 'MAIL_TEMPLATE_EMAIL_REQUIRED') recipient.value = ''
      error.value =
        code === 'MAIL_TEMPLATE_DELIVERY_UNAVAILABLE'
          ? t('testUnavailable')
          : cause.response?.data?.msg || cause.message
      if (cause.response?.status >= 400 && cause.response.status < 500) pending = undefined
    } finally {
      if (run === generation) sending.value = false
    }
  }
  function bind() {
    open.value = false
    void router.push({ path: '/profile', query: { tab: 'security', focus: 'email' } })
  }
</script>

<template>
  <ElDialog
    v-model="open"
    :title="t('testSend')"
    width="min(560px, 95vw)"
    :show-close="!sending"
    :close-on-click-modal="!sending"
    :close-on-press-escape="!sending"
  >
    <p class="test-send-hint">{{ t('testSendHint') }}</p>
    <ElAlert
      v-if="invalidContent"
      type="error"
      :title="t('testContentInvalid')"
      :closable="false"
      class="test-send-alert"
    />
    <ElAlert v-if="error" type="error" :title="error" :closable="false" class="test-send-alert" />
    <ElForm class="test-send-form" label-position="top" :disabled="sending" @submit.prevent="send">
      <ElFormItem :label="t('testLanguage')">
        <ElSegmented v-model="selected" :options="languageOptions" />
      </ElFormItem>
      <ElFormItem :label="t('recipient')">
        <ElSkeleton v-if="loading" animated style="width: 100%">
          <template #template>
            <ElSkeletonItem variant="text" style="width: 220px; height: 18px" />
          </template>
        </ElSkeleton>
        <ElAlert v-else-if="accountError" type="error" :title="t('loadFailed')" :closable="false">
          <ElButton size="small" @click="loadRecipient">{{ t('retry') }}</ElButton>
        </ElAlert>
        <span v-else-if="recipient" class="test-recipient" data-testid="mail-test-recipient">
          {{ recipient }}
        </span>
        <div v-else class="test-recipient-missing">
          <span>{{
            t(publicOptions?.email_enabled === false ? 'testUnavailable' : 'bindEmailRequired')
          }}</span>
          <ElButton v-if="publicOptions?.email_enabled !== false" @click="bind">
            {{ t('bindEmail') }}
          </ElButton>
        </div>
      </ElFormItem>
      <h3 v-if="names.length">{{ t('testParameters') }}</h3>
      <ElFormItem
        v-for="name in names"
        :key="name"
        :label="name"
        :error="attempted && !values[name]?.trim() ? t('testValueRequired') : ''"
        required
      >
        <ElInput
          v-model="values[name]"
          :aria-label="name"
          type="textarea"
          :autosize="{ minRows: 1, maxRows: 4 }"
          maxlength="10000"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton :disabled="sending" @click="open = false">{{ t('cancel') }}</ElButton>
      <ElButton
        type="primary"
        :disabled="loading || !recipient || accountError"
        :loading="sending"
        @click="send"
      >
        {{ t('sendTest') }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
  .test-send-hint {
    margin: 0 0 16px;
    color: var(--el-text-color-secondary);
  }

  .test-send-alert {
    margin-block-end: 16px;
  }

  .test-send-form {
    max-height: 55vh;
    padding-inline-end: 4px;
    overflow: auto;
  }

  .test-send-form h3 {
    margin-bottom: 12px;
    font-weight: 600;
  }

  .test-recipient {
    overflow-wrap: anywhere;
  }

  .test-recipient-missing {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    color: var(--el-text-color-secondary);
  }
</style>
