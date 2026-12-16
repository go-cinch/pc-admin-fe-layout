<script setup lang="ts">
  import EnrollmentForm from '@/components/business/auth/EnrollmentForm.vue'
  import { localDestination } from '@/utils/onboarding'
  const route = useRoute(),
    router = useRouter()
</script>
<template>
  <div class="auth-page flex w-full h-screen">
    <LoginLeftView />
    <div class="relative flex-1"
      ><AuthTopBar /><div class="auth-right-wrap">
        <EnrollmentForm
          :key="route.path"
          :step="route.path === '/auth/bind-totp' ? 'totp' : 'email'"
          onboarding
          :on-advance="() => router.replace(localDestination(route.query.redirect))"
        /> </div
    ></div>
  </div>
</template>
<style scoped src="../login/style.css" />
