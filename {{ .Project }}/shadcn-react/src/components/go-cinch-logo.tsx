import type { CSSProperties } from 'react';
import { BRAND_LOGO_SRC, tintedLogoGradient } from '@/lib/tinted-logo';
import { cn } from '@/lib/utils';

interface GoCinchLogoProps {
  className?: string;
  size?: number;
}

const image = `url("${BRAND_LOGO_SRC}") center / contain no-repeat`;
const layer: CSSProperties = { position: 'absolute', inset: 0 };

/** Logo PNG tinted with the active theme preset's primary color. */
export function GoCinchLogo({ className, size }: GoCinchLogoProps) {
  return (
    <span
      role='img'
      aria-label='Go Cinch'
      className={cn('relative inline-block size-8 shrink-0 isolate', className)}
      style={{
        ...(size ? { width: size, height: size } : undefined),
        mask: image,
        WebkitMask: image
      }}
    >
      <span
        style={{
          ...layer,
          background: tintedLogoGradient('var(--primary)')
        }}
      />
      {/* Restores the image's own highlights and shadows on top of the tint. */}
      <span
        style={{ ...layer, background: image, filter: 'grayscale(1)', mixBlendMode: 'soft-light' }}
      />
    </span>
  );
}
