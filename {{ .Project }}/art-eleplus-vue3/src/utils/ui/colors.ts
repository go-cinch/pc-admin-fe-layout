/**
 * 颜色处理工具模块
 *
 * 提供完整的颜色格式转换和处理功能
 *
 * ## 主要功能
 *
 * - Hex 与 RGB/RGBA 格式互转
 * - 颜色混合计算
 * - 颜色变浅/变深处理
 * - Element Plus 主题色自动生成
 * - 颜色格式验证
 * - CSS 变量读取
 * - 暗黑模式颜色适配
 *
 * ## 使用场景
 *
 * - 主题色动态切换
 * - Element Plus 组件主题定制
 * - 颜色渐变生成
 * - 明暗主题颜色计算
 * - 颜色格式标准化
 *
 * ## 核心功能
 *
 * - hexToRgba: Hex 转 RGBA（支持透明度）
 * - hexToRgb: Hex 转 RGB 数组
 * - rgbToHex: RGB 转 Hex
 * - colourBlend: 两种颜色混合
 * - getLightColor: 生成变浅的颜色
 * - getDarkColor: 生成变深的颜色
 * - handleElementThemeColor: 处理 Element Plus 主题色
 * - setElementThemeColor: 设置完整的主题色系统
 *
 * ## 支持格式
 *
 * - Hex: #FFF, #FFFFFF
 * - RGB: rgb(255, 255, 255)
 * - RGBA: rgba(255, 255, 255, 0.5)
 *
 * @module utils/ui/colors
 * @author Art Design Pro Team
 */
import { useSettingStore } from '@/store/modules/setting'

/**
 * 颜色转换结果接口
 */
interface RgbaResult {
  red: number
  green: number
  blue: number
  rgba: string
}

/**
 * 获取CSS变量值（别名函数）
 * @param name CSS变量名
 * @returns CSS变量值
 */
export function getCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name)
}

/**
 * 验证hex颜色格式
 * @param hex hex颜色值
 * @returns 是否为有效的hex颜色
 */
function isValidHexColor(hex: string): boolean {
  const cleanHex = hex.trim().replace(/^#/, '')
  return /^[0-9A-Fa-f]{3}$|^[0-9A-Fa-f]{6}$/.test(cleanHex)
}

/**
 * 验证RGB颜色值
 * @param r 红色值
 * @param g 绿色值
 * @param b 蓝色值
 * @returns 是否为有效的RGB值
 */
function isValidRgbValue(r: number, g: number, b: number): boolean {
  const isValid = (value: number) => Number.isInteger(value) && value >= 0 && value <= 255
  return isValid(r) && isValid(g) && isValid(b)
}

/**
 * 将hex颜色转换为RGBA
 * @param hex hex颜色值 (支持 #FFF 或 #FFFFFF 格式)
 * @param opacity 透明度 (0-1)
 * @returns 包含RGB值和RGBA字符串的对象
 */
export function hexToRgba(hex: string, opacity: number): RgbaResult {
  if (!isValidHexColor(hex)) {
    throw new Error('Invalid hex color format')
  }

  // 移除可能存在的 # 前缀并转换为大写
  let cleanHex = hex.trim().replace(/^#/, '').toUpperCase()

  // 如果是缩写形式（如 FFF），转换为完整形式
  if (cleanHex.length === 3) {
    cleanHex = cleanHex
      .split('')
      .map((char) => char.repeat(2))
      .join('')
  }

  // 解析 RGB 值
  const [red, green, blue] = cleanHex.match(/\w\w/g)!.map((x) => parseInt(x, 16))

  // 确保 opacity 在有效范围内
  const validOpacity = Math.max(0, Math.min(1, opacity))

  // 构建 RGBA 字符串
  const rgba = `rgba(${red}, ${green}, ${blue}, ${validOpacity.toFixed(2)})`

  return { red, green, blue, rgba }
}

/**
 * 将hex颜色转换为RGB数组
 * @param hexColor hex颜色值
 * @returns RGB数组 [r, g, b]
 */
export function hexToRgb(hexColor: string): number[] {
  if (!isValidHexColor(hexColor)) {
    ElMessage.warning('输入错误的hex颜色值')
    throw new Error('Invalid hex color format')
  }

  const cleanHex = hexColor.replace(/^#/, '')
  let hex = cleanHex

  // 处理缩写形式
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((char) => char.repeat(2))
      .join('')
  }

  const hexPairs = hex.match(/../g)
  if (!hexPairs) {
    throw new Error('Invalid hex color format')
  }

  return hexPairs.map((hexPair) => parseInt(hexPair, 16))
}

/**
 * 将RGB颜色转换为hex
 * @param r 红色值 (0-255)
 * @param g 绿色值 (0-255)
 * @param b 蓝色值 (0-255)
 * @returns hex颜色值
 */
export function rgbToHex(r: number, g: number, b: number): string {
  if (!isValidRgbValue(r, g, b)) {
    ElMessage.warning('输入错误的RGB颜色值')
    throw new Error('Invalid RGB color values')
  }

  const toHex = (value: number) => {
    const hex = value.toString(16)
    return hex.length === 1 ? `0${hex}` : hex
  }

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

/**
 * 颜色混合
 * @param color1 第一个颜色
 * @param color2 第二个颜色
 * @param ratio 混合比例 (0-1)
 * @returns 混合后的颜色
 */
export function colourBlend(color1: string, color2: string, ratio: number): string {
  const validRatio = Math.max(0, Math.min(1, Number(ratio)))

  const rgb1 = hexToRgb(color1)
  const rgb2 = hexToRgb(color2)

  const blendedRgb = rgb1.map((value1, index) => {
    const value2 = rgb2[index]
    return Math.round(value1 * (1 - validRatio) + value2 * validRatio)
  })

  return rgbToHex(blendedRgb[0], blendedRgb[1], blendedRgb[2])
}

/**
 * 获取变浅的颜色
 * @param color 原始颜色
 * @param level 变浅程度 (0-1)
 * @param isDark 是否为暗色主题
 * @returns 变浅后的颜色
 */
const DARK_SURFACE_MIX = '#141414'

export function getLightColor(color: string, level: number, isDark: boolean = false): string {
  if (!isValidHexColor(color)) {
    ElMessage.warning('输入错误的hex颜色值')
    throw new Error('Invalid hex color format')
  }

  if (isDark) {
    return colourBlend(color, DARK_SURFACE_MIX, level)
  }

  const rgb = hexToRgb(color)
  const lightRgb = rgb.map((value) => Math.floor((255 - value) * level + value))

  return rgbToHex(lightRgb[0], lightRgb[1], lightRgb[2])
}

/**
 * 获取变深的颜色
 * @param color 原始颜色
 * @param level 变深程度 (0-1)
 * @returns 变深后的颜色
 */
export function getDarkColor(color: string, level: number): string {
  if (!isValidHexColor(color)) {
    ElMessage.warning('输入错误的hex颜色值')
    throw new Error('Invalid hex color format')
  }

  const rgb = hexToRgb(color)
  const darkRgb = rgb.map((value) => Math.floor(value * (1 - level)))

  return rgbToHex(darkRgb[0], darkRgb[1], darkRgb[2])
}

const FALLBACK_THEME_COLOR = '#5D87FF'

function resolveHexThemeColor(color: string): string {
  const trimmed = (color || '').trim()
  if (isValidHexColor(trimmed)) {
    const clean = trimmed.replace(/^#/, '')
    if (clean.length === 3) {
      return (
        '#' +
        clean
          .split('')
          .map((c) => c + c)
          .join('')
          .toUpperCase()
      )
    }
    return '#' + clean.toUpperCase()
  }
  return FALLBACK_THEME_COLOR
}

function relativeLuminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hexToRgb(resolveHexThemeColor(hex1)))
  const l2 = relativeLuminance(hexToRgb(resolveHexThemeColor(hex2)))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
        break
      case gn:
        h = ((bn - rn) / d + 2) / 6
        break
      default:
        h = ((rn - gn) / d + 4) / 6
        break
    }
  }
  return [h * 360, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t
    if (tn < 0) tn += 1
    if (tn > 1) tn -= 1
    if (tn < 1 / 6) return p + (q - p) * 6 * tn
    if (tn < 1 / 2) return q
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
  ]
}

/**
 * 保持色相与饱和度，二分调节亮度直至相对背景达到目标对比度
 */
export function ensureReadableAccent(color: string, background: string, minContrast = 4.6): string {
  const safe = resolveHexThemeColor(color)
  const bg = resolveHexThemeColor(background)
  if (getContrastRatio(safe, bg) >= minContrast) return safe
  const [r, g, b] = hexToRgb(safe)
  const [h, s, l] = rgbToHsl(r, g, b)
  const bgIsDark = relativeLuminance(hexToRgb(bg)) < 0.2
  let low = bgIsDark ? l : 0.04
  let high = bgIsDark ? 0.96 : l
  let best = rgbToHex(...hslToRgb(h, s, bgIsDark ? 0.92 : 0.08))
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2
    const candidate = rgbToHex(...hslToRgb(h, s, mid))
    if (getContrastRatio(candidate, bg) >= minContrast) {
      best = candidate
      if (bgIsDark) high = mid
      else low = mid
    } else if (bgIsDark) {
      low = mid
    } else {
      high = mid
    }
  }
  return best
}

/**
 * 为实心主色按钮/控件选择可读前景色（#FFFFFF 或 #18181B）
 */
export function pickReadableForeground(background: string, minLightContrast = 3.25): string {
  const safe = resolveHexThemeColor(background)
  const whiteRatio = getContrastRatio('#FFFFFF', safe)
  const darkRatio = getContrastRatio('#18181B', safe)
  if (whiteRatio >= minLightContrast || whiteRatio >= darkRatio) {
    return '#FFFFFF'
  }
  return '#18181B'
}

/**
 * 判断主色是否落入红色危险语义冲突区间（如玫瑰红 #F43F5E）
 */
export function isRedSemanticCollision(color: string): boolean {
  const [r, g, b] = hexToRgb(resolveHexThemeColor(color))
  const [h, s] = rgbToHsl(r, g, b)
  return s >= 0.35 && (h <= 14 || h >= 338)
}

/**
 * 处理 Element Plus 主题颜色（含明暗自适应对比度抬升、前景反色与语义防撞色）
 * @param theme 主题颜色
 * @param isDark 是否为暗色主题
 */
export function handleElementThemeColor(theme: string, isDark: boolean = false): void {
  const rawTheme = resolveHexThemeColor(theme)
  const surfaceBg = isDark ? '#161618' : '#FFFFFF'
  const tintReferenceBg = isDark ? '#20222A' : '#EEF3FF'

  // 暗黑模式下对极暗/低对比主题色（如 #18181B）自动抬升明度，避免“黑底黑字/图表消失”
  // 浅色模式下对极亮近白色适当压深以保证边框与图表可见
  const safeTheme = isDark
    ? ensureReadableAccent(rawTheme, surfaceBg, 5.0)
    : getContrastRatio(rawTheme, '#FFFFFF') < 1.35
      ? ensureReadableAccent(rawTheme, '#FFFFFF', 2.4)
      : rawTheme

  const primaryFg = pickReadableForeground(safeTheme)
  const primaryText = ensureReadableAccent(safeTheme, tintReferenceBg, 4.6)
  const redCollision = isRedSemanticCollision(rawTheme)
  const actionText = redCollision ? (isDark ? '#CBD5E1' : '#334155') : primaryText
  const heatmapPrimary = redCollision ? (isDark ? '#60A5FA' : '#3B82F6') : safeTheme
  const heatmapFg = pickReadableForeground(heatmapPrimary)

  const root = document.documentElement
  const style = root.style

  root.dataset.primaryRedCollision = redCollision ? 'true' : 'false'
  root.dataset.primaryFg = primaryFg === '#18181B' ? 'dark' : 'light'

  style.setProperty('--el-color-primary', safeTheme)
  style.setProperty('--art-primary-raw', rawTheme)
  style.setProperty('--art-primary-fg', primaryFg)
  style.setProperty('--art-primary-text', primaryText)
  style.setProperty('--art-primary-action-text', actionText)
  style.setProperty('--art-heatmap-primary', heatmapPrimary)
  style.setProperty('--art-heatmap-fg', heatmapFg)

  for (let i = 1; i <= 9; i++) {
    style.setProperty(`--el-color-primary-light-${i}`, getLightColor(safeTheme, i / 10, isDark))
  }

  for (let i = 1; i <= 9; i++) {
    const darkMix = isDark
      ? primaryFg === '#18181B'
        ? getDarkColor(safeTheme, i / 10)
        : colourBlend(safeTheme, '#FFFFFF', i / 10)
      : getDarkColor(safeTheme, i / 10)
    style.setProperty(`--el-color-primary-dark-${i}`, darkMix)
  }

  try {
    localStorage.setItem('art-theme-color', rawTheme)
  } catch {
    /* ignore storage errors */
  }
}

/**
 * 设置 Element Plus 主题颜色
 * @param color 主题颜色
 */
export function setElementThemeColor(color: string): void {
  const safeColor = resolveHexThemeColor(color)
  const mixColor = '#FFFFFF'
  const elStyle = document.documentElement.style

  handleElementThemeColor(safeColor, useSettingStore().isDark)
  const activePrimary = elStyle.getPropertyValue('--el-color-primary').trim() || safeColor

  // 生成更淡一点的颜色
  for (let i = 1; i < 16; i++) {
    const itemColor = colourBlend(activePrimary, mixColor, i / 16)
    elStyle.setProperty(`--el-color-primary-custom-${i}`, itemColor)
  }
}
