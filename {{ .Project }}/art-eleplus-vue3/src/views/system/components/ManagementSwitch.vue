<script setup lang="ts">
  defineProps<{ label: string; disabled?: boolean; small?: boolean }>()
  const checked = defineModel<boolean>({ default: false })
</script>

<template>
  <button
    type="button"
    role="switch"
    class="management-switch"
    :class="{ 'management-switch-small': small }"
    :aria-label="label"
    :aria-checked="checked"
    :disabled="disabled"
    @click="checked = !checked"
  />
</template>

<style scoped>
  .management-switch {
    --switch-height: 20px;
    --switch-thumb: 16px;
    display: inline-flex;
    flex: none;
    align-items: center;
    width: calc(var(--switch-height) * 2);
    height: var(--switch-height);
    padding: 2px;
    border: 0;
    border-radius: calc(var(--switch-height) / 2);
    background: var(--el-border-color);
    cursor: pointer;
  }

  .management-switch-small {
    --switch-height: 16px;
    --switch-thumb: 12px;
  }

  .management-switch::before {
    width: var(--switch-thumb);
    height: var(--switch-thumb);
    border-radius: 50%;
    background: var(--el-color-white);
    content: '';
  }

  .management-switch[aria-checked='true'] {
    justify-content: flex-end;
    background: var(--el-color-primary);
  }

  .management-switch:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  .management-switch:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
</style>
