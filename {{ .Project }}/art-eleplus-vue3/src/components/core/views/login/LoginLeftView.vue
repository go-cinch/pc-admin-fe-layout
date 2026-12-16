<script setup lang="ts">
  import loginIcon from '@imgs/svg/login_icon.svg'
</script>

<template>
  <div class="login-left-view" aria-hidden="true">
    <div class="login-decorations">
      <span class="decoration circle-outline"></span>
      <span class="decoration square-left"></span>
      <span class="decoration circle-small"></span>
      <span class="decoration square-right"></span>
      <span class="decoration bubble"></span>
      <span class="decoration sun-moon"></span>
      <span class="decoration dot dot-left"></span>
      <span class="decoration dot dot-right"></span>
      <span class="decoration dot dot-center"></span>
      <div class="squares-group">
        <span class="decoration square square-upper"></span>
        <span class="decoration square square-middle"></span>
        <span class="decoration square square-lower"></span>
      </div>
    </div>
    <div class="login-illustration">
      <ThemeSvg :src="loginIcon" size="100%" />
    </div>
  </div>
</template>

<style scoped>
  .login-left-view {
    --panel-tint: var(--el-color-primary-light-9);
    --shape-tint: color-mix(in srgb, var(--el-color-primary-light-8) 80%, var(--default-box-color));
    --accent-tint: color-mix(
      in srgb,
      var(--el-color-primary-light-7) 80%,
      var(--default-box-color)
    );

    position: relative;
    display: grid;
    place-items: center;
    width: 60vw;
    overflow: hidden;
    background: var(--panel-tint);
  }

  .login-illustration {
    position: relative;
    width: 48%;
    max-width: 640px;

    --enter-x: -30px;

    animation: illustration-enter 600ms cubic-bezier(0.25, 0.46, 0.45, 0.94) both;
  }

  .login-decorations {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .decoration {
    position: absolute;
    animation: illustration-enter 800ms cubic-bezier(0.25, 0.46, 0.45, 0.94) both;
    animation-delay: var(--enter-delay, 0ms);
  }

  .circle-outline {
    --enter-y: 30px;

    top: 10%;
    left: 25%;
    width: 42px;
    height: 42px;
    border: 2px solid var(--el-color-primary-light-8);
    border-radius: 50%;
  }

  .square-left {
    --enter-x: -30px;

    top: 50%;
    left: 16%;
    width: 60px;
    height: 60px;
    background: var(--shape-tint);
    rotate: -25deg;
  }

  .circle-small {
    --enter-y: 30px;
    --enter-delay: 300ms;

    bottom: 26%;
    left: 30%;
    width: 18px;
    height: 18px;
    background: var(--el-color-primary-light-8);
    border-radius: 50%;
  }

  .square-right {
    --enter-x: 30px;

    right: 10%;
    bottom: 10%;
    width: 50px;
    height: 50px;
    background: var(--el-color-primary-light-8);
    rotate: 45deg;
  }

  .bubble {
    --enter-scale: 0.8;
    --enter-delay: 500ms;

    top: -120px;
    right: -120px;
    width: 360px;
    height: 360px;
    background: var(--shape-tint);
    border-radius: 50%;
    animation-duration: 1200ms;
  }

  .sun-moon {
    --enter-y: -30px;
    --enter-delay: 500ms;

    top: 3%;
    right: 3%;
    width: 50px;
    height: 50px;
    background: var(--accent-tint);
    border-radius: 50%;
  }

  .dot {
    --enter-scale: 0.3;

    width: 14px;
    height: 14px;
    background: var(--accent-tint);
    border-radius: 50%;
    animation-duration: 600ms;
  }

  .dot-left {
    top: 140px;
    left: min(100px, 12%);
  }

  .dot-right {
    top: 140px;
    right: min(120px, 14%);
  }

  .dot-center {
    top: 46%;
    right: 22%;
    background: var(--el-color-primary-light-8);
  }

  .squares-group {
    position: absolute;
    bottom: 18px;
    left: 20px;
    width: 140px;
    height: 140px;
  }

  .squares-group::after {
    position: absolute;
    top: 86px;
    left: 72px;
    width: 80px;
    height: 1px;
    content: '';
    background: linear-gradient(90deg, var(--el-color-primary-light-6), transparent);
    rotate: 50deg;
    animation: illustration-enter 800ms 1200ms both;
  }

  .square {
    --enter-x: -30px;

    border-radius: 8px;
    box-shadow: 0 8px 24px color-mix(in srgb, var(--el-color-primary) 16%, transparent);
  }

  .square-upper {
    --enter-delay: 200ms;

    top: 12px;
    left: 30px;
    z-index: 1;
    width: 50px;
    height: 50px;
    background: rgb(from var(--el-color-primary) r g b / 30%);
    rotate: -10deg;
  }

  .square-middle {
    --enter-delay: 400ms;

    top: 30px;
    left: 48px;
    width: 70px;
    height: 70px;
    background: rgb(from var(--el-color-primary) r g b / 15%);
    rotate: 10deg;
  }

  .square-lower {
    --enter-delay: 600ms;

    top: 66px;
    left: 86px;
    z-index: 2;
    width: 32px;
    height: 32px;
    background: rgb(from var(--el-color-primary) r g b / 45%);
  }

  .dark .login-left-view {
    --panel-tint: color-mix(in srgb, var(--el-color-primary-light-9) 60%, #070707);
    --shape-tint: var(--el-color-primary-light-9);
    --accent-tint: var(--el-color-primary-light-8);
  }

  .dark .sun-moon {
    box-shadow: 0 0 25px #333 inset;
    rotate: -48deg;
  }

  .dark .sun-moon::before {
    position: absolute;
    inset: 0 -15px 0 15px;
    content: '';
    background: var(--shape-tint);
    border-radius: 50%;
  }

  .dark .square {
    box-shadow: none;
  }

  @keyframes illustration-enter {
    from {
      opacity: 0;
      transform: translate(var(--enter-x, 0), var(--enter-y, 0)) scale(var(--enter-scale, 1));
    }

    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .login-illustration,
    .decoration,
    .squares-group::after {
      animation: none;
    }
  }

  @media (width < 1024px) {
    .login-left-view {
      display: none;
    }
  }
</style>
