<script setup lang="ts">
  defineProps<{ label: string; disabled?: boolean; small?: boolean }>()
  const checked = defineModel<boolean>({ default: false })
</script>

<template>
  <ElSwitch
    v-model="checked"
    class="management-switch"
    :size="small ? 'small' : 'default'"
    :aria-label="label"
    :disabled="disabled"
  />
</template>

<style scoped>
  .management-switch {
    flex: none;
  }
</style>
