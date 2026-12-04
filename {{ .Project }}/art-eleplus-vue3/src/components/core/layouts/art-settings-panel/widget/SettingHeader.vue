<template>
  <div class="flex items-center justify-between gap-3">
    <h2 :id="titleId" class="text-base font-semibold">{{ $t('gate.preferences') }}</h2>
    <div class="flex items-center gap-1">
      <button
        type="button"
        data-testid="reset-desktop-preferences"
        :aria-label="$t('setting.actions.resetConfig')"
        :title="$t('setting.actions.resetConfig')"
        class="flex-cc c-p size-7.5 rounded hover:bg-g-300/80"
        @click="$emit('reset')"
      >
        <ArtSvgIcon icon="lucide:rotate-cw" class="text-base" />
      </button>
      <button
        type="button"
        :aria-label="$t('setting.sections.pin')"
        :aria-pressed="desktopOptions.stickyPreferencesNavigation"
        :title="$t('setting.sections.pin')"
        class="flex-cc c-p size-7.5 rounded hover:bg-g-300/80"
        @click="
          desktopOptions.stickyPreferencesNavigation = !desktopOptions.stickyPreferencesNavigation
        "
      >
        <ArtSvgIcon
          :icon="desktopOptions.stickyPreferencesNavigation ? 'lucide:pin-off' : 'lucide:pin'"
          class="text-base"
        />
      </button>
      <button
        type="button"
        :aria-label="$t('mailTemplate.close')"
        @click="$emit('close')"
        class="flex-cc c-p size-7.5 !transition-all duration-200 rounded hover:bg-g-300/80"
      >
        <ArtSvgIcon icon="lucide:x" class="block text-base text-g-600" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { desktopOptions } from '@/store/art-preferences'

  defineProps<{ titleId: string }>()
  defineEmits<{
    close: []
    reset: []
  }>()
</script>
