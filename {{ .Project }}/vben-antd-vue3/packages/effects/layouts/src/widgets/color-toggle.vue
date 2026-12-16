<script setup lang="ts">
import type { BuiltinThemePreset } from '@vben/preferences';
import type { BuiltinThemeType } from '@vben/types';

import { Palette } from '@vben/icons';
import {
  COLOR_PRESETS,
  preferences,
  updateUserPreferences as updatePreferences,
  usePreferences,
} from '@vben/preferences';
import { pickReadableForeground } from '@vben/utils';

import { VbenIconButton } from '@vben-core/shadcn-ui';

defineOptions({
  name: 'AuthenticationColorToggle',
});

const { isDark } = usePreferences();

function swatchStyle(preset: BuiltinThemePreset) {
  if (isDark.value && preset.darkPrimaryColor) {
    return {
      background: `linear-gradient(135deg, ${preset.color} 48%, ${preset.darkPrimaryColor} 52%)`,
    };
  }
  return { backgroundColor: preset.color };
}

function handleUpdate(colorPrimary: string, type: BuiltinThemeType) {
  updatePreferences({
    theme: {
      colorPrimary,
      builtinType: type,
    },
  });
}
</script>

<template>
  <div class="group relative flex items-center overflow-hidden">
    <div
      class="flex w-0 overflow-hidden transition-all duration-500 ease-out group-hover:w-60"
    >
      <template v-for="preset in COLOR_PRESETS" :key="preset.color">
        <VbenIconButton
          class="flex-center shrink-0"
          @click="handleUpdate(preset.color, preset.type)"
        >
          <div
            :style="swatchStyle(preset)"
            class="relative flex-center size-5 rounded-full ring-1 ring-inset ring-foreground/25 hover:scale-110"
          >
            <svg
              v-if="preferences.theme.builtinType === preset.type"
              :style="{
                color: pickReadableForeground(
                  isDark && preset.darkPrimaryColor
                    ? preset.darkPrimaryColor
                    : preset.color,
                ),
              }"
              class="size-3.5"
              height="1em"
              viewBox="0 0 15 15"
              width="1em"
            >
              <path
                clip-rule="evenodd"
                d="M11.467 3.727c.289.189.37.576.181.865l-4.25 6.5a.625.625 0 0 1-.944.12l-2.75-2.5a.625.625 0 0 1 .841-.925l2.208 2.007l3.849-5.886a.625.625 0 0 1 .865-.181"
                fill="currentColor"
                fill-rule="evenodd"
              />
            </svg>
          </div>
        </VbenIconButton>
      </template>
    </div>

    <VbenIconButton>
      <Palette class="size-4 text-primary-text" />
    </VbenIconButton>
  </div>
</template>
