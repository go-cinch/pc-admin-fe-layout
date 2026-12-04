<script setup lang="ts">
  import { ref } from 'vue'
  import { $t } from '@/locales'

  defineProps<{
    title: string
    entity: string
    recordId?: number
    mode: 'detail' | 'create' | 'edit'
    size: string
    busy?: boolean
    beforeClose?: (done: () => void) => void
  }>()
  const open = defineModel<boolean>('open', { required: true })
  const heading = ref<HTMLElement>()
</script>

<template>
  <ElDrawer
    v-model="open"
    data-testid="management-drawer"
    header-class="management-drawer-header"
    body-class="management-drawer-body"
    footer-class="management-drawer-footer"
    :title="title"
    :size="size"
    :before-close="beforeClose"
    :show-close="false"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    destroy-on-close
    @open-auto-focus="heading?.focus({ preventScroll: true })"
  >
    <template #header="{ close }">
      <div class="drawer-heading" data-testid="management-drawer-heading">
        <div class="drawer-breadcrumb">
          <span>{{ $t('pc.system.menu.system') }}</span>
          <span aria-hidden="true">/</span>
          <span>{{ entity }}</span>
        </div>
        <div class="drawer-title">
          <h2 ref="heading" tabindex="-1">{{ title }}</h2>
          <span v-if="recordId !== undefined">#{{ recordId }}</span>
        </div>
        <div v-if="$slots.description" class="drawer-description">
          <slot name="description" />
        </div>
        <div class="drawer-controls">
          <slot name="controls" />
          <ElButton text :disabled="busy" :aria-label="$t('pc.system-cards.close')" @click="close">
            <ArtSvgIcon icon="lucide:x" />
          </ElButton>
        </div>
      </div>
    </template>
    <div :data-mode="mode" :aria-busy="busy" data-testid="management-drawer-body">
      <slot />
    </div>
    <template #footer>
      <div class="drawer-actions"><slot name="footer" /></div>
    </template>
  </ElDrawer>
</template>

<style scoped>
  :global(.management-drawer-header.el-drawer__header) {
    padding: 24px 28px 20px;
    margin: 0;
    border-bottom: 1px solid var(--el-border-color);
  }

  :global(.management-drawer-body.el-drawer__body) {
    padding: 28px;
    overscroll-behavior: contain;
  }

  :global(.management-drawer-footer.el-drawer__footer) {
    padding: 18px 28px;
    border-top: 1px solid var(--el-border-color);
  }

  .drawer-heading {
    position: relative;
    width: 100%;
    min-width: 0;
    color: var(--el-text-color-primary);
  }

  .drawer-breadcrumb,
  .drawer-description {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .drawer-breadcrumb {
    padding-inline-end: 86px;
    margin-bottom: 14px;
  }

  .drawer-title {
    display: flex;
    gap: 16px;
    align-items: baseline;
    justify-content: space-between;
  }

  .drawer-title h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 650;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .drawer-title span {
    flex: none;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .drawer-description {
    margin-top: 10px;
  }

  .drawer-controls {
    position: absolute;
    inset-block-start: -8px;
    inset-inline-end: -10px;
    display: flex;
    align-items: center;
  }

  .drawer-controls :deep(.el-button + .el-button),
  .drawer-actions :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }

  .drawer-controls :deep(.el-button) {
    width: 36px;
    height: 36px;
    padding: 0;
    font-size: 16px;
  }

  .drawer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }

  .drawer-actions :deep(.el-button) {
    min-height: 38px;
    padding-inline: 18px;
  }

  @media (max-width: 600px) {
    :global(.management-drawer-body.el-drawer__body) {
      padding: 22px 20px;
    }

    .drawer-actions :deep(.el-button) {
      padding-inline: 12px;
    }
  }
</style>
