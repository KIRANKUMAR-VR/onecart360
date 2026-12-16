"use client"

import { useCallback, useEffect, useState } from "react"

export type ViewMode = "list" | "grid"

/** List or grid for one screen, remembered on this phone (per screen). */
export function useViewMode(screen: string, fallback: ViewMode): [ViewMode, (v: ViewMode) => void] {
  const key = `oc360.view.${screen}`
  const [mode, setMode] = useState<ViewMode>(fallback)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key)
      if (saved === "list" || saved === "grid") setMode(saved)
    } catch {
      // Storage blocked: use the default.
    }
  }, [key])

  const choose = useCallback(
    (v: ViewMode) => {
      setMode(v)
      try {
        window.localStorage.setItem(key, v)
      } catch {
        // ignore
      }
    },
    [key],
  )

  return [mode, choose]
}
