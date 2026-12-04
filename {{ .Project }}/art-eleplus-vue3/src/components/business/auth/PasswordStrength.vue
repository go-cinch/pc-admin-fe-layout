<script setup lang="ts">
  const props = defineProps<{ password: string }>()
  const strength = computed(() => {
    const { password } = props
    return [
      password.length >= 8,
      /[a-z]/.test(password),
      /[A-Z]/.test(password),
      /\d/.test(password),
      /[^\da-z]/i.test(password)
    ].filter(Boolean).length
  })
</script>

<template>
  <div
    v-if="password"
    class="password-strength"
    data-testid="password-strength"
    role="meter"
    :aria-label="$t('auth.passwordStrength')"
    :aria-valuenow="strength"
    aria-valuemin="0"
    aria-valuemax="5"
    :data-strength="strength"
  >
    <span v-for="index in 5" :key="index" :class="{ filled: index <= strength }" />
  </div>
</template>

<style scoped>
  .password-strength {
    --strength-color: var(--el-color-danger);
    display: flex;
    gap: 4px;
    width: 100%;
    margin-top: 8px;
  }

  .password-strength[data-strength='3'] {
    --strength-color: var(--el-color-warning);
  }

  .password-strength[data-strength='4'],
  .password-strength[data-strength='5'] {
    --strength-color: var(--el-color-success);
  }

  .password-strength span {
    flex: 1;
    height: 6px;
    border-radius: 2px;
    background: var(--el-fill-color);
  }

  .password-strength .filled {
    background: var(--strength-color);
  }
</style>
