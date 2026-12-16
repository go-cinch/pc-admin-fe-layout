/**
 * Tints a logo image with the theme color. The image's alpha channel is the
 * outline; its grayscale is blended back with soft-light so the original
 * highlights and shadows survive any hue. The page (`TintedLogo`) and the
 * favicon (`createTintedLogo`) use the same recipe, so they always match.
 */

/** Default light-blue logo; emails and other sites can link this fixed URL. */
export const BRAND_LOGO_SRC = `${import.meta.env.BASE_URL}logo.png`;

/** Storage key for caching the tinted favicon so index.html can restore it before paint. */
export const BRAND_FAVICON_CACHE_KEY = "tail-brand-favicon";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";

function readCachedTintedLogo(key: string, src: string, color: string): string | undefined {
  try {
    const cached = JSON.parse(localStorage.getItem(key) || "null");
    if (
      cached &&
      cached.src === src &&
      cached.color === color &&
      typeof cached.href === "string" &&
      cached.href.startsWith(PNG_DATA_URL_PREFIX)
    ) {
      return cached.href;
    }
  } catch {
    // Ignore private-mode or corrupted storage and re-render.
  }
  return undefined;
}

function writeCachedTintedLogo(key: string, src: string, color: string, href: string) {
  if (!href.startsWith(PNG_DATA_URL_PREFIX)) return;
  try {
    localStorage.setItem(key, JSON.stringify({ src, color, href }));
  } catch {
    // Ignore storage quota or disabled-storage errors.
  }
}

/** Active accent color; uses WCAG-lifted chart color so dark/neutral accents remain legible on dark surfaces. */
export const BRAND_LOGO_COLOR = "var(--color-brand-chart, var(--color-brand-500))";

/** 135° gradient: lighter top-left, the theme color, darker bottom-right. */
export function tintedLogoGradient(color: string): string {
  return `linear-gradient(135deg, color-mix(in srgb, ${color} 55%, white), ${color} 46%, color-mix(in srgb, ${color} 78%, black))`;
}

type Rgb = [number, number, number];

function toRgb(color: string): Rgb | undefined {
  const value = typeof color === "string" ? color.trim() : "";
  if (!value) return undefined;
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  // Sentinel transparent fill: invalid colors are ignored by canvas, leaving alpha === 0.
  context.fillStyle = "rgba(0, 0, 0, 0)";
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
  if (alpha === 0) return undefined;
  return [red, green, blue];
}

const mix = (rgb: Rgb, target: number, amount: number) =>
  `rgb(${rgb.map((value) => Math.round(value + (target - value) * amount)).join(" ")})`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", reject);
    image.src = src;
  });
}

/**
 * Renders the tinted logo to a PNG data URL, e.g. for the favicon.
 * @param color any color a canvas understands (hex, rgb, hsl, oklch...)
 */
export async function createTintedLogo(src: string, color: string, size = 64): Promise<string> {
  const image = await loadImage(src);
  const rgb = toRgb(color);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const shade = document.createElement("canvas");
  shade.width = shade.height = size;
  const shadeContext = shade.getContext("2d", { willReadFrequently: true });
  if (!rgb || !context || !shadeContext) return src;

  const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const x = (size - width) / 2;
  const y = (size - height) / 2;

  const gradient = context.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, mix(rgb, 255, 0.45));
  gradient.addColorStop(0.46, mix(rgb, 255, 0));
  gradient.addColorStop(1, mix(rgb, 0, 0.22));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  shadeContext.drawImage(image, x, y, width, height);
  const pixels = shadeContext.getImageData(0, 0, size, size);
  const { data } = pixels;
  for (let index = 0; index < data.length; index += 4) {
    const luminance = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
    data[index] = data[index + 1] = data[index + 2] = luminance;
  }
  shadeContext.putImageData(pixels, 0, 0);
  // Blend onto the opaque gradient first, then clip once to preserve anti-aliased alpha.
  context.globalCompositeOperation = "soft-light";
  context.drawImage(shade, 0, 0);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(image, x, y, width, height);
  return canvas.toDataURL("image/png");
}

let faviconRevision = 0;

/**
 * Points the favicon at the logo tinted with the current accent. A favicon is
 * a separate document, so the CSS variable is resolved to a literal color.
 */
export async function syncBrandFavicon() {
  const rootStyle = getComputedStyle(document.documentElement);
  const color =
    rootStyle.getPropertyValue("--color-brand-chart").trim() ||
    rootStyle.getPropertyValue("--color-brand-500").trim();
  if (!color) return;
  const revision = ++faviconRevision;
  const cached = readCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, color);
  let href = cached;
  if (!href) {
    href = await createTintedLogo(BRAND_LOGO_SRC, color).catch(() => BRAND_LOGO_SRC);
    // A newer accent or theme change may have finished first.
    if (revision !== faviconRevision) return;
    writeCachedTintedLogo(BRAND_FAVICON_CACHE_KEY, BRAND_LOGO_SRC, color, href);
  }
  const icon = document.querySelector('link[rel="icon"]');
  icon?.setAttribute("type", "image/png");
  icon?.setAttribute("href", href);
}
