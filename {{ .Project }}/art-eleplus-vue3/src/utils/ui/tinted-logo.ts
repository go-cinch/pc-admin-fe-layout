/**
 * 按主题色给 logo 图片着色：图片透明通道决定轮廓，灰度以 soft-light 叠回去，
 * 保留原图的明暗层次。页面 logo（ArtLogo）和 favicon（createTintedLogo）用同一套算法，效果一致。
 */

/** 默认 logo（浅蓝色 PNG），邮件等外部场景可直接引用这个固定地址 */
export const BRAND_LOGO_SRC = `${import.meta.env.BASE_URL}logo.png`

/** 缓存已着色 favicon 的 localStorage 键名，供 index.html 首屏同步恢复 */
export const BRAND_FAVICON_CACHE_KEY = 'art-brand-favicon'

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

export function readCachedTintedLogo(key: string, src: string, color: string): string | undefined {
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      cached &&
      cached.src === src &&
      cached.color === color &&
      typeof cached.href === 'string' &&
      cached.href.startsWith(PNG_DATA_URL_PREFIX)
    ) {
      return cached.href
    }
  } catch {
    // 隐私模式或缓存损坏时忽略，直接重新生成
  }
  return undefined
}

export function writeCachedTintedLogo(key: string, src: string, color: string, href: string) {
  if (!href.startsWith(PNG_DATA_URL_PREFIX)) return
  try {
    localStorage.setItem(key, JSON.stringify({ src, color, href }))
  } catch {
    // 存储配额不足或禁用存储时忽略
  }
}

/** 135° 渐变：左上偏浅、中间为主题色、右下偏深 */
export function tintedLogoGradient(color: string): string {
  return `linear-gradient(135deg, color-mix(in srgb, ${color} 55%, white), ${color} 46%, color-mix(in srgb, ${color} 78%, black))`
}

type Rgb = [number, number, number]

function toRgb(color: string): Rgb | undefined {
  const value = typeof color === 'string' ? color.trim() : ''
  if (!value) return undefined
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!context) return undefined
  // 先设为透明哨兵色：color 非法时 canvas 会静默忽略赋值，绘制后 alpha 仍为 0
  context.fillStyle = 'rgba(0, 0, 0, 0)'
  context.fillStyle = value
  context.fillRect(0, 0, 1, 1)
  const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data
  if (alpha === 0) return undefined
  return [red, green, blue]
}

const mix = (rgb: Rgb, target: number, amount: number) =>
  `rgb(${rgb.map((value) => Math.round(value + (target - value) * amount)).join(' ')})`

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', reject)
    image.src = src
  })
}

/**
 * 生成着色后的 PNG data URL，用于 favicon、水印等需要图片地址的场景
 * @param color canvas 能识别的任意颜色（hex、rgb、hsl、oklch 等）
 */
export async function createTintedLogo(src: string, color: string, size = 64): Promise<string> {
  const image = await loadImage(src)
  const rgb = toRgb(color)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  const shade = document.createElement('canvas')
  shade.width = shade.height = size
  const shadeContext = shade.getContext('2d', { willReadFrequently: true })
  if (!rgb || !context || !shadeContext) return src

  const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight)
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  const x = (size - width) / 2
  const y = (size - height) / 2

  const gradient = context.createLinearGradient(0, 0, size, size)
  gradient.addColorStop(0, mix(rgb, 255, 0.45))
  gradient.addColorStop(0.46, mix(rgb, 255, 0))
  gradient.addColorStop(1, mix(rgb, 0, 0.22))
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)

  shadeContext.drawImage(image, x, y, width, height)
  const pixels = shadeContext.getImageData(0, 0, size, size)
  const { data } = pixels
  for (let index = 0; index < data.length; index += 4) {
    const luminance = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2]
    data[index] = data[index + 1] = data[index + 2] = luminance
  }
  shadeContext.putImageData(pixels, 0, 0)
  // 先在不透明渐变上叠加明暗，再一次性按原图 alpha 裁切，保留抗锯齿边缘并避免灰边
  context.globalCompositeOperation = 'soft-light'
  context.drawImage(shade, 0, 0)
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(image, x, y, width, height)
  return canvas.toDataURL('image/png')
}
