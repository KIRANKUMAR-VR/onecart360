"use client"

import { useState } from "react"
import { DEFAULT_ITEM_IMAGE } from "@/lib/category-images"
import { pickImage, useImageIndex, type ImageFor } from "@/lib/product-images"
import { cn } from "@/lib/utils"

/** Small picture for an item, product or cart line. Never blank: falls back to the category picture. */
export function ItemThumb({ className, ...item }: ImageFor & { className?: string }) {
  const index = useImageIndex()
  const src = pickImage(index, item)
  const [failed, setFailed] = useState<string | null>(null)
  const shown = failed === src ? DEFAULT_ITEM_IMAGE : src
  // Product photos fill the frame; the small category pictures sit inset.
  const isPhoto = !shown.includes("/products/fluent/")

  return (
    <span className={cn("inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/50", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static/public pictures, cached by the service worker */}
      <img
        src={shown}
        alt=""
        width={96}
        height={96}
        loading="lazy"
        decoding="async"
        className={isPhoto ? "h-full w-full object-cover" : "h-[78%] w-[78%] object-contain"}
        onError={() => setFailed(src)}
      />
    </span>
  )
}
