"use client"

import { useEffect } from "react"
import { useHome } from "@/contexts/home-context"

/** Main pages kept on the phone so the app opens without signal. */
const OFFLINE_PAGES = ["/", "/cart", "/items", "/activity", "/purchases"]

export function ServiceWorker() {
  const { userId } = useHome()

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* the app still works online without it */
    })
  }, [])

  // Once signed in and online, store the main pages for offline use.
  useEffect(() => {
    if (!userId || !("serviceWorker" in navigator) || !navigator.onLine) return
    navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage({ type: "warm", paths: OFFLINE_PAGES }))
      .catch(() => {})
  }, [userId])

  return null
}
