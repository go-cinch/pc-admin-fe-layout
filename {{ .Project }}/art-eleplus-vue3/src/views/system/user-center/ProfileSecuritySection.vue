<script setup lang="ts">
  defineProps<{
    title: string
    icon: string
    action?: string
    busy?: boolean
  }>()
  const open = defineModel<boolean>('open', { default: false })
  const contentId = useId()
  const actions = ref<HTMLElement>()

  function focusAction() {
    const button = actions.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    if (!button) return
    button.scrollIntoView({ block: 'center' })
    button.focus({ preventScroll: true })
  }

  defineExpose({ focusAction })
</script>

<template>
  <section class="profile-security-section">
    <header class="security-section-header">
      <span class="security-section-icon" aria-hidden="true">
        <ArtSvgIcon :icon="icon" />
      </span>
      <div class="security-section-heading">
        <div class="security-section-title">
          <h3>{{ title }}</h3>
          <slot name="status" />
        </div>
        <slot name="summary" />
      </div>
      <div v-if="action || $slots.actions" ref="actions" class="security-section-actions">
        <slot name="actions" :content-id="contentId">
          <ElButton
            v-if="action"
            :disabled="busy"
            :aria-expanded="open"
            :aria-controls="contentId"
            @click="open = !open"
          >
            {{ open ? $t('securityMethods.collapse') : action }}
          </ElButton>
        </slot>
      </div>
    </header>
    <div v-if="$slots.default" v-show="open" :id="contentId" class="security-section-content">
      <slot />
    </div>
  </section>
</template>

<style scoped>
  .profile-security-section {
    padding: 24px 26px;
  }
  .profile-security-section + .profile-security-section {
    border-top: 1px solid var(--el-border-color-lighter);
  }
  .security-section-header {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }
  .security-section-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-size: 18px;
  }
  .security-section-heading {
    flex: 1;
    min-width: 0;
    padding-top: 4px;
  }
  .security-section-title,
  .security-section-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .security-section-title h3 {
    font-size: 15px;
    font-weight: 600;
  }
  .security-section-heading :deep(p) {
    margin-top: 7px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .security-section-actions {
    justify-content: flex-end;
  }
  .security-section-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
  .security-section-content {
    max-width: 440px;
    margin: 20px 0 0 46px;
  }
  @media (max-width: 1100px) {
    .security-section-header {
      flex-wrap: wrap;
    }
    .security-section-actions {
      margin-left: auto;
    }
  }
  @media (max-width: 760px) {
    .profile-security-section {
      padding: 20px 18px;
    }
    .security-section-content {
      margin-left: 0;
    }
  }
</style>
