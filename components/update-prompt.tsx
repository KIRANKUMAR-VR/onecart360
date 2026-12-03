"use client"

import { useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"

const LOADED = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"
const CHECK_EVERY = 30 * 60 * 1000

/**
 * An app kept open on the phone (or opened from the home screen) can run an
 * older copy for days. When a newer version is live, offer a one-tap refresh.
 * Never reloads by itself, so nothing typed (a store's prices, say) is lost.
 */
export function UpdatePrompt() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (LOADED === "dev") return
    let stale = false
    let last = 0

    const check = async () => {
      if (stale || !navigator.onLine || Date.now() - last < 60 * 1000) return
      last = Date.now()
      try {
        const res = await fetch("/api/version", { cache: "no-store" })
        const { version } = (await res.json()) as { version?: string }
        if (version && version !== "dev" && version !== LOADED) {
          stale = true
          setReady(true)
          navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {})
        }
      } catch {
        /* offline or server busy: try again later */
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") void check()
    }

    void check()
    const timer = setInterval(check, CHECK_EVERY)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("online", check)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("online", check)
    }
  }, [])

  if (!ready) return null
  return (
    <div role="status" className="flex items-center gap-3 bg-primary px-4 py-2 text-xs text-primary-foreground sm:text-sm">
      <RefreshCw className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1">A new version of OneCart360 is ready.</p>
      <button onClick={() => window.location.reload()} className="shrink-0 rounded-md bg-white/20 px-3 py-1 font-semibold">
        Refresh
      </button>
    </div>
  )
}
