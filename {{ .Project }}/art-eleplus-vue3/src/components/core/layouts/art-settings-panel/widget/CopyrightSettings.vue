<template>
  <div>
    <SectionTitle :title="$t('setting.copyright.title')" class="mt-10" />
    <div class="flex-cb mb-4"
      ><span class="text-sm">{{ $t('setting.copyright.enabled') }}</span
      ><ElSwitch :aria-label="$t('setting.copyright.enabled')" v-model="copyrightEnabled"
    /></div>
    <label v-for="field in fields" :key="field.key" class="block mb-4 text-sm">
      <span>{{ field.label }}</span>
      <ElInput
        :aria-label="field.label"
        :aria-invalid="invalidLinks[field.key] !== undefined"
        :aria-describedby="
          invalidLinks[field.key] !== undefined ? fieldErrorId + '-' + field.key : undefined
        "
        :model-value="drafts[field.key] ?? field.model.value"
        class="mt-1"
        @update:model-value="drafts[field.key] = $event"
        @change="updateField(field, $event)"
      />
      <span
        v-if="invalidLinks[field.key] !== undefined"
        :id="fieldErrorId + '-' + field.key"
        class="link-error"
        >{{ $t('setting.copyright.linkError') }}</span
      >
    </label>
  </div>
</template>

<script setup lang="ts">
  import { storeToRefs } from 'pinia'
  import { useI18n } from 'vue-i18n'
  import { useSettingStore } from '@/store/modules/setting'
  import { footerLink } from '@/utils/art-preferences'
  import SectionTitle from './SectionTitle.vue'

  const { t } = useI18n()
  const props = defineProps<{ open: boolean }>()
  const drafts = ref<Partial<Record<string, string>>>({})
  const invalidLinks = ref<Partial<Record<string, boolean>>>({})
  const fieldErrorId = useId()
  watch(
    () => props.open,
    (visible) => {
      if (!visible) {
        drafts.value = {}
        invalidLinks.value = {}
      }
    }
  )
  const {
    copyrightEnabled,
    copyrightDate,
    copyrightCompany,
    copyrightCompanyLink,
    copyrightIcp,
    copyrightIcpLink
  } = storeToRefs(useSettingStore())
  const fields = computed(() => [
    { key: 'date', label: t('setting.copyright.date'), model: copyrightDate },
    { key: 'company', label: t('setting.copyright.company'), model: copyrightCompany },
    {
      key: 'companyLink',
      label: t('setting.copyright.companyLink'),
      model: copyrightCompanyLink,
      link: true
    },
    { key: 'icp', label: t('setting.copyright.icp'), model: copyrightIcp },
    { key: 'icpLink', label: t('setting.copyright.icpLink'), model: copyrightIcpLink, link: true }
  ])
  function updateField(field: (typeof fields.value)[number], value: string) {
    const rejectedLink = field.link && value.trim() && !footerLink(value)
    if (rejectedLink) invalidLinks.value[field.key] = true
    else delete invalidLinks.value[field.key]
    field.model.value = value
    if (!rejectedLink) delete drafts.value[field.key]
  }
</script>
<style scoped>
  .link-error {
    display: block;
    margin-top: 4px;
    color: var(--el-color-danger);
  }
</style>
