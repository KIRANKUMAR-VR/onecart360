"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { readCache, writeCache } from "@/lib/offline"

// App-wide switches an admin turns on or off (Admin › Switches).
export type FeatureKey = "cart_share" | "store_invite" | "cart_qr"

let memo: Record<string, boolean> | null = null
let pending: Promise<Record<string, boolean>> | null = null

async function fetchFeatures(): Promise<Record<string, boolean>> {
  const { data, error } = await createClient().from("app_features").select("key, enabled")
  if (error || !data) return memo ?? readCache<Record<string, boolean>>("features") ?? {}
  const map = Object.fromEntries((data as { key: string; enabled: boolean }[]).map((r) => [r.key, r.enabled]))
  writeCache("features", map)
  return map
}

/** Whether a switch is on. Off until known, so nothing flashes on and off. */
export function useFeature(key: FeatureKey): boolean {
  const [map, setMap] = useState<Record<string, boolean>>(() => memo ?? {})
  useEffect(() => {
    if (!memo) {
      const saved = readCache<Record<string, boolean>>("features")
      if (saved) setMap(saved)
    }
    pending ??= fetchFeatures().finally(() => {
      pending = null
    })
    let alive = true
    pending.then((m) => {
      memo = m
      if (alive) setMap(m)
    })
    return () => {
      alive = false
    }
  }, [])
  return Boolean(map[key])
}

/** Forget the remembered values, e.g. after an admin changes a switch. */
export function resetFeatures() {
  memo = null
}
