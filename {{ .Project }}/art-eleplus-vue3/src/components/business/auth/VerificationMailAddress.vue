<script setup lang="ts">
  import { Message } from '@element-plus/icons-vue'
  import { $t } from '@/locales'
  defineProps<{ address?: string }>()
</script>
<template>
  <div class="verification-mailbox" role="group" :aria-label="$t('verificationDesign.boundEmail')">
    <ElIcon><Message /></ElIcon
    ><div
      ><strong>{{ $t('verificationDesign.boundEmail') }}</strong
      ><div>{{ address }}</div></div
    >
  </div>
</template>
