<script setup lang="ts">
  import { $t } from '@/locales'
  defineProps<{ address?: string; remaining: number; busy: boolean }>()
  defineEmits<{ resend: [] }>()
</script>
<template>
  <div class="verification-delivery">
    <span>{{ $t('verificationDesign.sentTo', { email: address || '' }) }}</span>
    <ElButton link type="primary" :disabled="busy || remaining > 0" @click="$emit('resend')">{{
      remaining ? $t('gate.resend', { seconds: remaining }) : $t('verificationDesign.resendCode')
    }}</ElButton>
  </div>
</template>
