<template>
  <div class="setting-drawer">
    <ElDrawer
      size="min(360px,100vw)"
      :title="$t('gate.preferences')"
      v-model="visible"
      :lock-scroll="true"
      :show-close="false"
      :close-on-press-escape="shortcutEnabled('global_escape')"
      :before-close="handleClose"
      :destroy-on-close="false"
      modal-class="setting-modal"
      @open="handleOpen"
      @close="handleDrawerClose"
    >
      <template #header="{ titleId }">
        <slot name="header" :title-id="titleId" />
      </template>
      <div class="drawer-con">
        <slot />
      </div>
      <template #footer>
        <slot name="footer" />
      </template>
    </ElDrawer>
  </div>
</template>

<script setup lang="ts">
  import { shortcutEnabled } from '@/store/art-preferences'

  interface Props {
    modelValue: boolean
  }

  interface Emits {
    (e: 'update:modelValue', value: boolean): void
    (e: 'open'): void
    (e: 'close'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const visible = computed({
    get: () => props.modelValue,
    set: (value: boolean) => emit('update:modelValue', value)
  })

  const handleOpen = () => {
    emit('open')
  }

  const handleDrawerClose = () => {
    emit('close')
  }

  const handleClose = () => {
    visible.value = false
  }
</script>
