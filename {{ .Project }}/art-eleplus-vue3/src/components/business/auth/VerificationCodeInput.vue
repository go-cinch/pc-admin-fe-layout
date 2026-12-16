<script setup lang="ts">
  import { verificationDigits } from '@/utils/verification-digits'
  defineOptions({ inheritAttrs: false })
  import type { InputInstance } from 'element-plus'
  const props = defineProps<{
    label: string
    failures?: number
    failureMessage?: string
    disabled?: boolean
    recovery?: boolean
    compact?: boolean
    verified?: boolean
  }>()
  const input = ref<InputInstance>()
  const inputId = useId()
  watch(
    () => props.failures,
    (attempt) => {
      if (!attempt || attempt < 2) return
      const field = input.value?.$el as HTMLElement | undefined
      if (!field) return
      field.classList.remove('is-shaking')
      // Commit the idle frame so the same invalid value can trigger another shake.
      void field.offsetWidth
      field.classList.add('is-shaking')
    },
    { flush: 'post' }
  )
  defineExpose({ focus: () => input.value?.focus() })
  const code = defineModel<string>({ required: true })
</script>

<template>
  <ElInput
    ref="input"
    v-bind="$attrs"
    v-model="code"
    class="art-code-input verification-code-control"
    size="large"
    type="text"
    :inputmode="recovery ? 'text' : 'numeric'"
    :autocomplete="recovery ? 'off' : 'one-time-code'"
    :aria-label="label"
    :aria-invalid="!!failures"
    :aria-describedby="failures ? inputId : undefined"
    :disabled="disabled"
    :class="{
      'has-error': failures,
      'is-shaking': !!failures,
      'is-recovery': recovery,
      'is-compact': compact,
      'is-verified': verified && !failures
    }"
    :placeholder="recovery ? $t('verificationDesign.enterRecovery') : '000000'"
    :formatter="recovery ? undefined : verificationDigits"
    :parser="recovery ? undefined : verificationDigits"
    spellcheck="false"
  />
  <span v-if="failures" :id="inputId" class="sr-only" role="alert">
    {{ failureMessage || $t('gate.codeRequired') }}
  </span>
</template>

<style scoped>
  .art-code-input {
    min-width: 0;
  }
  .art-code-input :deep(.el-input__wrapper) {
    padding: 0 12px;
    min-height: 46px;
    background-color: var(--el-fill-color-blank);
    border-radius: calc(var(--el-border-radius-base) + 2px);
  }
  .art-code-input :deep(.el-input__inner) {
    height: 44px;
    text-align: center;
    text-indent: 0.48em;
    letter-spacing: 0.48em;
    font:
      500 23px/1.3 ui-monospace,
      SFMono-Regular,
      Consolas,
      monospace;
    font-variant-numeric: tabular-nums;
  }
  .art-code-input :deep(.el-input__inner::placeholder) {
    color: var(--el-text-color-placeholder);
  }
  .art-code-input :deep(.el-input__wrapper.is-focus) {
    box-shadow:
      0 0 0 1px var(--el-color-primary) inset,
      0 0 0 3px var(--el-color-primary-light-9);
  }
  .art-code-input.is-recovery :deep(.el-input__inner) {
    text-align: start;
    text-indent: 0;
    letter-spacing: 0.08em;
    font-size: 15px;
  }
  .art-code-input.is-compact {
    width: min(100%, 12.5rem);
    container-type: inline-size;
  }
  .art-code-input.is-compact :deep(.el-input__wrapper) {
    min-height: 40px;
    padding: 0 6px;
  }
  .art-code-input.is-compact :deep(.el-input__inner) {
    --digit-gap: clamp(0px, calc((100cqi - 6ch - 12px) / 7), 12px);
    height: 38px;
    padding: 0;
    letter-spacing: var(--digit-gap);
    text-indent: var(--digit-gap);
  }
  .art-code-input.is-shaking {
    animation: verification-code-failure 400ms ease-in-out both;
  }
  .art-code-input.is-verified {
    animation: verification-code-success 720ms ease-out both;
  }
  .art-code-input.is-verified :deep(.el-input__inner) {
    color: var(--el-color-success);
  }
  .art-code-input.is-verified :deep(.el-input__wrapper) {
    background-color: var(--el-color-success-light-9);
    box-shadow: 0 0 0 1px var(--el-color-success) inset;
  }
  .art-code-input.has-error :deep(.el-input__inner) {
    color: var(--el-color-danger);
  }
  @keyframes verification-code-success {
    0%,
    100% {
      transform: scale(1);
    }
    35% {
      transform: scale(1.008);
    }
  }
  @keyframes verification-code-failure {
    0%,
    100% {
      transform: translateX(0);
    }
    25%,
    75% {
      transform: translateX(-3px);
    }
    50% {
      transform: translateX(3px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .art-code-input.is-shaking,
    .art-code-input.is-verified {
      animation: none;
    }
  }
  .art-code-input.has-error :deep(.el-input__wrapper) {
    background-color: var(--el-color-danger-light-9);
    box-shadow: 0 0 0 1px var(--el-color-danger) inset;
  }
  @media (max-width: 420px) {
    .art-code-input :deep(.el-input__inner) {
      font-size: 20px;
      letter-spacing: 0.33em;
      text-indent: 0.33em;
    }
  }
</style>
