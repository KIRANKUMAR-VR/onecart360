"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, MapPin, Send, Store as StoreIcon } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatQuantity } from "@/lib/catalogue"
import { isNetworkError, messageOf } from "@/lib/orders"
import { notifyOrder } from "@/lib/notify"
import { cn } from "@/lib/utils"
import { ItemThumb } from "@/components/item-thumb"
import { useAppSettings } from "@/lib/app-settings"

interface NearStore {
  id: string
  name: string
  address: string | null
  pincode: string | null
  open_hours: string | null
  distance_km: number | string | null
  saved: boolean
  accepting_orders: boolean
}


export default function SendToStoresPage() {
  const router = useRouter()
  const { currentHome, canPlaceOrders } = useHome()
  const { cart, items, isOnline } = useItems()
  const settings = useAppSettings()
  const MAX_STORES = settings.store_max_per_send
  const openDays = settings.store_request_days
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const homeId = currentHome?.id ?? null
  const [only, setOnly] = useState<Set<string> | null>(null)
  const [stores, setStores] = useState<NearStore[]>([])
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // "?lines=a,b" sends only the lines ticked in the cart.
  useEffect(() => {
    const ids = new URLSearchParams(window.location.search).get("lines")
    if (ids) setOnly(new Set(ids.split(",").filter(Boolean)))
  }, [])

  const lines = useMemo(() => (only ? cart.filter((l) => only.has(l.id)) : cart), [cart, only])

  const load = useCallback(async () => {
    if (!homeId) return
    setLoading(true)
    const { data, error } = await createClient().rpc("stores_near", { p_home_id: homeId })
    if (error) setError(messageOf(error, "Could not load stores"))
    const list = (data ?? []) as NearStore[]
    setStores(list)
    // Start with the family's usual stores ticked.
    setChosen(new Set(list.filter((s) => s.saved && s.accepting_orders).slice(0, MAX_STORES).map((s) => s.id)))
    setLoading(false)
  }, [homeId, MAX_STORES])

  useEffect(() => {
    void load()
  }, [load])

  const toggle = (s: NearStore) => {
    setError(null)
    if (!chosen.has(s.id) && chosen.size >= MAX_STORES) {
      setError(`Choose up to ${MAX_STORES} stores.`)
      return
    }
    setChosen((prev) => {
      const next = new Set(prev)
      if (next.has(s.id)) next.delete(s.id)
      else next.add(s.id)
      return next
    })
  }

  const send = async () => {
    if (!homeId) return
    setError(null)
    if (lines.length === 0) return setError("The cart is empty.")
    if (chosen.size === 0) return setError("Choose at least one store.")
    setSending(true)
    const { data: batchId, error } = await createClient().rpc("send_cart_to_stores", {
      p_home_id: homeId,
      p_store_ids: [...chosen],
      p_cart_item_ids: only ? lines.map((l) => l.id) : null,
    })
    if (error && isNetworkError(error)) {
      // The connection can drop after the server has already saved the
      // request. Check before telling the person it failed, so they don't
      // send the same list twice.
      const savedBatch = await findJustSent(homeId, [...chosen])
      setSending(false)
      if (savedBatch) {
        notifyOrder("order_sent", savedBatch)
        return router.push("/orders?sent=1")
      }
      return setError(messageOf(error, "Could not send. Please try again."))
    }
    setSending(false)
    if (error) return setError(messageOf(error, "Could not send. Please try again."))
    if (typeof batchId === "string") notifyOrder("order_sent", batchId)
    router.push("/orders?sent=1")
  }

  const hasLocation = Boolean(currentHome && (currentHome.lat != null || currentHome.pincode))

  return (
    <main className="min-h-screen bg-background pb-28">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to cart">
            <Link href="/cart"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Send to stores</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        {!canPlaceOrders ? (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">Only the home owner and members who can place orders can send the list to stores.</p>
        ) : (
          <>
            <Card className="gap-2 p-4">
              <p className="text-sm font-semibold">{lines.length} item{lines.length === 1 ? "" : "s"} to send</p>
              <ul className="text-sm text-muted-foreground">
                {lines.slice(0, 8).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <ItemThumb
                        productId={l.productId ?? (l.itemId ? itemById.get(l.itemId)?.productId : null)}
                        name={l.name}
                        category={l.itemId ? itemById.get(l.itemId)?.category : null}
                        className="h-7 w-7 rounded-lg"
                        eager
                      />
                      <span className="truncate">{l.name}</span>
                    </span>
                    <span className="shrink-0">{formatQuantity(l.quantity)} {l.unit}</span>
                  </li>
                ))}
                {lines.length > 8 && <li>and {lines.length - 8} more</li>}
              </ul>
              <p className="text-xs text-muted-foreground">
                Stores see only these items and your brand choices. Your address and phone go to a store only after you approve its reply. Requests stay open for {openDays} day{openDays === 1 ? "" : "s"}.
              </p>
            </Card>

            <h2 className="text-sm font-semibold">Choose up to {MAX_STORES} stores</h2>
            {!isOnline && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">You&apos;re offline — sending needs a connection.</p>}

            {!hasLocation ? (
              <Card className="gap-2 p-4">
                <p className="font-semibold">Add your home&apos;s location first</p>
                <p className="text-sm text-muted-foreground">We use it to find stores that deliver to you.</p>
                <Button asChild className="mt-1 w-fit"><Link href="/homes/settings">Open Home settings</Link></Button>
              </Card>
            ) : loading ? (
              <div className="flex flex-col gap-2">{[1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
            ) : stores.length === 0 ? (
              <Card className="items-center gap-2 p-6 text-center">
                <StoreIcon className="h-8 w-8 text-primary" />
                <p className="font-semibold">No approved stores near you yet</p>
                <Button asChild variant="outline"><Link href="/stores">Invite your kirana</Link></Button>
              </Card>
            ) : (
              <ul className="flex flex-col gap-2">
                {stores.map((s) => {
                  const on = chosen.has(s.id)
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        disabled={!s.accepting_orders}
                        onClick={() => toggle(s)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-sm transition-colors",
                          on ? "border-primary ring-1 ring-primary" : "border-border/60 hover:bg-accent",
                          !s.accepting_orders && "cursor-not-allowed opacity-60",
                        )}
                        aria-pressed={on}
                      >
                        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                          {on && <Check className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {s.name}
                            {s.saved && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Usual</span>}
                          </span>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {s.distance_km != null ? `${Number(s.distance_km)} km away` : `Pincode ${s.pincode ?? "—"}`}
                            {s.open_hours ? ` · ${s.open_hours}` : ""}
                          </span>
                          {s.address && <span className="block truncate text-xs text-muted-foreground">{s.address}</span>}
                          {!s.accepting_orders && <span className="text-xs font-medium text-amber-700">Closed today</span>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          </>
        )}
      </div>

      {canPlaceOrders && stores.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto max-w-lg">
            <Button className="h-12 w-full text-base font-semibold" onClick={send} disabled={sending || chosen.size === 0 || lines.length === 0 || !isOnline}>
              <Send className="mr-2 h-5 w-5" />
              {sending ? "Sending…" : chosen.size === 0 ? "Choose a store" : `Send to ${chosen.size} store${chosen.size === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      )}
    </main>
  )
}

// After a dropped connection, look for a request this home sent to these
// stores in the last two minutes. Tries twice, as the signal may still be weak.
async function findJustSent(homeId: string, storeIds: string[]): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000))
    const { data, error } = await createClient()
      .from("store_orders")
      .select("batch_id")
      .eq("home_id", homeId)
      .in("store_id", storeIds)
      .gte("sent_at", new Date(Date.now() - 2 * 60 * 1000).toISOString())
      .order("sent_at", { ascending: false })
      .limit(1)
    if (!error) return data?.[0]?.batch_id ?? null
  }
  return null
}
