<template>
  <div class="page-content mb-5">
    <!-- 基础文字水印 -->
    <ElCard class="mb-7.5">
      <template #header>基础文字水印</template>
      <ElWatermark content="Go Cinch" :font="{ color: 'rgba(128, 128, 128, 0.2)' }">
        <div style="height: 200px"></div>
      </ElWatermark>
    </ElCard>

    <!-- 多行文字水印 -->
    <ElCard class="mb-7.5">
      <template #header>多行文字水印</template>
      <ElWatermark
        :content="['Go Cinch', '专注用户体验，视觉设计']"
        :font="{ fontSize: 16, color: 'rgba(128, 128, 128, 0.2)' }"
      >
        <div style="height: 200px"></div>
      </ElWatermark>
    </ElCard>

    <!-- 图片水印 -->
    <ElCard class="mb-7.5">
      <template #header>图片水印</template>
      <ElWatermark :image="watermarkImage" :opacity="0.2" :width="64" :height="64">
        <div style="height: 200px"></div>
      </ElWatermark>
    </ElCard>

    <!-- 自定义样式水印 -->
    <ElCard class="mb-7.5">
      <template #header>自定义样式水印</template>
      <ElWatermark
        content="Go Cinch"
        :font="{
          fontSize: 20,
          fontFamily: 'Arial',
          color: 'rgba(255, 0, 0, 0.3)'
        }"
        :rotate="-22"
        :gap="[100, 100]"
      >
        <div style="height: 200px"></div>
      </ElWatermark>
    </ElCard>

    <ElButton
      :type="settingStore.watermarkVisible ? 'danger' : 'primary'"
      @click="handleWatermarkVisible"
    >
      {{ settingStore.watermarkVisible ? '隐藏全局水印' : '显示全局水印' }}
    </ElButton>
  </div>
</template>

<script setup lang="ts">
  import { useSettingStore } from '@/store/modules/setting'
  import { BRAND_LOGO_SRC, createTintedLogo } from '@/utils/ui/tinted-logo'

  defineOptions({ name: 'Watermark' })

  const settingStore = useSettingStore()

  /**
   * 水印图片 URL，颜色跟随系统主题色
   */
  const watermarkImage = ref(BRAND_LOGO_SRC)
  watch(
    () => settingStore.systemThemeColor,
    async (color) => {
      const image = await createTintedLogo(BRAND_LOGO_SRC, color, 128).catch(() => BRAND_LOGO_SRC)
      if (color === settingStore.systemThemeColor) watermarkImage.value = image
    },
    { immediate: true }
  )

  /**
   * 切换全局水印显示状态
   */
  const handleWatermarkVisible = () => {
    useSettingStore().setWatermarkVisible(!settingStore.watermarkVisible)
    ElMessage.success(settingStore.watermarkVisible ? '已显示全局水印' : '已隐藏全局水印')
  }
</script>
