import type { CSSProperties } from "react";
import { BRAND_LOGO_COLOR, BRAND_LOGO_SRC, tintedLogoGradient } from "@/utils/tintedLogo";

const layer: CSSProperties = { position: "absolute", inset: 0 };

/** Logo PNG tinted with the active accent color. */
export default function TintedLogo({
  className,
  color = BRAND_LOGO_COLOR,
  label,
  src = BRAND_LOGO_SRC,
}: {
  className?: string;
  color?: string;
  /** Accessible name; omit when adjacent text already names the brand. */
  label?: string;
  /** Image with transparency; its alpha channel is the outline. */
  src?: string;
}) {
  const image = `url("${src}") center / contain no-repeat`;
  return (
    <span
      aria-hidden={label ? undefined : true}
      aria-label={label}
      className={className}
      role={label ? "img" : undefined}
      style={{
        position: "relative",
        display: "inline-block",
        flexShrink: 0,
        isolation: "isolate",
        mask: image,
        WebkitMask: image,
      }}
    >
      <span style={{ ...layer, background: tintedLogoGradient(color) }} />
      {/* Restores the image's own highlights and shadows on top of the tint. */}
      <span
        style={{ ...layer, background: image, filter: "grayscale(1)", mixBlendMode: "soft-light" }}
      />
    </span>
  );
}
