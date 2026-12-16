<script setup lang="ts">
  import { onClickOutside } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import TimezonePicker from '@/components/business/auth/TimezonePicker.vue'
  import CopyrightText from '@/components/common/CopyrightText.vue'
  import { localeTag } from '@/locales/choices'
  import {
    authLayoutToPanel,
    desktopOptions,
    panelToAuthLayout,
    saveAccountSetting,
    selectAuthPageLayout,
    type AuthPanelPosition
  } from '@/store/art-preferences'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useHeaderBar } from '@/hooks/core/useHeaderBar'
  import { themeAnimation } from '@/utils/ui/animation'
  import { pickReadableForeground } from '@/utils/ui/colors'
  import { languageOptions } from '@/locales'
  import AppConfig from '@/config'

  defineOptions({ name: 'AuthTopBar' })

  const settingStore = useSettingStore()
  const userStore = useUserStore()
  const { isDark, systemThemeColor } = storeToRefs(settingStore)
  const { shouldShowThemeToggle, shouldShowLanguage } = useHeaderBar()
  const { locale } = useI18n()
  const colorPicker = ref<HTMLElement>()
  const colorsOpen = ref(false)
  const mainColors = AppConfig.systemMainColor.slice(0, 7)
  const layoutIcons = {
    left: 'lucide:panel-left',
    center: 'lucide:inspection-panel',
    right: 'lucide:panel-right'
  } as const
  type PanelPosition = AuthPanelPosition
  const panelPosition = computed<PanelPosition>(
    () => authLayoutToPanel(desktopOptions.authPageLayout) ?? 'right'
  )

  const applyPanelPosition = () => {
    document.documentElement.dataset.authPanel = panelPosition.value
  }

  onMounted(applyPanelPosition)
  watch(panelPosition, applyPanelPosition)
  onClickOutside(colorPicker, () => (colorsOpen.value = false))

  const selectPanelPosition = (position: PanelPosition) => {
    selectAuthPageLayout(panelToAuthLayout(position))
  }

  const changeLanguage = (lang: string) => {
    if (locale.value === lang) return
    locale.value = lang
    userStore.setLanguage(lang)
    saveAccountSetting('language', localeTag(lang))
  }

  const changeThemeColor = (color: string) => {
    if (systemThemeColor.value.toUpperCase() === color.toUpperCase()) return
    settingStore.setElementTheme(color)
  }
</script>

<template>
  <div class="auth-top-bar fixed inset-x-0 top-4 z-10 flex-c justify-between pointer-events-none">
    <div class="auth-brand flex-cc ml-4">
      <ArtLogo class="icon" size="42" />
      <span class="auth-brand-title font-medium ml-2">
        <span class="title-xs">Go Cinch</span>
        <span class="title-sm">Go Cinch Admin</span>
        <span class="title-lg">{{
          AppConfig.systemInfo.loginName || AppConfig.systemInfo.name
        }}</span>
      </span>
    </div>

    <div class="auth-preferences flex-cc mr-2 pointer-events-auto">
      <div
        ref="colorPicker"
        class="auth-color-picker"
        @mouseenter="colorsOpen = true"
        @mouseleave="colorsOpen = false"
        @keydown.esc.stop="colorsOpen = false"
      >
        <div class="auth-color-strip" :class="{ 'is-open': colorsOpen }" :inert="!colorsOpen">
          <button
            v-for="(value, index) in mainColors"
            :key="value"
            type="button"
            class="auth-toolbar-button"
            :aria-label="$t('auth.colorChoice', { index: index + 1 })"
            :aria-pressed="value.toUpperCase() === systemThemeColor.toUpperCase()"
            @click="changeThemeColor(value)"
          >
            <span class="auth-color-choice" :style="{ background: value }">
              <ArtSvgIcon
                v-if="value.toUpperCase() === systemThemeColor.toUpperCase()"
                icon="lucide:check"
                :style="{ color: pickReadableForeground(value) }"
              />
            </span>
          </button>
        </div>
        <button
          type="button"
          class="auth-toolbar-button auth-palette"
          :aria-label="$t('auth.colorScheme')"
          :aria-expanded="colorsOpen"
          :title="$t('auth.colorScheme')"
          @click="colorsOpen = !colorsOpen"
        >
          <ArtSvgIcon icon="lucide:palette" />
        </button>
      </div>
      <ElDropdown
        trigger="click"
        placement="bottom-end"
        class="auth-layout-select max-md:hidden"
        @command="selectPanelPosition"
      >
        <button
          type="button"
          class="auth-toolbar-button"
          :aria-label="$t('auth.panelPosition')"
          :title="$t('auth.panelPosition')"
        >
          <ArtSvgIcon :icon="layoutIcons[panelPosition]" />
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <ElDropdownItem
              v-for="(icon, position) in layoutIcons"
              :key="position"
              :command="position"
              :aria-current="panelPosition === position ? 'true' : undefined"
            >
              <ArtSvgIcon :icon="icon" class="mr-2 text-base" />
              {{ $t('auth.panelOptions.' + position) }}
              <ArtSvgIcon v-if="panelPosition === position" icon="lucide:check" class="ml-2" />
            </ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <ElDropdown
        v-if="shouldShowLanguage"
        trigger="click"
        @command="changeLanguage"
        popper-class="langDropDownStyle"
      >
        <button type="button" class="auth-toolbar-button" :aria-label="$t('auth.language')">
          <ArtSvgIcon icon="lucide:languages" />
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <div v-for="lang in languageOptions" :key="lang.value" class="lang-btn-item">
              <ElDropdownItem
                :command="lang.value"
                :class="{ 'is-selected': locale === lang.value }"
              >
                <span class="menu-txt">{{ lang.label }}</span>
                <ArtSvgIcon icon="lucide:check" class="text-base" v-if="locale === lang.value" />
              </ElDropdownItem>
            </div>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <TimezonePicker />
      <button
        type="button"
        :aria-label="$t(isDark ? 'auth.lightMode' : 'auth.darkMode')"
        v-if="shouldShowThemeToggle"
        class="auth-toolbar-button"
        data-testid="auth-theme-toggle"
        @click="themeAnimation"
      >
        <ArtSvgIcon :icon="isDark ? 'ri:sun-fill' : 'lucide:moon'" />
      </button>
    </div>
  </div>
  <CopyrightText v-if="desktopOptions.showFooter" class="auth-copyright" />
</template>

<style scoped>
  .auth-preferences {
    padding: 4px 12px;
    border-radius: var(--custom-radius);
    background: var(--default-box-color);
  }

  .auth-toolbar-button {
    display: grid;
    flex: none;
    width: 32px;
    height: 34px;
    place-items: center;
    border-radius: 6px;
    color: var(--el-text-color-regular);
    cursor: pointer;
    font-size: 16px;
  }

  .auth-toolbar-button:hover {
    background: var(--el-fill-color-light);
  }

  .auth-brand-title {
    white-space: nowrap;
    line-height: 1.2;
  }

  .title-xs {
    display: none;
    font-size: 16px;
  }

  .title-sm {
    display: none;
    font-size: 18px;
  }

  .title-lg {
    font-size: 20px;
  }

  @media (width < 1024px) {
    .title-lg {
      display: none;
    }

    .title-sm {
      display: inline;
    }
  }

  @media (width < 360px) {
    .title-xs {
      display: inline;
    }

    .title-sm {
      display: none;
    }
  }

  .auth-color-picker,
  .auth-color-strip {
    display: flex;
    align-items: center;
  }

  .auth-color-strip {
    max-width: 0;
    overflow: hidden;
    transition: max-width 250ms ease;
  }

  .auth-color-strip.is-open {
    max-width: 224px;
  }

  .auth-color-choice {
    display: grid;
    width: 20px;
    height: 20px;
    place-items: center;
    border-radius: 50%;
    color: white;
    font-size: 13px;
  }

  .auth-palette {
    color: var(--el-color-primary);
  }

  .auth-copyright {
    position: absolute;
    inset-inline: 0;
    bottom: 12px;
    padding-inline: 24px;
    color: var(--el-text-color-secondary);
    text-align: center;
    font-size: 12px;
  }

  @media (width < 768px) {
    .auth-layout-select {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .auth-color-strip {
      transition: none;
    }
  }
</style>
