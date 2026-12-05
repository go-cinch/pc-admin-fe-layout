<!-- 系统logo：PNG 按系统主题色着色 -->
<template>
  <div class="flex-cc">
    <span class="art-logo" role="img" aria-label="Go Cinch" :style="logoStyle">
      <span class="art-logo__layer" :style="fillStyle"></span>
      <span class="art-logo__layer art-logo__shade" :style="shadeStyle"></span>
    </span>
  </div>
</template>

<script setup lang="ts">
  import { BRAND_LOGO_SRC, tintedLogoGradient } from '@/utils/ui/tinted-logo'

  defineOptions({ name: 'ArtLogo' })

  interface Props {
    /** logo 大小 */
    size?: number | string
  }

  const props = withDefaults(defineProps<Props>(), {
    size: 36
  })

  const image = `url("${BRAND_LOGO_SRC}") center / contain no-repeat`
  // 外层统一按原图 alpha 裁切，避免内层 soft-light 对半透明抗锯齿边缘二次叠加产生灰边
  const logoStyle = computed(() => ({
    width: `${props.size}px`,
    height: `${props.size}px`,
    mask: image,
    WebkitMask: image
  }))
  // 主题色写在 --el-color-primary 上，切换主题色时自动更新
  const fillStyle = {
    background: tintedLogoGradient('var(--el-color-primary)')
  }
  const shadeStyle = { background: image }
</script>

<style scoped>
  .art-logo {
    position: relative;
    display: inline-block;
    flex-shrink: 0;
    isolation: isolate;
  }

  .art-logo__layer {
    position: absolute;
    inset: 0;
  }

  /* 叠回原图灰度，保留明暗层次 */
  .art-logo__shade {
    filter: grayscale(1);
    mix-blend-mode: soft-light;
  }
</style>
