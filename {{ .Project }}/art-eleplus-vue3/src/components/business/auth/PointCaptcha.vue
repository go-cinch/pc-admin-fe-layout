<script setup lang="ts">
  import { onClickOutside } from '@vueuse/core'
  import type { CaptchaPoint, PointCaptchaChallenge } from '@/api/auth-service'
  import { isBadGatewayError } from '@/utils/admin/request-error'
  import { $t } from '@/locales'

  const props = defineProps<{
    autoOpen?: boolean
    captcha: PointCaptchaChallenge
    disabled?: boolean
    refresh: (captchaId: string) => Promise<PointCaptchaChallenge>
    verify: (
      captchaId: string,
      points: CaptchaPoint[]
    ) => Promise<{ captcha?: PointCaptchaChallenge; verified: boolean }>
  }>()
  const emit = defineEmits<{ update: [captcha: PointCaptchaChallenge] }>()
  const model = defineModel<CaptchaPoint[]>({ default: () => [] })
  const panel = ref<HTMLElement>()
  const trigger = ref<HTMLButtonElement>()
  const image = ref<HTMLImageElement>()
  const gatewayFailed = ref(false)
  const busy = ref(false)
  const verified = ref(false)
  const incorrect = ref(false)
  const open = ref(Boolean(props.autoOpen))
  const selectedPoints = ref<CaptchaPoint[]>([])
  const titleId = useId()
  let active = true
  let failureTimer: ReturnType<typeof setTimeout> | undefined

  const POINT_TOGGLE_RADIUS = 14

  function resetSelection() {
    gatewayFailed.value = false
    selectedPoints.value = []
    model.value = []
    verified.value = false
  }

  function clearFailure() {
    clearTimeout(failureTimer)
    incorrect.value = false
  }

  function showFailure() {
    clearFailure()
    incorrect.value = true
    failureTimer = setTimeout(clearFailure, 3_000)
  }

  function closePanel() {
    open.value = false
  }

  function closeWithKeyboard() {
    closePanel()
    trigger.value?.focus()
  }

  onClickOutside(panel, closePanel, { ignore: [trigger] })
  onBeforeUnmount(() => {
    active = false
    clearTimeout(failureTimer)
  })

  async function clickImage(event: MouseEvent) {
    if (busy.value || verified.value || !image.value) return
    const rect = image.value.getBoundingClientRect()
    const x = Math.round(((event.clientX - rect.left) / rect.width) * props.captcha.width)
    const y = Math.round(((event.clientY - rect.top) / rect.height) * props.captcha.height)
    const selectedIndex = selectedPoints.value.findIndex((point) => {
      const deltaX = point.x - x
      const deltaY = point.y - y
      return deltaX * deltaX + deltaY * deltaY <= POINT_TOGGLE_RADIUS * POINT_TOGGLE_RADIUS
    })
    if (selectedIndex >= 0) {
      selectedPoints.value = selectedPoints.value.filter((_, index) => index !== selectedIndex)
      return
    }

    const points = [...selectedPoints.value, { x, y }]
    selectedPoints.value = points
    if (points.length < props.captcha.target_count) return
    busy.value = true
    const captchaId = props.captcha.captcha_id
    try {
      const result = await props.verify(captchaId, points)
      if (!active || captchaId !== props.captcha.captcha_id) return
      verified.value = result.verified
      if (result.verified) {
        clearFailure()
        closePanel()
        model.value = points
        return
      }
      resetSelection()
      if (result.captcha) emit('update', result.captcha)
      showFailure()
    } catch (error) {
      if (!active || captchaId !== props.captcha.captcha_id) return
      resetSelection()
      if (isBadGatewayError(error)) {
        gatewayFailed.value = true
        return
      }
      showFailure()
      try {
        const refreshed = await props.refresh(captchaId)
        if (active && captchaId === props.captcha.captcha_id) emit('update', refreshed)
      } catch {
        // The request layer reports refresh failures.
      }
    } finally {
      busy.value = false
    }
  }

  async function reload() {
    clearFailure()
    resetSelection()
    busy.value = true
    const captchaId = props.captcha.captcha_id
    try {
      const refreshed = await props.refresh(captchaId)
      if (active && captchaId === props.captcha.captcha_id) emit('update', refreshed)
    } catch (error) {
      gatewayFailed.value = isBadGatewayError(error)
    } finally {
      busy.value = false
    }
  }

  watch(() => props.captcha.captcha_id, resetSelection)
</script>

<template>
  <ElPopover
    :visible="open"
    :width="`min(${captcha.width + 24}px, calc(100vw - 24px))`"
    :show-arrow="false"
    placement="top"
    role="dialog"
    popper-class="art-point-captcha-popover"
  >
    <template #reference>
      <button
        ref="trigger"
        type="button"
        class="captcha-trigger"
        :class="{ 'captcha-trigger-verified': verified, 'captcha-trigger-error': incorrect }"
        :disabled="busy || disabled || verified"
        @click="open = !open"
        @keydown.esc.stop="closeWithKeyboard"
      >
        <ArtSvgIcon v-if="verified" icon="lucide:circle-check-big" class="captcha-trigger-icon" />
        <span v-else class="captcha-trigger-radar" aria-hidden="true"><span /></span>
        <span class="captcha-trigger-label">{{
          $t(
            verified
              ? 'auth.captchaPassed'
              : busy
                ? 'gate.pointChecking'
                : open
                  ? 'gate.pointProgress'
                  : 'gate.startVerification'
          )
        }}</span>
        <ArtSvgIcon
          :icon="verified ? 'lucide:circle-check-big' : 'lucide:lock-keyhole'"
          class="captcha-trigger-icon"
        />
      </button>
    </template>
    <div
      ref="panel"
      role="region"
      :aria-labelledby="titleId"
      v-loading="busy"
      @keydown.esc.stop="closeWithKeyboard"
    >
      <div class="captcha-head">
        <span :id="titleId">{{ $t('gate.pointTitle') }}</span>
        <ElButton link :disabled="busy" :aria-label="$t('auth.refresh')" @click="reload">
          <ArtSvgIcon icon="lucide:rotate-cw" class="captcha-trigger-icon" />
        </ElButton>
      </div>
      <div
        class="captcha-image-wrap"
        :style="{ aspectRatio: captcha.width + ' / ' + captcha.height }"
        @click="clickImage"
      >
        <img
          ref="image"
          :src="captcha.captcha_image"
          class="captcha-image"
          :alt="$t('gate.pointImage')"
        />
        <button
          v-for="(point, index) in selectedPoints"
          :key="index"
          type="button"
          class="point"
          :aria-label="$t('gate.selectedPoint', { index: index + 1 })"
          :disabled="busy || verified"
          :style="{
            left: `${(point.x / captcha.width) * 100}%`,
            top: `${(point.y / captcha.height) * 100}%`
          }"
          @click.stop="selectedPoints = selectedPoints.filter((_, position) => position !== index)"
          >{{ index + 1 }}</button
        >
      </div>
      <div class="captcha-hint">{{ $t('gate.pointHint', { hint: captcha.hint_text }) }}</div>
      <p v-if="gatewayFailed" class="captcha-error" role="alert">{{ $t('auth.serverLost') }}</p>
    </div>
  </ElPopover>
  <span class="sr-only" role="status">{{ incorrect ? $t('auth.captchaWrong') : '' }}</span>
</template>

<style scoped>
  .captcha-trigger {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 40px;
    padding: 0 12px;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    cursor: pointer;
    text-align: start;
    font-size: 14px;
  }
  .captcha-trigger:hover:not(:disabled) {
    border-color: var(--el-color-primary);
  }
  .captcha-trigger:disabled {
    cursor: default;
  }
  .captcha-trigger-label {
    flex: 1;
    font-weight: 500;
  }
  .captcha-trigger-icon {
    flex: none;
    width: 20px;
    height: 20px;
    color: var(--el-color-primary);
  }
  .captcha-trigger-radar {
    display: grid;
    flex: none;
    width: 24px;
    height: 24px;
    place-items: center;
    border: 1px solid var(--el-color-primary);
    border-radius: 50%;
    box-shadow: 0 0 0 3px var(--el-color-primary-light-9);
  }
  .captcha-trigger-radar span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--el-color-primary);
  }
  .captcha-trigger-verified,
  .captcha-trigger-verified .captcha-trigger-icon {
    border-color: var(--el-color-success);
    color: var(--el-color-success);
  }
  .captcha-trigger-error {
    border-color: var(--el-color-danger);
  }
  .captcha-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    gap: 16px;
    font-weight: 600;
  }
  .captcha-head .captcha-trigger-icon {
    color: inherit;
  }
  .captcha-hint {
    display: grid;
    min-height: 40px;
    margin-top: 8px;
    padding: 4px 8px;
    place-items: center;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    text-align: center;
  }
  .captcha-error {
    margin-top: 8px;
    color: var(--el-color-danger);
  }
  .captcha-image-wrap {
    position: relative;
    overflow: hidden;
    border-radius: var(--el-border-radius-base);
    outline: 1px solid var(--el-border-color-lighter);
    cursor: crosshair;
  }
  .captcha-image {
    display: block;
    width: 100%;
    height: 100%;
  }
  .point {
    position: absolute;
    width: 20px;
    height: 20px;
    margin: -10px 0 0 -10px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 12px;
    box-shadow: 0 0 0 2px #fff;
  }
</style>
