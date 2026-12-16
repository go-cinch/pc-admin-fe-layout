<script setup lang="ts">
import type { SwitchRootEmits, SwitchRootProps } from 'reka-ui';

import type { HTMLAttributes } from 'vue';

import { cn } from '@vben-core/shared/utils';

import { reactiveOmit } from '@vueuse/core';
import { SwitchRoot, SwitchThumb, useForwardPropsEmits } from 'reka-ui';

const props = defineProps<
  SwitchRootProps & { class?: HTMLAttributes['class'] }
>();

const emits = defineEmits<SwitchRootEmits>();

const delegatedProps = reactiveOmit(props, 'class');

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <SwitchRoot
    v-slot="slotProps"
    data-slot="switch"
    v-bind="forwarded"
    :class="
      cn(
        'peer data-[state=checked]:bg-primary-solid data-[state=checked]:border-primary-solid data-[state=unchecked]:bg-zinc-300 data-[state=unchecked]:border-zinc-400 dark:data-[state=unchecked]:bg-zinc-800 dark:data-[state=unchecked]:border-zinc-500 focus-visible:border-ring focus-visible:ring-ring/50 inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border shadow-xs transition-all outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  >
    <SwitchThumb
      data-slot="switch-thumb"
      :class="
        cn(
          'data-[state=checked]:bg-primary-solid-foreground data-[state=unchecked]:bg-white dark:data-[state=unchecked]:bg-zinc-400 pointer-events-none block size-3.5 rounded-full shadow-xs ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%+1px)] data-[state=unchecked]:translate-x-[1px]',
        )
      "
    >
      <slot name="thumb" v-bind="slotProps"></slot>
    </SwitchThumb>
  </SwitchRoot>
</template>
