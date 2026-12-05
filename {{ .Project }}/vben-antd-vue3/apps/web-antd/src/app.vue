<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  AuthenticationLoginExpiredModal,
  createTintedLogo,
  readCachedTintedLogo,
  writeCachedTintedLogo,
} from '@vben/common-ui';
import { useAntdDesignTokens } from '@vben/hooks';
import { preferences, usePreferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';
import { userCache } from '@vben/utils/cache';

import { App, Button, ConfigProvider, Result, theme } from 'ant-design-vue';

import { $t, antdLocale } from '#/locales';
import { sessionRetryTarget } from '#/router/guard';
import VerificationDialog from '#/security/verification-dialog.vue';
import LoginForm from '#/views/_core/authentication/login.vue';

defineOptions({ name: 'App' });

const router = useRouter();
const access = useAccessStore();
const user = useUserStore();
const publicPage = computed(
  () =>
    router.currentRoute.value.path.startsWith('/auth/') ||
    router.currentRoute.value.meta.ignoreAccess,
);
const ownerRevision = ref(0);
onBeforeUnmount(
  userCache.onChange(() => {
    ownerRevision.value++;
  }),
);
const retrying = ref(false);
async function retrySession() {
  if (retrying.value || !sessionRetryTarget.value) return;
  retrying.value = true;
  try {
    await router.replace(sessionRetryTarget.value);
  } finally {
    retrying.value = false;
  }
}

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();

const faviconCacheKey = `${import.meta.env.VITE_APP_NAMESPACE}:brand-favicon`;
let faviconRevision = 0;
watch(
  [() => preferences.logo.tintSource, () => tokens.colorPrimary],
  async ([tintSource, colorPrimary]) => {
    const revision = ++faviconRevision;
    let href: string;
    if (tintSource) {
      // Wait for the primary color token instead of overwriting the pre-restored PNG.
      if (!colorPrimary) return;
      // Reuse the cached tinted PNG so refreshes skip re-rendering and avoid flicker.
      const cached = readCachedTintedLogo(
        faviconCacheKey,
        tintSource,
        colorPrimary,
      );
      if (cached) {
        href = cached;
      } else {
        // The favicon is a separate document, so it gets a pre-tinted PNG.
        const tinted = await createTintedLogo(tintSource, colorPrimary).catch(
          () => '',
        );
        // A newer theme change may have finished first.
        if (revision !== faviconRevision) return;
        if (tinted.startsWith('data:image/png;base64,')) {
          writeCachedTintedLogo(
            faviconCacheKey,
            tintSource,
            colorPrimary,
            tinted,
          );
          href = tinted;
        } else {
          href = tintSource;
        }
      }
    } else {
      href = `${import.meta.env.BASE_URL}logo[[scaffold .Computed.logo_ext scaffold]]`;
    }
    if (revision !== faviconRevision) return;
    const icon = document.querySelector('link[rel="icon"]');
    if (tintSource) {
      icon?.setAttribute('type', 'image/png');
    }
    icon?.setAttribute('href', href);
  },
  { immediate: true },
);

const tokenTheme = computed(() => {
  const algorithm = isDark.value
    ? [theme.darkAlgorithm]
    : [theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  return {
    algorithm,
    token: tokens,
  };
});
</script>

<template>
  <ConfigProvider :locale="antdLocale" :theme="tokenTheme">
    <App>
      <Result
        v-if="sessionRetryTarget"
        role="alert"
        status="warning"
        :title="$t('app.errors.sessionRestore')"
      >
        <template #extra>
          <Button type="primary" :loading="retrying" @click="retrySession">{{
            $t('verification.retry')
          }}</Button>
        </template>
      </Result>
      <RouterView
        v-else-if="
          publicPage ||
          (access.accessToken &&
            access.isAccessChecked &&
            user.userInfo &&
            !access.loginExpired)
        "
        :key="publicPage ? 'auth' : ownerRevision"
      />
      <AuthenticationLoginExpiredModal v-model:open="access.loginExpired">
        <LoginForm v-if="access.loginExpired" />
      </AuthenticationLoginExpiredModal>
      <VerificationDialog />
    </App>
  </ConfigProvider>
</template>
