"use client"

import { useEffect, useState } from "react"
import { Bell, BellOff, Check } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// "Turn on order alerts": web push for store-order events only.
// iPhone allows it only once OneCart360 is added to the home screen.

type State = "loading" | "unsupported" | "needs-install" | "blocked" | "off" | "on"

const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent)
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

function keyBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON()
  const { error } = await createClient().rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
    p_user_agent: navigator.userAgent,
  })
  return !error
}

export function AlertsToggle({ who, className }: { who: "store" | "family"; className?: string }) {
  const [state, setState] = useState<State>("loading")
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

  useEffect(() => {
    let alive = true
    const check = async () => {
      if (!publicKey || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return isIos() && !isStandalone() ? "needs-install" : "unsupported"
      }
      if (Notification.permission === "denied") return "blocked"
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (sub && Notification.permission === "granted") {
        void save(sub) // keep it linked to whoever is signed in now
        return "on"
      }
      return "off"
    }
    check().then((s) => alive && setState(s)).catch(() => alive && setState("unsupported"))
    return () => {
      alive = false
    }
  }, [publicKey])

  const turnOn = async () => {
    if (!publicKey) return
    setBusy(true)
    setNote(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off")
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }))
      if (await save(sub)) setState("on")
      else setNote("Could not turn on alerts. Please try again.")
    } catch {
      setNote("Could not turn on alerts on this phone.")
    } finally {
      setBusy(false)
    }
  }

  const turnOff = async () => {
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint)
        await sub.unsubscribe()
      }
      setState("off")
    } finally {
      setBusy(false)
    }
  }

  if (state === "loading" || state === "unsupported") return null

  const what = who === "store" ? "new shopping lists and approvals" : "store replies to your list"
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3 shadow-sm", className)}>
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", state === "on" ? "bg-emerald-100 text-emerald-700" : "bg-primary/10 text-primary")}>
        {state === "on" ? <Check className="h-4 w-4" /> : state === "blocked" ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{state === "on" ? "Order alerts are on" : "Get order alerts on this phone"}</p>
        <p className="text-xs text-muted-foreground">
          {state === "needs-install"
            ? "On iPhone, add OneCart360 to your home screen first (Share → Add to Home Screen), then open it from there."
            : state === "blocked"
              ? "Alerts are blocked for OneCart360. Allow notifications for this site in your phone's settings."
              : note ?? `Only for ${what}. Nothing else.`}
        </p>
      </div>
      {state === "off" && <Button size="sm" className="h-9 shrink-0" onClick={turnOn} disabled={busy}>{busy ? "…" : "Turn on"}</Button>}
      {state === "on" && <Button size="sm" variant="ghost" className="h-9 shrink-0 text-xs" onClick={turnOff} disabled={busy}>Turn off</Button>}
    </div>
  )
}
