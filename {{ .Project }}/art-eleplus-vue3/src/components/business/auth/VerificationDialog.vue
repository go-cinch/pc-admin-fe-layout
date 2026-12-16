<script setup lang="ts">
  const props = defineProps<{
    title: string
    description?: string
    icon?: 'shield' | 'shield-badge' | 'unlink' | 'rebind' | 'mail' | 'lock'
    verified?: boolean
    width?: string
  }>()

  const headerIcon = computed(() => {
    switch (props.icon) {
      case 'shield':
        return ''
      case 'shield-badge':
        return 'lucide:shield-check'
      case 'unlink':
        return 'lucide:unlink-2'
      case 'rebind':
        return 'lucide:arrow-right-left'
      case 'mail':
        return 'lucide:mail'
      default:
        return 'lucide:lock-keyhole'
    }
  })

  const dialogWidth = computed(
    () =>
      props.width ||
      (props.icon === 'shield'
        ? 'min(448px, calc(100vw - 32px))'
        : 'min(492px, calc(100vw - 32px))')
  )
</script>

<template>
  <ElDialog
    class="art-verification-dialog"
    append-to-body
    align-center
    :title="title"
    :width="dialogWidth"
  >
    <template #header="{ titleId, titleClass }">
      <div class="verification-heading">
        <span v-if="headerIcon" class="verification-symbol" aria-hidden="true">
          <ArtSvgIcon :icon="headerIcon" aria-hidden="true" />
        </span>
        <div>
          <h2 :id="titleId" :class="titleClass">{{ title }}</h2>
          <p v-if="description">{{ description }}</p>
        </div>
      </div>
    </template>
    <div
      v-if="icon === 'shield'"
      class="verification-shield"
      :class="{ 'is-success': verified }"
      aria-hidden="true"
    >
      <ArtSvgIcon icon="lucide:shield-check" aria-hidden="true" />
    </div>
    <slot />
    <template v-if="$slots.footer || $slots['footer-left']" #footer>
      <div v-if="$slots['footer-left']" class="verification-footer-left">
        <slot name="footer-left" />
      </div>
      <div class="verification-footer-actions">
        <slot name="footer" />
      </div>
    </template>
  </ElDialog>
</template>

<style>
  .el-dialog.art-verification-dialog {
    padding: 0;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--el-border-radius-base) + 8px);
    box-shadow: var(--el-box-shadow-dark);
    overflow: auto;
    max-height: calc(100dvh - 32px);
  }
  .art-verification-dialog .el-dialog__header {
    padding: 22px 48px 18px 24px;
    margin: 0;
  }
  .art-verification-dialog .el-dialog__headerbtn {
    top: 12px;
    right: 12px;
  }
  .art-verification-dialog .verification-heading {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .art-verification-dialog .verification-symbol {
    flex: 0 0 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: calc(var(--el-border-radius-base) + 4px);
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    font-size: 20px;
  }
  .art-verification-dialog .verification-symbol svg {
    width: 20px;
    height: 20px;
  }
  .art-verification-dialog .verification-heading h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--el-text-color-primary);
  }
  .art-verification-dialog .verification-heading p {
    margin: 4px 0 0;
    font-size: 13px;
    line-height: 1.55;
    color: var(--el-text-color-secondary);
  }
  .art-verification-dialog .el-dialog__body {
    /* Art gives dialog bodies a global important padding. This surface has its own gutters. */
    padding: 0 24px 22px !important;
  }
  .art-verification-dialog .verification-shield {
    display: grid;
    place-items: center;
    width: 76px;
    height: 76px;
    margin: 8px auto 30px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--el-color-primary) 12%, var(--el-bg-color));
    color: var(--el-color-primary);
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }
  .art-verification-dialog .verification-shield.is-success {
    background: color-mix(in srgb, var(--el-color-success) 14%, var(--el-bg-color));
    color: var(--el-color-success);
  }
  .art-verification-dialog .verification-shield svg {
    width: 36px;
    height: 36px;
  }
  .art-verification-dialog .el-form-item {
    margin-bottom: 16px;
  }
  .art-verification-dialog .el-form-item:last-child {
    margin-bottom: 0;
  }
  .art-verification-dialog .el-form-item__label {
    --el-component-custom-height: 22px;
    display: flex;
    width: 100%;
    padding: 0;
    color: var(--el-text-color-regular);
    font-weight: 500;
  }
  .verification-code-label-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
  }
  .verification-code-email {
    min-width: 0;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
  }
  .art-verification-dialog .el-dialog__footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 14px 24px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
  .art-verification-dialog .verification-footer-left {
    display: flex;
    align-items: center;
  }
  .art-verification-dialog .verification-footer-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-inline-start: auto;
  }
  .art-verification-dialog .el-dialog__footer .el-button {
    min-height: 36px;
    margin: 0;
  }
  .verification-delivery {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    width: 100%;
    margin-top: 8px;
    font-size: 13px;
  }
  .verification-intro,
  .verification-note {
    margin: 0;
    font-size: 13px;
    line-height: 21px;
    color: var(--el-text-color-secondary);
  }
  .verification-note {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    margin-top: 14px;
  }
  .verification-note svg {
    flex: none;
    width: 15px;
    height: 15px;
    margin-top: 3px;
  }
  .verification-methods {
    display: grid;
    gap: 10px;
    margin: 0;
  }
  .verification-help-toggle {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    height: 32px;
    padding: 4px 0;
    font: inherit;
    font-size: 13px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: 0;
  }
  .verification-help-toggle:enabled:hover,
  .verification-help-toggle:enabled:active {
    color: var(--el-color-primary);
  }
  .verification-help-toggle:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
  .verification-help-toggle svg {
    width: 14px;
    height: 14px;
    transition: transform 150ms ease;
  }
  .verification-help-toggle svg.is-open {
    transform: rotate(180deg);
  }
  .verification-recovery-input input {
    font-family: ui-monospace, Menlo, monospace;
    letter-spacing: 0.1em;
  }
</style>
