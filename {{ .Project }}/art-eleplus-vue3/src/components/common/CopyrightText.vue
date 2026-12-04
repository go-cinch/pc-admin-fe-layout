<template>
  <div v-if="copyrightEnabled" class="copyright-text" data-layout-region="footer">
    Copyright © {{ copyrightDate }}
    <a
      v-if="footerLink(copyrightCompanyLink)"
      :href="footerLink(copyrightCompanyLink)"
      target="_blank"
      rel="noreferrer"
      >{{ copyrightCompany }}</a
    ><span v-else>{{ copyrightCompany }}</span>
    <template v-if="copyrightIcp">
      ·
      <a
        :href="footerLink(copyrightIcpLink)"
        :target="copyrightIcpLink ? '_blank' : undefined"
        rel="noreferrer"
        >{{ copyrightIcp }}</a
      >
    </template>
  </div>
</template>

<script setup lang="ts">
  import { footerLink } from '@/utils/art-preferences'
  import { storeToRefs } from 'pinia'
  import { useSettingStore } from '@/store/modules/setting'

  const {
    copyrightEnabled,
    copyrightDate,
    copyrightCompany,
    copyrightCompanyLink,
    copyrightIcp,
    copyrightIcpLink
  } = storeToRefs(useSettingStore())
</script>

<style scoped>
  a {
    color: var(--el-color-primary);
  }
  a:hover {
    text-decoration: underline;
  }
</style>
