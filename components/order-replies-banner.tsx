"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ChevronRight, Store } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"

/** Tells the family on the home screen when stores have replied to their cart. */
export function OrderRepliesBanner() {
  const { currentHome } = useHome()
  const homeId = currentHome?.id ?? null
  const [replies, setReplies] = useState(0)
  const [waiting, setWaiting] = useState(0)

  const load = useCallback(async () => {
    if (!homeId) return
    const { data } = await createClient()
      .from("store_orders")
      .select("status")
      .eq("home_id", homeId)
      .in("status", ["sent", "quoted"])
      .gt("expires_at", new Date().toISOString())
    const rows = (data ?? []) as { status: string }[]
    setReplies(rows.filter((r) => r.status === "quoted").length)
    setWaiting(rows.filter((r) => r.status === "sent").length)
  }, [homeId])

  useEffect(() => {
    void load()
    if (!homeId) return
    const supabase = createClient()
    const channel = supabase
      .channel(`home-order-banner-${homeId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "store_orders", filter: `home_id=eq.${homeId}` }, () => void load())
      .subscribe()
    return () => void supabase.removeChannel(channel)
  }, [homeId, load])

  if (replies === 0 && waiting === 0) return null
  return (
    <Link
      href="/orders"
      className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 transition-colors hover:bg-primary/10"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Store className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {replies > 0 ? `${replies} store${replies === 1 ? "" : "s"} replied to your cart` : "Waiting for stores to reply"}
        </span>
        <span className="block text-xs text-muted-foreground">
          {replies > 0 ? "Compare prices and approve one" : `${waiting} request${waiting === 1 ? "" : "s"} sent`}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
