"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

/** The preset portraits live here. It allows requests without credentials, so it cannot set its cookies. */
const PRESET_IMAGE_SITE = "https://static.wikia.nocookie.net/";

interface TributePortraitProps {
  src: string | null;
  alt: string;
  className?: string;
  /** Shown without a usable image address, or when the image does not load. */
  fallback: ReactNode;
  /** Width and height in pixels. Without it the image fills its positioned parent. */
  size?: number;
  sizes?: string;
}

/**
 * The browser loads the portrait straight from its own site, without a referrer. It does not go through the Next.js
 * image optimizer: players may use any site, and the server must not fetch addresses that players choose.
 */
export function TributePortrait({ src, alt, className, fallback, size, sizes }: TributePortraitProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  // The address can be half typed while a player edits a tribute.
  if (!src?.startsWith("https://") || src === failedSrc) return fallback;

  return (
    <Image
      src={src}
      alt={alt}
      {...(size ? { width: size, height: size } : { fill: true, sizes })}
      className={className}
      crossOrigin={src.startsWith(PRESET_IMAGE_SITE) ? "anonymous" : undefined}
      referrerPolicy="no-referrer"
      unoptimized
      onError={() => setFailedSrc(src)}
    />
  );
}
