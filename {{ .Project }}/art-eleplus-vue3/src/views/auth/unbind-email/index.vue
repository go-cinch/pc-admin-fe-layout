<script setup lang="ts">
  import { AxiosError } from 'axios'
  import { authPublicClient } from '@/api/auth-service'
  import { $t } from '@/locales'

  const router = useRouter(),
    route = useRoute()
  const state = ref<'checking' | 'used' | 'done' | 'invalid' | 'retry'>('checking')
  let token = new URLSearchParams(route.hash.slice(1)).get('token') ?? ''
  async function confirm() {
    if (!token) {
      const receipt = history.state?.emailUnlinkResult
      state.value = receipt === 'done' || receipt === 'used' ? receipt : 'invalid'
      return
    }
    state.value = 'checking'
    try {
      const result = await authPublicClient.post<{ already_confirmed: boolean }>(
        '/pub/email/unbind',
        { token }
      )
      state.value = result.data.already_confirmed ? 'used' : 'done'
    } catch (cause) {
      state.value =
        cause instanceof AxiosError && cause.response?.data?.error_code === 'AUTH_UNLINK_INVALID'
          ? 'invalid'
          : 'retry'
    }
    if (state.value !== 'retry') {
      token = ''
      await router.replace({ path: route.path, state: { emailUnlinkResult: state.value } })
    }
  }
  onMounted(confirm)
</script>
<template>
  <main class="unlink-result"
    ><ElCard shadow="never"
      ><ElResult
        :icon="
          state === 'done' || state === 'used'
            ? 'success'
            : state === 'checking'
              ? 'info'
              : 'warning'
        "
        :title="$t('unlink.' + state)"
      >
        <template #extra
          ><ElButton v-if="state === 'retry'" @click="confirm">{{
            $t('mailTemplate.retry')
          }}</ElButton
          ><ElButton
            v-if="state !== 'checking'"
            type="primary"
            @click="router.replace({ path: '/profile', query: { tab: 'security' } })"
            >{{ $t('profile.title') }}</ElButton
          ></template
        >
      </ElResult></ElCard
    ></main
  >
</template>
<style scoped>
  .unlink-result {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 24px;
  }
  .el-card {
    width: min(520px, 100%);
  }
</style>
