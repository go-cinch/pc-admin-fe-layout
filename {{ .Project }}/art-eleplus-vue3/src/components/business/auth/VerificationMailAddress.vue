<script setup lang="ts">
  import SecurityMethodCard from '@/components/business/auth/SecurityMethodCard.vue'
  import { $t } from '@/locales'
  defineProps<{ address?: string }>()
</script>
<template>
  <div role="group" :aria-label="$t('verificationDesign.boundEmail')">
    <SecurityMethodCard
      icon="lucide:mail"
      :title="$t('verificationDesign.boundEmail')"
      :description="address || ''"
    />
  </div>
</template>
