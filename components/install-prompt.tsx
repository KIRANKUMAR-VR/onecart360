"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { Copy, MoreVertical, PlusSquare, Share, X } from "lucide-react"
import { Button } from "@/components/ui/button"

// Asks phone users who open OneCart360 in the browser to add it to their
// home screen. Android Chrome gets a one-tap Add button; iPhone gets the two
// Safari steps; in-app browsers (WhatsApp, Instagram…) are asked to open the
// link in Chrome or Safari first, because they can't add icons.

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

declare global {
  interface Window {
    __ocInstall?: InstallEvent | null
  }
}

type Mode = "android" | "android-manual" | "ios" | "in-app"

const DISMISS_KEY = "onecart.install.dismissedAt"
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function snoozed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Date.now() - at < SNOOZE_MS
  } catch {
    return false
  }
}

function detect(): { phone: boolean; ios: boolean; inApp: boolean } {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  const android = /Android/i.test(ua)
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Snapchat|LinkedInApp|Twitter|GSA\/|; wv\)/i.test(ua)
  return { phone: ios || android, ios, inApp }
}

export function InstallPrompt() {
  const [mode, setMode] = useState<Mode | null>(null)
  const [copied, setCopied] = useState(false)
  const pathname = usePathname()

  useEffect(() => {
    if (isStandalone()) return
    const { phone, ios, inApp } = detect()
    if (!phone) return
    const fromShare = new URLSearchParams(window.location.search).get("from") === "share"
    // Someone who just opened a shared link always sees it; others not more
    // than once a week.
    if (!fromShare && snoozed()) return

    let timer: ReturnType<typeof setTimeout> | undefined
    const onReady = () => {
      if (timer) clearTimeout(timer)
      setMode("android")
    }
    const onInstalled = () => setMode(null)
    window.addEventListener("appinstalled", onInstalled)

    if (inApp) setMode("in-app")
    else if (ios) timer = setTimeout(() => setMode("ios"), fromShare ? 600 : 2500)
    else if (window.__ocInstall) setMode("android")
    else {
      window.addEventListener("oc-install-ready", onReady)
      // Chrome didn't offer one-tap install (yet) — show the menu steps.
      timer = setTimeout(() => setMode((m) => m ?? "android-manual"), 4000)
    }

    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener("oc-install-ready", onReady)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])

  const close = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {}
    setMode(null)
  }

  const install = async () => {
    const ev = window.__ocInstall
    if (!ev) return setMode("android-manual")
    await ev.prompt()
    const { outcome } = await ev.userChoice
    window.__ocInstall = null
    if (outcome === "accepted") setMode(null)
    else close()
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText("https://www.onecart360.com/?from=share")
      setCopied(true)
    } catch {}
  }

  // Don't cover the sign-in and sign-up forms.
  if (!mode || pathname?.startsWith("/auth")) return null

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" role="dialog" aria-label="Add OneCart360 to your home screen">
      <div className="mx-auto max-w-lg rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <Image src="/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">Add OneCart360 to your home screen</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Opens like an app, works offline, no app store needed.</p>
          </div>
          <button onClick={close} className="-m-1 p-1 text-muted-foreground hover:text-foreground" aria-label="Not now">
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "android" && (
          <div className="mt-3 flex gap-2">
            <Button className="h-11 flex-1 font-semibold" onClick={install}>Add to home screen</Button>
            <Button variant="ghost" className="h-11" onClick={close}>Not now</Button>
          </div>
        )}

        {mode === "android-manual" && (
          <ol className="mt-3 flex flex-col gap-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">1</span>
              Tap <MoreVertical className="inline h-4 w-4" /> at the top right of Chrome
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">2</span>
              Tap <span className="font-semibold">Add to Home screen</span> (or <span className="font-semibold">Install app</span>)
            </li>
          </ol>
        )}

        {mode === "ios" && (
          <ol className="mt-3 flex flex-col gap-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">1</span>
              Tap the Share button <Share className="inline h-4 w-4 text-sky-600" /> at the bottom of Safari
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">2</span>
              Scroll and tap <span className="font-semibold">Add to Home Screen</span> <PlusSquare className="inline h-4 w-4" />
            </li>
          </ol>
        )}

        {mode === "in-app" && (
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <p>
              To add the icon, open this link in <span className="font-semibold">{/iPhone|iPad|iPod/i.test(navigator.userAgent) ? "Safari" : "Chrome"}</span>:
              tap <MoreVertical className="inline h-4 w-4" /> or the share icon here and choose <span className="font-semibold">Open in browser</span>.
            </p>
            <Button variant="outline" className="h-10" onClick={copyLink}>
              <Copy className="mr-2 h-4 w-4" /> {copied ? "Copied — paste it in your browser" : "Copy link"}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
