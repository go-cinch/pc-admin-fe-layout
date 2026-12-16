<script setup lang="ts">
  defineProps<{
    action?: boolean
    description: string
    disabled?: boolean
    icon: string
    title: string
  }>()
</script>

<template>
  <component
    :is="action ? 'button' : 'div'"
    class="security-method-card"
    :disabled="action ? disabled : undefined"
    :type="action ? 'button' : undefined"
  >
    <span class="method-icon" aria-hidden="true">
      <ArtSvgIcon :icon="icon" aria-hidden="true" />
    </span>
    <span class="method-text">
      <strong>{{ title }}</strong>
      <small>{{ description }}</small>
    </span>
    <ArtSvgIcon v-if="action" icon="lucide:chevron-right" class="method-arrow" aria-hidden="true" />
  </component>
</template>

<style scoped>
  .security-method-card {
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    padding: 12px 14px;
    color: var(--el-text-color-primary);
    text-align: start;
    background: color-mix(in srgb, var(--el-color-primary) 4%, var(--el-bg-color));
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 14%, var(--el-border-color));
    border-radius: calc(var(--el-border-radius-base) + 4px);
    transition: border-color 150ms ease;
  }

  button.security-method-card:enabled:hover {
    cursor: pointer;
    border-color: color-mix(in srgb, var(--el-color-primary) 55%, transparent);
  }

  button.security-method-card:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  button.security-method-card:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .method-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border-radius: calc(var(--el-border-radius-base) + 2px);
  }

  .method-icon :deep(svg) {
    width: 18px;
    height: 18px;
  }

  .method-text {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .method-text strong {
    display: block;
    font-size: 14px;
    font-weight: 600;
    line-height: 22px;
  }

  .method-text small {
    display: block;
    margin-top: 2px;
    font-size: 13px;
    line-height: 20px;
    color: var(--el-text-color-secondary);
  }

  .method-arrow {
    flex: none;
    width: 16px;
    height: 16px;
    color: var(--el-color-primary);
  }
</style>
