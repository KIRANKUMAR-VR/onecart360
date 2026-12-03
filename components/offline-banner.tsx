"use client"

import { useEffect } from "react"
import { CloudOff, RefreshCw, Check, X } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"

/**
 * Tells the family when the phone is offline, how many changes are waiting,
 * and when offline changes have been sent.
 */
export function OfflineBanner() {
  const { userId } = useHome()
  const { isOnline, pendingCount, syncNote, clearSyncNote } = useItems()

  useEffect(() => {
    if (!syncNote) return
    const t = setTimeout(clearSyncNote, 6000)
    return () => clearTimeout(t)
  }, [syncNote, clearSyncNote])

  if (!userId) return null

  if (!isOnline) {
    return (
      <div role="status" className="flex items-start gap-2 bg-slate-800 px-4 py-2 text-xs text-white sm:text-sm">
        <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <span className="font-semibold">You&apos;re offline.</span> Showing what&apos;s saved on this phone. Stock changes, cart edits and
          ticking items bought are kept and sent when you&apos;re back online
          {pendingCount > 0 ? ` (${pendingCount} waiting)` : ""}.
        </p>
      </div>
    )
  }

  if (pendingCount > 0) {
    return (
      <div role="status" className="flex items-center gap-2 bg-sky-50 px-4 py-2 text-xs text-sky-900 sm:text-sm">
        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
        <p>Sending {pendingCount} change{pendingCount === 1 ? "" : "s"} made offline…</p>
      </div>
    )
  }

  if (syncNote) {
    return (
      <div role="status" className="flex items-center gap-2 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 sm:text-sm">
        <Check className="h-4 w-4 shrink-0" />
        <p className="flex-1">{syncNote}</p>
        <button onClick={clearSyncNote} aria-label="Dismiss" className="shrink-0 text-emerald-800">
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return null
}
