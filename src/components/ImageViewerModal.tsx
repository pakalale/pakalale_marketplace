"use client";

import { useState, useRef, useEffect } from "react";
import { useModalBack } from "@/hooks/useModalBack";
import { X } from "lucide-react";
import ImageWithFallback from "@/components/ImageWithFallback";
import { cloudflareStreamPlayerUrl, isProductVideo } from "@/lib/product";

interface ImageViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  images: string[];
  initialIndex?: number;
  alt?: string;
  onDeleteImage?: (index: number) => void;
}

function ImageViewerInner({
  onClose,
  images,
  initialIndex = 0,
  alt = "",
  onDeleteImage,
}: Omit<ImageViewerModalProps, "isOpen">) {
  const [currentIndex, setCurrentIndex] = useState(
    Math.min(Math.max(initialIndex, 0), Math.max(images.length - 1, 0)),
  );
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  const safeIndex = Math.min(currentIndex, Math.max(images.length - 1, 0));

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setCurrentIndex((prev) => Math.min(prev + 1, images.length - 1));
      else if (e.key === "ArrowLeft") setCurrentIndex((prev) => Math.max(prev - 1, 0));
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  }, [images.length, onClose]);

  const goNext = () => setCurrentIndex((prev) => Math.min(prev + 1, images.length - 1));
  const goPrev = () => setCurrentIndex((prev) => Math.max(prev - 1, 0));

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    // Without this a plain tap is measured from where the last swipe ended.
    touchEndX.current = touchStartX.current;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    const diff = touchStartX.current - touchEndX.current;
    if (diff > 50) goNext();
    else if (diff < -50) goPrev();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      className="fixed inset-0 z-[var(--z-sheet)] bg-black/95 flex flex-col items-center justify-center"
    >
      <div className="absolute top-4 right-4 z-10 flex gap-3">
        {onDeleteImage && (
          <button
            type="button"
            aria-label="Remove media"
            onClick={() => {
              onDeleteImage(safeIndex);
              if (images.length === 1) {
                onClose();
              } else if (safeIndex >= images.length - 1) {
                setCurrentIndex(safeIndex - 1);
              }
            }}
            className="p-2 bg-red-500/20 hover:bg-red-500/40 rounded-full text-red-500 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          aria-label="Close viewer"
          onClick={onClose}
          className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {images.length > 1 && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-white/10 px-3 py-1 rounded-full">
          <span className="text-white text-xs font-medium">
            {safeIndex + 1} / {images.length}
          </span>
        </div>
      )}

      <div
        className="flex-1 w-full flex items-center justify-center px-4"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {isProductVideo(images[safeIndex]) ? (
          cloudflareStreamPlayerUrl(images[safeIndex]) ? (
            <iframe
              src={cloudflareStreamPlayerUrl(images[safeIndex])!}
              title={`Video ${safeIndex + 1}`}
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
              allowFullScreen
              className="aspect-video max-h-[85vh] w-[min(90vw,1280px)] bg-black"
            />
          ) : (
            <video
              src={images[safeIndex]}
              className="max-h-[85vh] max-w-full object-contain select-none"
              controls
              autoPlay
              playsInline
            />
          )
        ) : (
          <ImageWithFallback
            src={images[safeIndex]}
            alt={alt}
            className="max-h-[85vh] max-w-full object-contain select-none"
            draggable={false}
          />
        )}
      </div>

      {images.length > 1 && (
        <div className="flex gap-1.5 pb-6 pt-2">
          {images.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`View item ${i + 1}`}
              onClick={() => setCurrentIndex(i)}
              className={`h-2 rounded-full transition-all ${
                i === safeIndex ? "bg-white w-5" : "bg-white/30 w-2"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ImageViewerModal({
  isOpen,
  onClose,
  images,
  initialIndex = 0,
  alt = "",
  onDeleteImage,
}: ImageViewerModalProps) {
  useModalBack(isOpen, onClose);

  if (!isOpen || images.length === 0) return null;

  return (
    <ImageViewerInner
      key={`${initialIndex}-${images.join("|")}`}
      onClose={onClose}
      images={images}
      initialIndex={initialIndex}
      alt={alt}
      onDeleteImage={onDeleteImage}
    />
  );
}
