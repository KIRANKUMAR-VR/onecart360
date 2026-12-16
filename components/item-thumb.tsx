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

  return (
    <span className={cn("inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted/50", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static/public pictures, cached by the service worker */}
      <img
        src={failed === src ? DEFAULT_ITEM_IMAGE : src}
        alt=""
        width={96}
        height={96}
        loading="lazy"
        decoding="async"
        className="h-[78%] w-[78%] object-contain"
        onError={() => setFailed(src)}
      />
    </span>
  )
}
