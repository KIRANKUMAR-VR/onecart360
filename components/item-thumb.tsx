"use client"

import { useEffect, useRef, useState } from "react"
import { DEFAULT_ITEM_IMAGE } from "@/lib/category-images"
import { pickImage, useImageIndex, type ImageFor } from "@/lib/product-images"
import { cn } from "@/lib/utils"

/** Small picture for an item, product or cart line. Never blank: falls back to the category picture. */
/** `eager` loads the picture straight away (use for the first few on screen). */
export function ItemThumb({ className, eager = false, ...item }: ImageFor & { className?: string; eager?: boolean }) {
  const index = useImageIndex()
  const src = pickImage(index, item)
  const [failed, setFailed] = useState<string | null>(null)
  const shown = failed === src ? DEFAULT_ITEM_IMAGE : src
  // Product photos fill the frame; the small category pictures sit inset.
  const isPhoto = !shown.includes("/products/fluent/")
  // Soft pulse until the picture arrives, then fade it in.
  const [loaded, setLoaded] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const img = imgRef.current
    if (img?.complete && img.naturalWidth > 0) setLoaded(shown)
  }, [shown])
  const ready = loaded === shown

  return (
    <span
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/50",
        !ready && "animate-pulse bg-muted",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static/public pictures, cached by the service worker */}
      <img
        ref={imgRef}
        src={shown}
        alt=""
        width={96}
        height={96}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={cn(
          "transition-opacity duration-300",
          ready ? "opacity-100" : "opacity-0",
          isPhoto ? "h-full w-full object-cover" : "h-[78%] w-[78%] object-contain",
        )}
        onLoad={() => setLoaded(shown)}
        onError={() => setFailed(src)}
      />
    </span>
  )
}
