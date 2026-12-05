<script lang="ts" setup>
import { computed } from 'vue';

import { AuthPageLayout } from '@vben/layouts';
import { preferences[[scaffold if not .Computed.use_vben_login_illustration scaffold]], usePreferences[[scaffold end scaffold]] } from '@vben/preferences';

import { $t } from '#/locales';

[[scaffold if not .Computed.use_vben_login_illustration scaffold]]import AuthJourney from './auth-journey.vue';

const { authPanelLeft, isDark } = usePreferences();
const loginAnimationDurationMs = Number(
  '[[scaffold .Computed.login_animation_duration_ms scaffold]]',
);
[[scaffold end scaffold]]const appName = computed(() => preferences.app.name);
const logo = computed(() => preferences.logo.source);
const logoDark = computed(() => preferences.logo.sourceDark);
const logoTintSrc = computed(() => preferences.logo.tintSource || '');
</script>

<template>
  <AuthPageLayout
    :app-name="appName"
    :logo="logo"
    :logo-dark="logoDark"
    :logo-tint-src="logoTintSrc"
[[scaffold if not .Computed.use_vben_login_illustration scaffold]]    illustration-full-bleed
[[scaffold end scaffold]]    :page-description="$t('authentication.pageDesc')"
    :page-title="$t('authentication.pageTitle')"
[[scaffold if .Computed.use_vben_login_illustration scaffold]]  />
[[scaffold else scaffold]]  >
    <template #illustration>
      <AuthJourney
        :dark="isDark"
        :duration-ms="loginAnimationDurationMs"
        :form-on-left="authPanelLeft"
      />
    </template>
  </AuthPageLayout>
[[scaffold end scaffold]]</template>
