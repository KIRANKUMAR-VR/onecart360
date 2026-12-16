"use client"

import { useState } from "react"
import { useHomePhotoUrl } from "@/lib/home-photo"
import { cn } from "@/lib/utils"

/** The home's photo, or its first letter when there's none (or no signal). */
export function HomeAvatar({ name, photoPath, className }: { name: string; photoPath: string | null | undefined; className?: string }) {
  const url = useHomePhotoUrl(photoPath)
  const [broken, setBroken] = useState<string | null>(null)
  const letter = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? "H").toUpperCase()

  return (
    <span className={cn("relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-sm font-semibold text-primary", className)}>
      {url && broken !== url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived private link, not for the image optimiser
        <img src={url} alt="" className="h-full w-full object-cover" onError={() => setBroken(url)} />
      ) : (
        <span aria-hidden="true">{letter}</span>
      )}
    </span>
  )
}
