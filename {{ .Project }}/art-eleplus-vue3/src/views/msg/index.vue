<script setup lang="ts">
  import { useRoute, useRouter } from 'vue-router'
  import InboxFeed from './InboxFeed.vue'
  const router = useRouter(),
    route = useRoute()
  function closed() {
    if (route.path === '/msg/inbox') void router.replace('/dashboard/overview')
  }
</script>
<template>
  <div class="inbox-page">
    <ElCard shadow="never" class="inbox-page-card">
      <InboxFeed @close="closed" />
    </ElCard>
  </div>
</template>
<style scoped>
  .inbox-page {
    display: flex;
    flex-direction: column;
    height: calc(100vh - 132px);
    min-height: 540px;
  }

  .inbox-page-card {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .inbox-page-card :deep(.el-card__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: 20px 24px;
  }
</style>
