<script setup lang="ts">
import { computed } from 'vue';

import { tintedLogoGradient } from './tinted-logo';

interface Props {
  /**
   * @zh_CN 着色颜色，默认跟随系统主题色
   */
  color?: string;
  /**
   * @zh_CN 无障碍名称；为空时作为装饰图形隐藏
   */
  label?: string;
  /**
   * @zh_CN 尺寸，数字单位为 px
   */
  size?: number | string;
  /**
   * @zh_CN 带透明通道的 logo 图片，透明区域决定轮廓
   */
  src: string;
}

defineOptions({
  name: 'VbenTintedLogo',
});

const props = withDefaults(defineProps<Props>(), {
  color: 'hsl(var(--primary))',
  label: '',
  size: 32,
});

const dimension = computed(() =>
  typeof props.size === 'number' ? `${props.size}px` : props.size,
);
const image = computed(
  () => `url("${props.src}") center / contain no-repeat`,
);
</script>

<template>
  <span
    :aria-hidden="label ? undefined : 'true'"
    :aria-label="label || undefined"
    :role="label ? 'img' : undefined"
    :style="{
      height: dimension,
      width: dimension,
      mask: image,
      WebkitMask: image,
    }"
    class="vben-tinted-logo"
  >
    <span
      :style="{ background: tintedLogoGradient(color) }"
      class="vben-tinted-logo__layer"
    ></span>
    <span
      :style="{ background: image }"
      class="vben-tinted-logo__layer vben-tinted-logo__shade"
    ></span>
  </span>
</template>

<style scoped>
.vben-tinted-logo {
  position: relative;
  display: inline-block;
  flex-shrink: 0;
  isolation: isolate;
}

.vben-tinted-logo__layer {
  position: absolute;
  inset: 0;
}

/* Restores the image's own highlights and shadows on top of the tint. */
.vben-tinted-logo__shade {
  filter: grayscale(1);
  mix-blend-mode: soft-light;
}
</style>
