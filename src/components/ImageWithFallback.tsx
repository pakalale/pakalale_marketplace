"use client";

import type { ImgHTMLAttributes, SyntheticEvent } from "react";
import { IMAGE_PLACEHOLDERS } from "@/lib/placeholders";
import { cdnUrl } from "@/lib/cdnImage";

type ImageWithFallbackProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src?: string | null;
  fallbackSrc?: string;
};

export default function ImageWithFallback({
  src,
  fallbackSrc = IMAGE_PLACEHOLDERS.general,
  onError,
  onLoad,
  ...props
}: ImageWithFallbackProps) {
  const original = typeof src === "string" && src.trim() ? src.trim() : null;
  // WebP/AVIF from Cloudinary at its own size (feed and chat photos); the
  // untouched link is the first fallback, the placeholder the last.
  const imageSrc = original ? cdnUrl(original) : fallbackSrc;

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    onError?.(event);
    const image = event.currentTarget;
    const now = image.getAttribute("src");
    if (original && now !== original && now !== fallbackSrc) {
      image.setAttribute("src", original);
    } else if (now !== fallbackSrc) {
      image.setAttribute("src", fallbackSrc);
    } else {
      image.style.visibility = "hidden";
    }
  };

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    event.currentTarget.style.visibility = "visible";
    onLoad?.(event);
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" decoding="async" {...props} alt={props.alt || ""} src={imageSrc} onError={handleError} onLoad={handleLoad} />
  );
}