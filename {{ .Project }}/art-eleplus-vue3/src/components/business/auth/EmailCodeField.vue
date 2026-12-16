<script setup lang="ts">
  import VerificationCodeInput from './VerificationCodeInput.vue'
  import { $t } from '@/locales'
  defineProps<{
    address: string
    busy: boolean
    verifying?: boolean
    verified?: boolean
    remaining: number
    valid: boolean
    failures: number
  }>()
  const emit = defineEmits<{ send: []; edit: [] }>()
  const code = defineModel<string>({ required: true })
  const inputId = useId()
  const input = ref<InstanceType<typeof VerificationCodeInput>>()
  onMounted(() => input.value?.focus())
</script>
<template>
  <div class="mail-code-step">
    <div class="mail-code-label">
      <label :for="inputId">{{ $t('gate.code') }}</label>
      <span
        >{{ address }}
        <ElButton link type="primary" :disabled="busy" @click="emit('edit')">{{
          $t('verificationDesign.changeAddress')
        }}</ElButton></span
      >
    </div>
    <VerificationCodeInput
      ref="input"
      :id="inputId"
      v-model="code"
      name="verification_code"
      :label="$t('gate.code')"
      :failures="failures"
      :verified="verified"
      :disabled="busy || verifying || verified || !valid"
    />
    <div v-if="!verifying" class="mail-code-resend"
      ><ElButton link type="primary" :disabled="busy || remaining > 0" @click="emit('send')">{{
        remaining ? $t('gate.resend', { seconds: remaining }) : $t('verificationDesign.resendCode')
      }}</ElButton></div
    >
  </div>
</template>
<style scoped>
  .mail-code-label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
    font-size: 14px;
  }
  .mail-code-label label {
    flex: none;
  }
  .mail-code-label span {
    text-align: end;
    overflow-wrap: anywhere;
    color: var(--el-text-color-secondary);
  }
  .mail-code-resend {
    display: flex;
    justify-content: flex-end;
    margin: 14px 0 24px;
  }
</style>
