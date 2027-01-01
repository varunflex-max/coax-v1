import * as React from "react";
import Image from "next/image";

/**
 * Centralized official COAX wordmark.
 * Preserves the exact aspect ratio (1200x221) of the supplied official logo asset
 * with zero distortion, cropping, or artificial redrawing.
 */
export function CoaxLogo({
  variant = "dark",
  size = "md",
  className = "",
  priority = false,
  alt = "COAX",
}: {
  variant?: "dark" | "light";
  size?: "xs" | "sm" | "md" | "lg" | "hero";
  className?: string;
  priority?: boolean;
  alt?: string;
}) {
  const src =
    variant === "light"
      ? "/brand/coax-logo-light.png"
      : "/brand/coax-logo-dark.png";

  const heightClass = {
    xs: "h-[14px]",
    sm: "h-[16px]",
    md: "h-[18px] sm:h-[20px]",
    lg: "h-[24px] sm:h-[26px]",
    hero: "h-[clamp(2rem,6vw,4.5rem)]",
  }[size];

  return (
    <Image
      src={src}
      alt={alt}
      width={1200}
      height={221}
      priority={priority}
      unoptimized
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      className={`block w-auto max-w-full shrink-0 select-none object-contain ${heightClass} ${className}`}
    />
  );
}
