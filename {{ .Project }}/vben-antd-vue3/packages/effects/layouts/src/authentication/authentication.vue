<script setup lang="ts">
import type { ToolbarType } from './types';

import { computed } from 'vue';

import { preferences, usePreferences } from '@vben/preferences';

import { VbenTintedLogo } from '@vben-core/shadcn-ui';

import { Copyright } from '../basic/copyright';
import AuthenticationFormView from './form.vue';
import SloganIcon from './icons/slogan.vue';
import Toolbar from './toolbar.vue';

const props = withDefaults(defineProps<Props>(), {
  appName: '',
  copyright: true,
  illustrationFullBleed: false,
  logo: '',
  logoDark: '',
  logoTintSrc: '',
  pageDescription: '',
  pageTitle: '',
  sloganImage: '',
  toolbar: true,
  toolbarList: () => ['color', 'language', 'layout', 'timezone', 'theme'],
  clickLogo: () => {},
});

const shortTitle = '[[scaffold (fromJSON .Computed.brand).title scaffold]]';

interface Props {
  appName?: string;
  logo?: string;
  logoDark?: string;
  /** 按系统主题色着色的 logo 图片；设置后代替 logo/logoDark 显示 */
  logoTintSrc?: string;
  pageTitle?: string;
  pageDescription?: string;
  sloganImage?: string;
  toolbar?: boolean;
  copyright?: boolean;
  illustrationFullBleed?: boolean;
  toolbarList?: ToolbarType[];
  clickLogo?: () => void;
}

const { authPanelCenter, authPanelLeft, authPanelRight, isDark } =
  usePreferences();

/**
 * @zh_CN 根据主题选择合适的 logo 图标
 */
const logoSrc = computed(() => {
  // 如果是暗色主题且提供了 logoDark，则使用暗色主题的 logo
  if (isDark.value && props.logoDark) {
    return props.logoDark;
  }
  // 否则使用默认的 logo
  return props.logo;
});
</script>

<template>
  <div
    :class="[
      isDark ? 'dark' : '',
      authPanelCenter ? 'relative flex-center w-full py-16 md:py-20' : '',
    ]"
    class="flex min-h-full flex-1 overflow-x-hidden select-none"
  >
    <template v-if="toolbar">
      <slot name="toolbar">
        <Toolbar :toolbar-list="toolbarList" />
      </slot>
    </template>

    <slot name="logo">
      <!-- 头部 Logo 和应用名称 -->
      <div
        v-if="logoTintSrc || logoSrc || appName"
        class="absolute top-0 left-0 z-10 flex flex-1"
        @click="clickLogo"
      >
        <div
          class="mt-4 ml-4 flex flex-1 items-center text-foreground sm:top-6 sm:left-6 lg:text-foreground"
        >
          <VbenTintedLogo
            v-if="logoTintSrc"
            :label="appName ? '' : shortTitle"
            :size="42"
            :src="logoTintSrc"
            class="mr-2"
          />
          <img
            v-else-if="logoSrc"
            :key="logoSrc"
            :alt="appName"
            :src="logoSrc"
            class="mr-2"
            width="42"
          />
          <p v-if="appName" class="m-0 whitespace-nowrap font-medium">
            <span class="text-base min-[360px]:hidden">{{ shortTitle }}</span>
            <span class="hidden text-lg min-[360px]:inline lg:hidden">
              [[scaffold (fromJSON .Computed.brand).admin_title scaffold]]
            </span>
            <span class="hidden text-xl lg:inline">{{ appName }}</span>
          </p>
        </div>
      </div>
    </slot>

    <!-- 中心模式背景 -->
    <div
      v-if="authPanelCenter"
      class="login-background absolute top-0 left-0 size-full"
    ></div>

    <!-- 系统介绍 -->
    <div
      v-if="!authPanelCenter"
      :class="authPanelLeft ? 'order-2' : 'order-1'"
      class="relative hidden w-0 flex-1 lg:block"
    >
      <div
        class="absolute inset-0 size-full bg-background-deep dark:bg-[#070709]"
      >
        <div
          v-if="!illustrationFullBleed"
          class="login-background absolute top-0 left-0 size-full"
        ></div>
        <div
          :key="authPanelLeft ? 'left' : authPanelRight ? 'right' : 'center'"
          class="h-full"
          :class="{
            'mr-20 flex-col-center': !illustrationFullBleed,
            'relative overflow-hidden': illustrationFullBleed,
            'enter-x': authPanelLeft && !illustrationFullBleed,
            '-enter-x': authPanelRight && !illustrationFullBleed,
          }"
        >
          <slot name="illustration">
            <template v-if="sloganImage">
              <img
                :alt="appName"
                :src="sloganImage"
                class="h-64 w-2/5 animate-float"
              />
            </template>
            <SloganIcon
              v-else
              :alt="appName"
              class="h-64 w-2/5 animate-float"
            />
            <div class="text-1xl mt-6 font-sans text-foreground lg:text-2xl">
              {{ pageTitle }}
            </div>
            <div class="mt-2 dark:text-muted-foreground">
              {{ pageDescription }}
            </div>
          </slot>
        </div>
      </div>
    </div>

    <!-- 认证面板：保持单一实例，切换左/中/右布局不销毁登录、MFA 或引导表单状态 -->
    <AuthenticationFormView
      :class="[
        authPanelCenter
          ? 'w-full rounded-lg pb-20 shadow-float shadow-primary/5 md:w-2/3 md:bg-background lg:w-1/2 xl:w-[36%]'
          : 'min-h-full w-2/5 flex-1',
        authPanelLeft ? 'order-1' : authPanelRight ? 'order-2' : '',
      ]"
      :data-side="authPanelLeft ? 'left' : authPanelRight ? 'right' : 'bottom'"
    >
      <template v-if="copyright" #copyright>
        <slot name="copyright">
          <Copyright
            v-if="preferences.footer.enable && preferences.copyright.enable"
            v-bind="preferences.copyright"
          />
        </slot>
      </template>
    </AuthenticationFormView>
  </div>
</template>

<style scoped>
.login-background {
  background: linear-gradient(
    154deg,
    #07070915 30%,
    hsl(var(--primary) / 30%) 48%,
    #07070915 64%
  );
  filter: blur(100px);
}

.dark {
  .login-background {
    background: linear-gradient(
      154deg,
      #07070915 30%,
      hsl(var(--primary) / 20%) 48%,
      #07070915 64%
    );
    filter: blur(100px);
  }
}
</style>
