<script setup lang="ts">
  import { Lock, Message } from '@element-plus/icons-vue'
  defineProps<{ title: string; description?: string; icon?: 'shield' | 'mail' | 'lock' }>()
  const symbols = { lock: Lock, mail: Message }
</script>

<template>
  <ElDialog
    class="art-verification-dialog"
    append-to-body
    align-center
    :title="title"
    width="min(456px, calc(100vw - 32px))"
  >
    <template #header="{ titleId, titleClass }">
      <div class="verification-heading">
        <span v-if="icon !== 'shield'" class="verification-symbol" aria-hidden="true"
          ><ElIcon><component :is="symbols[icon || 'lock']" /></ElIcon
        ></span>
        <div>
          <h2 :id="titleId" :class="titleClass">{{ title }}</h2>
          <p v-if="description">{{ description }}</p>
        </div>
      </div>
    </template>
    <div v-if="icon === 'shield'" class="verification-shield" aria-hidden="true">
      <ArtSvgIcon icon="ri:shield-check-line" />
    </div>
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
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
    padding: 24px 48px 20px 24px;
    margin: 0;
  }
  .art-verification-dialog .el-dialog__headerbtn {
    top: 10px;
    right: 10px;
  }
  .art-verification-dialog .verification-heading {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .art-verification-dialog .verification-symbol {
    flex: 0 0 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: calc(var(--el-border-radius-base) + 5px);
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    font-size: 21px;
  }
  .art-verification-dialog .verification-heading h2 {
    margin: 1px 0 0;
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
    color: var(--el-text-color-regular);
    font-weight: 500;
  }
  .art-verification-dialog .el-dialog__footer {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 14px 24px;
    border-top: 1px solid var(--el-border-color-lighter);
    background: var(--el-fill-color-lighter);
  }
  .art-verification-dialog .el-dialog__footer .el-button {
    min-height: 36px;
    margin: 0;
  }
  .verification-delivery {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    width: 100%;
  }
  .verification-delivery > span {
    flex: 1 1 12ch;
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }
  .verification-mailbox {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 16px;
    padding: 11px 14px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
    border-radius: var(--el-border-radius-base);
    overflow-wrap: anywhere;
  }
  .verification-mailbox .el-icon {
    flex-shrink: 0;
    color: var(--el-text-color-secondary);
  }
  .verification-methods {
    display: grid;
    gap: 8px;
    margin: 0;
  }
  .verification-methods .el-button {
    width: 100%;
    height: auto;
    padding: 12px 14px;
    margin: 0;
    text-align: start;
    justify-content: flex-start;
  }
  .verification-methods .el-button > span {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 12px;
    white-space: normal;
  }
  .verification-methods .method-arrow {
    margin-inline-start: auto;
    color: var(--el-text-color-secondary);
  }
  .verification-recovery-input input {
    font-family: ui-monospace, Menlo, monospace;
    letter-spacing: 0.1em;
  }
</style>
