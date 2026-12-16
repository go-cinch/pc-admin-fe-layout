<script setup lang="ts">
import type { TabDefinition } from '@vben-core/typings';

import type { TabConfig, TabsProps } from '../../types';

import { computed, ref } from 'vue';

import { Pin, PinOff, X } from '@vben-core/icons';
import { VbenContextMenu, VbenIcon } from '@vben-core/shadcn-ui';

interface Props extends TabsProps {}

defineOptions({
  name: 'VbenTabsChrome',
  inheritAttrs: false,
});

const props = withDefaults(defineProps<Props>(), {
  closeTitle: 'Close tab',
  contentClass: 'vben-tabs-content',
  contextMenus: () => [],
  gap: 7,
  pinTitle: 'Pin tab',
  tabs: () => [],
  unpinTitle: 'Unpin tab',
});

const emit = defineEmits<{
  close: [string];
  pin: [TabDefinition];
  unpin: [TabDefinition];
}>();
const active = defineModel<string>('active');

// @ts-expect-error - unused
const contentRef = ref();
// @ts-expect-error - unused
const tabRef = ref();

const style = computed(() => {
  const { gap } = props;
  return {
    '--gap': `${gap}px`,
    '--tab-radius': 'min(var(--gap), var(--radius))',
  };
});

const tabsView = computed(() => {
  return props.tabs.map((tab) => {
    const { fullPath, meta, name, path, key } = tab || {};
    const { affixTab, icon, newTabTitle, tabClosable, title } = meta || {};
    return {
      affixTab: !!affixTab,
      closable: Reflect.has(meta, 'tabClosable') ? !!tabClosable : true,
      fullPath,
      icon: icon as string,
      key,
      meta,
      name,
      path,
      title: (newTabTitle || title || name) as string,
    } as TabConfig;
  });
});

function onMouseDown(e: MouseEvent, tab: TabConfig) {
  if (
    e.button === 1 &&
    tab.closable &&
    !tab.affixTab &&
    tabsView.value.length > 1 &&
    props.middleClickToClose
  ) {
    e.preventDefault();
    e.stopPropagation();
    emit('close', tab.key);
  }
}
</script>

<template>
  <div
    ref="contentRef"
    :class="contentClass"
    :style="style"
    class="tabs-chrome flex! h-full w-max overflow-y-hidden pr-6"
  >
    <TransitionGroup name="slide-left">
      <div
        v-for="(tab, i) in tabsView"
        :key="tab.key"
        ref="tabRef"
        :class="[
          {
            'is-active': tab.key === active,
            draggable: !tab.affixTab,
            'affix-tab': tab.affixTab,
          },
        ]"
        :data-active-tab="active"
        :data-index="i"
        class="draggable group tabs-chrome__item translate-all relative -mr-3 flex h-full items-center select-none"
        data-tab-item="true"
        @click="active = tab.key"
        @mousedown="onMouseDown($event, tab)"
      >
        <VbenContextMenu
          :handler-data="tab"
          :menus="contextMenus"
          :modal="false"
          item-class="pr-6"
        >
          <div class="relative flex size-full items-center px-1">
            <!-- divider -->
            <div
              v-if="i !== 0 && tab.key !== active"
              class="tabs-chrome__divider absolute top-1/2 left-(--gap) z-0 h-4 w-px translate-y-[-50%] bg-border transition-all"
            ></div>
            <!-- background -->
            <div
              class="tabs-chrome__background absolute z-[-1] size-full px-[calc(var(--gap)-1px)] py-0 transition-opacity duration-150"
            >
              <div
                class="tabs-chrome__background-content h-full rounded-t-(--tab-radius) duration-150 group-[.is-active]:bg-[hsl(var(--primary-solid,var(--primary))/15%)] group-[.is-active]:dark:bg-accent"
              ></div>
              <svg
                class="tabs-chrome__background-before absolute bottom-0 -left-px fill-transparent transition-all duration-150 group-[.is-active]:fill-primary/15 group-[.is-active]:dark:fill-accent"
                viewBox="0 0 7 7"
              >
                <path d="M 0 7 A 7 7 0 0 0 7 0 L 7 7 Z" />
              </svg>
              <svg
                class="tabs-chrome__background-after absolute -right-px bottom-0 fill-transparent transition-all duration-150 group-[.is-active]:fill-primary/15 group-[.is-active]:dark:fill-accent"
                viewBox="0 0 7 7"
              >
                <path d="M 0 0 A 7 7 0 0 0 7 7 L 0 7 Z" />
              </svg>
            </div>

            <!-- extra -->
            <div
              :class="
                !tab.affixTab && tabsView.length > 1 && tab.closable
                  ? 'ml-4'
                  : 'ml-0 group-hover:ml-4 group-focus-within:ml-4'
              "
              class="tabs-chrome__extra relative z-3 mr-[calc(var(--gap)*2)] flex h-4 shrink-0 items-center transition-[margin] duration-200"
            >
              <!-- pin-icon -->
              <button
                v-show="!tab.affixTab"
                :aria-label="pinTitle"
                class="mr-0 flex h-3.5 w-0 shrink-0 scale-75 cursor-pointer items-center justify-center overflow-hidden rounded-sm border-0 bg-transparent p-0 text-accent-foreground/80 opacity-0 transition-all duration-200 ease-out group-hover:mr-0.5 group-hover:w-3.5 group-hover:scale-100 group-hover:opacity-100 focus-visible:mr-0.5 focus-visible:w-3.5 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none group-[.is-active]:text-accent-foreground hover:text-accent-foreground"
                :title="pinTitle"
                type="button"
                @click.stop="() => emit('pin', tab)"
              >
                <Pin aria-hidden="true" class="size-3.5 shrink-0" />
              </button>
              <!-- close-icon -->
              <button
                v-show="!tab.affixTab && tabsView.length > 1 && tab.closable"
                :aria-label="closeTitle"
                :title="closeTitle"
                class="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                type="button"
                @click.stop="() => emit('close', tab.key)"
              >
                <X
                  aria-hidden="true"
                  class="mt-0.5 size-3 cursor-pointer rounded-sm stroke-accent-foreground/80 text-accent-foreground/80 transition-all group-[.is-active]:text-accent-foreground hover:bg-accent hover:stroke-accent-foreground"
                />
              </button>
              <button
                v-show="tab.affixTab"
                :aria-label="unpinTitle"
                class="mt-px flex h-3.5 w-0 shrink-0 scale-75 cursor-pointer items-center justify-center overflow-hidden rounded-sm border-0 bg-transparent p-0 text-accent-foreground/80 opacity-0 transition-all duration-200 ease-out group-hover:w-3.5 group-hover:scale-100 group-hover:opacity-100 focus-visible:w-3.5 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none group-[.is-active]:text-accent-foreground hover:text-accent-foreground"
                :title="unpinTitle"
                type="button"
                @click.stop="() => emit('unpin', tab)"
              >
                <PinOff aria-hidden="true" class="size-3.5 shrink-0" />
              </button>
            </div>

            <!-- tab-item-main -->
            <div
              class="tabs-chrome__item-main z-2 order-first my-0 ml-[calc(var(--gap)*2)] flex h-full shrink-0 items-center overflow-hidden rounded-t-[calc(var(--radius)*0.625)] pl-2 text-accent-foreground group-[.is-active]:text-primary-text group-[.is-active]:dark:text-accent-foreground"
            >
              <VbenIcon
                v-if="showIcon"
                :icon="tab.icon"
                class="mr-1 flex size-4 items-center overflow-hidden group-hover:animate-[shrink_0.3s_ease-in-out]"
              />

              <span class="flex-1 overflow-hidden text-sm whitespace-nowrap">
                {{ tab.title }}
              </span>
            </div>
          </div>
        </VbenContextMenu>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.tabs-chrome__background-before,
.tabs-chrome__background-after {
  width: var(--tab-radius);
  height: var(--tab-radius);
}

.tabs-chrome__background-before {
  left: calc(var(--gap) - 1px - var(--tab-radius));
}

.tabs-chrome__background-after {
  right: calc(var(--gap) - 1px - var(--tab-radius));
}

@reference "@vben/tailwind-config/theme";

.tabs-chrome__item:not(.dragging) {
  @apply cursor-pointer;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  + .tabs-chrome__item
  .tabs-chrome__divider {
  @apply opacity-0;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active) .tabs-chrome__divider {
  @apply opacity-0;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  .tabs-chrome__background {
  @apply pb-0.5;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  .tabs-chrome__background-content {
  @apply bg-accent mx-0.5 rounded-md;
}

.tabs-chrome__item:not(.dragging).is-active {
  @apply z-[2];
}

.tabs-chrome__item:not(.dragging).is-active
  + .tabs-chrome__item
  .tabs-chrome__divider {
  @apply opacity-0!;
}
</style>
