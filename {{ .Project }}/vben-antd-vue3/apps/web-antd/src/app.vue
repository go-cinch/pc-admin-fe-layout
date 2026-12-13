<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  AuthenticationLoginExpiredModal,
  createTintedLogo,
  readCachedTintedLogo,
  VbenTintedLogo,
  writeCachedTintedLogo,
} from '@vben/common-ui';
import { useAntdDesignTokens } from '@vben/hooks';
import { preferences, usePreferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';
import { userCache } from '@vben/utils/cache';

import { App, Button, ConfigProvider, theme } from 'ant-design-vue';

import { $t, antdLocale } from '#/locales';
import { sessionRetryTarget } from '#/router/guard';
import VerificationDialog from '#/security/verification-dialog.vue';
import { useAuthStore } from '#/store';
import LoginForm from '#/views/_core/authentication/login.vue';

defineOptions({ name: 'App' });

const router = useRouter();
const access = useAccessStore();
const authStore = useAuthStore();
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
const loggingOut = ref(false);
async function retrySession() {
  if (retrying.value || loggingOut.value || !sessionRetryTarget.value) return;
  retrying.value = true;
  try {
    await router.replace(sessionRetryTarget.value);
  } finally {
    retrying.value = false;
  }
}
async function logoutSession() {
  if (loggingOut.value || retrying.value) return;
  loggingOut.value = true;
  try {
    await authStore.logout(false);
    sessionRetryTarget.value = '';
  } finally {
    loggingOut.value = false;
  }
}

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();
const brandName = computed(() => preferences.app.name);
const brandLogoTintSrc = computed(() => preferences.logo.tintSource || '');
const brandLogoSrc = computed(() =>
  isDark.value && preferences.logo.sourceDark
    ? preferences.logo.sourceDark
    : preferences.logo.source,
);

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

function readableDarkAccent(hslColor: string, minLightness = 64): string {
  const match = hslColor.match(
    /^hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/i,
  );
  if (!match) return hslColor;
  const [, h, s, l] = match;
  return Number(l) < minLightness ? `hsl(${h} ${s}% ${minLightness}%)` : hslColor;
}

const tokenTheme = computed(() => {
  const algorithm = isDark.value
    ? [theme.darkAlgorithm]
    : [theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  if (!isDark.value) {
    return {
      algorithm,
      token: tokens,
    };
  }

  const darkAccent = readableDarkAccent(tokens.colorPrimary, 64);
  const darkAccentHover = readableDarkAccent(tokens.colorPrimary, 72);
  const darkAccentActive = readableDarkAccent(tokens.colorPrimary, 58);
  return {
    algorithm,
    token: {
      ...tokens,
      colorLink: darkAccent,
      colorLinkHover: darkAccentHover,
      colorLinkActive: darkAccentActive,
      colorTextDisabled: 'rgba(242, 242, 242, 0.45)',
    },
    components: {
      Button: {
        colorLink: darkAccent,
        colorLinkHover: darkAccentHover,
        colorLinkActive: darkAccentActive,
      },
      Tabs: {
        colorPrimary: darkAccent,
        colorPrimaryHover: darkAccentHover,
        colorPrimaryActive: darkAccentActive,
      },
    },
  };
});
</script>

<template>
  <ConfigProvider :locale="antdLocale" :theme="tokenTheme">
    <App>
      <main
        v-if="sessionRetryTarget"
        class="session-recovery-shell"
        role="alert"
        data-testid="session-recovery"
      >
        <div
          v-if="brandLogoTintSrc || brandLogoSrc || brandName"
          class="session-recovery-brand"
        >
          <VbenTintedLogo
            v-if="brandLogoTintSrc"
            :size="36"
            :src="brandLogoTintSrc"
          />
          <img
            v-else-if="brandLogoSrc"
            :alt="brandName"
            :src="brandLogoSrc"
            width="36"
            height="36"
          />
          <span v-if="brandName">{{ brandName }}</span>
        </div>
        <section class="session-recovery-card">
          <div class="session-icon session-icon--warn" aria-hidden="true">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
              <path
                d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
              />
            </svg>
          </div>
          <h1 class="session-title">
            {{ $t('app.errors.sessionRestore') }}
          </h1>
          <div class="session-actions">
            <Button
              type="primary"
              block
              class="session-action-btn"
              data-testid="session-retry"
              :disabled="loggingOut"
              :loading="retrying"
              @click="retrySession"
            >
              {{ $t('verification.retry') }}
            </Button>
            <Button
              block
              class="session-action-btn"
              data-testid="session-logout"
              :disabled="retrying"
              :loading="loggingOut"
              @click="logoutSession"
            >
              {{ $t('app.resetPassword.logout') }}
            </Button>
          </div>
        </section>
      </main>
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

<style scoped>
.session-recovery-shell {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: 24px;
  color: hsl(var(--foreground));
  background: hsl(var(--background));
}

.session-recovery-brand {
  position: fixed;
  top: 20px;
  left: 24px;
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
  color: hsl(var(--foreground));
  user-select: none;
}

.session-recovery-card {
  width: 100%;
  max-width: 400px;
  padding: 36px 32px 32px;
  text-align: center;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  box-shadow: 0 12px 36px rgb(0 0 0 / 16%);
}

:global(html:not(.dark)) .session-recovery-card {
  box-shadow: 0 12px 36px rgb(15 23 42 / 7%);
}

.session-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin: 0 auto 18px;
  border-radius: 50%;
}

.session-icon--warn {
  color: rgb(245 158 11);
  background: rgb(245 158 11 / 10%);
  border: 1px solid rgb(245 158 11 / 25%);
}

.session-title {
  margin: 0 0 24px;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.session-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.session-action-btn {
  height: 44px;
  font-size: 14px;
  font-weight: 550;
  border-radius: 8px;
}
</style>
