"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronDown, Send, Store as StoreIcon } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatQuantity } from "@/lib/catalogue"
import {
  FAMILY_STATUS, ORDER_SELECT, availableCount, expiresIn, isOpen, messageOf, orderTotal, rupees, sortLines, statusKey, timeAgo,
  type StoreOrder,
} from "@/lib/orders"
import { cn } from "@/lib/utils"
import { ItemThumb } from "@/components/item-thumb"
import { notifyOrder } from "@/lib/notify"
import { AlertsToggle } from "@/components/alerts-toggle"
import { OrderAfterApproval } from "@/components/order-after-approval"

interface StoreInfo {
  id: string
  name: string
  phone: string | null
  upi_id: string | null
  address: string | null
}

interface Batch {
  id: string
  sentAt: string
  lineCount: number
  orders: StoreOrder[]
}

export default function OrdersPage() {
  const { currentHome, canPlaceOrders } = useHome()
  const { isOnline } = useItems()
  const homeId = currentHome?.id ?? null
  const [orders, setOrders] = useState<StoreOrder[]>([])
  const [stores, setStores] = useState<Record<string, StoreInfo>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("sent")) {
      setNotice("Sent! Stores usually reply within a few hours — you'll see their prices here.")
      window.history.replaceState(null, "", "/orders")
    }
  }, [])

  const load = useCallback(async () => {
    if (!homeId) {
      setLoading(false)
      return
    }
    const supabase = createClient()
    const { data, error } = await supabase
      .from("store_orders").select(ORDER_SELECT).eq("home_id", homeId).order("sent_at", { ascending: false }).limit(60)
    if (error) setError(messageOf(error, "Could not load orders"))
    const list = (data ?? []) as unknown as StoreOrder[]
    setOrders(list)
    const ids = [...new Set(list.map((o) => o.store_id))]
    if (ids.length) {
      const { data: s } = await supabase.from("stores").select("id, name, phone, upi_id, address").in("id", ids)
      setStores(Object.fromEntries(((s ?? []) as StoreInfo[]).map((x) => [x.id, x])))
    }
    setLoading(false)
  }, [homeId])

  useEffect(() => {
    void load()
  }, [load])

  // Store replies appear as they come in.
  useEffect(() => {
    if (!homeId) return
    const supabase = createClient()
    const channel = supabase
      .channel(`home-orders-${homeId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "store_orders", filter: `home_id=eq.${homeId}` }, () => void load())
      .subscribe()
    return () => void supabase.removeChannel(channel)
  }, [homeId, load])

  const batches = useMemo<Batch[]>(() => {
    const map = new Map<string, Batch>()
    for (const o of orders) {
      const b = map.get(o.batch_id) ?? { id: o.batch_id, sentAt: o.sent_at, lineCount: o.store_order_lines.length, orders: [] }
      b.orders.push(o)
      map.set(o.batch_id, b)
    }
    return [...map.values()].sort((a, b) => b.sentAt.localeCompare(a.sentAt))
  }, [orders])

  const run = async (key: string, fn: () => PromiseLike<{ error: unknown }>, done: string, after?: () => void) => {
    setError(null)
    setBusy(key)
    const { error } = await fn()
    setBusy(null)
    setConfirmId(null)
    if (error) return setError(messageOf(error, "Could not update. Please try again."))
    after?.()
    setNotice(done)
    await load()
  }

  const approve = (o: StoreOrder) =>
    run(o.id, () => createClient().rpc("accept_store_reply", { p_order_id: o.id }),
      `Approved! ${stores[o.store_id]?.name ?? "The store"} now has your address and will deliver.`,
      () => notifyOrder("order_accepted", o.id))
  const cancelBatch = (b: Batch) =>
    run(b.id, async () => {
      for (const o of b.orders.filter(isOpen)) {
        const res = await createClient().rpc("cancel_store_order", { p_order_id: o.id })
        if (res.error) return res
        notifyOrder("order_cancelled", o.id)
      }
      return { error: null }
    }, "Request cancelled")

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to cart">
            <Link href="/cart"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight">Store orders</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
          {canPlaceOrders && (
            <Button asChild size="sm" className="h-9 shrink-0">
              <Link href="/orders/send"><Send className="mr-1.5 h-4 w-4" /> Send cart</Link>
            </Button>
          )}
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        {notice && (
          <p className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
            <Check className="h-4 w-4 shrink-0" />{notice}
          </p>
        )}
        {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {batches.length > 0 && <AlertsToggle who="family" />}
        {!isOnline && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">You&apos;re offline — orders load when you&apos;re back online.</p>}

        {loading ? (
          <div className="flex flex-col gap-2">{[1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-muted" />)}</div>
        ) : batches.length === 0 ? (
          <Card className="items-center gap-3 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><StoreIcon className="h-7 w-7" /></span>
            <p className="font-semibold">No store orders yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">Send your cart to up to 3 stores near you. They reply with what they have and the prices, and you pick one.</p>
            {canPlaceOrders && <Button asChild><Link href="/orders/send">Send my cart</Link></Button>}
          </Card>
        ) : (
          batches.map((b) => {
            const quoted = b.orders.filter((o) => o.status === "quoted" && isOpen(o))
            const lowest = quoted.length > 1 ? Math.min(...quoted.map(orderTotal)) : null
            const accepted = b.orders.find((o) => o.status === "accepted" || o.status === "completed")
            const anyOpen = b.orders.some(isOpen)
            const sorted = [...b.orders].sort((x, y) => {
              const rank = (o: StoreOrder) => (o.status === "accepted" || o.status === "completed" ? 0 : o.status === "quoted" && isOpen(o) ? 1 : isOpen(o) ? 2 : 3)
              return rank(x) - rank(y) || orderTotal(x) - orderTotal(y)
            })
            return (
              <Card key={b.id} className="gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{b.lineCount} item{b.lineCount === 1 ? "" : "s"} · sent {timeAgo(b.sentAt)}</p>
                    <p className="text-xs text-muted-foreground">
                      {accepted ? `You chose ${stores[accepted.store_id]?.name ?? "a store"}`
                        : quoted.length ? `${quoted.length} repl${quoted.length === 1 ? "y" : "ies"} — compare and approve one`
                        : anyOpen ? `Waiting for stores · ${expiresIn(b.orders[0].expires_at)}`
                        : "Closed"}
                    </p>
                  </div>
                  {anyOpen && !accepted && canPlaceOrders && (
                    <Button size="sm" variant="ghost" className="h-8 shrink-0 text-xs text-muted-foreground" disabled={busy === b.id} onClick={() => cancelBatch(b)}>
                      Cancel request
                    </Button>
                  )}
                </div>

                <ul className="flex flex-col gap-2">
                  {sorted.map((o) => {
                    const st = stores[o.store_id]
                    const key = statusKey(o)
                    const showLines = openId === o.id
                    const replied = o.status === "quoted" || o.status === "accepted" || o.status === "completed"
                    return (
                      <li key={o.id} className={cn("rounded-xl border p-3", o.status === "accepted" || o.status === "completed" ? "border-emerald-300 bg-emerald-50/60" : "border-border/60")}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{st?.name ?? "Store"}</p>
                            {(st?.address || st?.phone) && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {st?.address}
                                {st?.address && st?.phone ? " · " : ""}
                                {st?.phone && (
                                  <a href={`tel:${st.phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-2">
                                    {st.phone}
                                  </a>
                                )}
                              </p>
                            )}
                            <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", FAMILY_STATUS[key].tone)}>
                              {FAMILY_STATUS[key].label}
                            </span>
                            {lowest != null && o.status === "quoted" && orderTotal(o) === lowest && (
                              <span className="ml-1.5 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Lowest total</span>
                            )}
                          </div>
                          {replied && (
                            <div className="shrink-0 text-right">
                              <p className="text-lg font-bold leading-tight">{rupees(orderTotal(o))}</p>
                              <p className="text-[11px] text-muted-foreground">{availableCount(o)} of {o.store_order_lines.length} items</p>
                            </div>
                          )}
                        </div>

                        {replied && (
                          <>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Items {rupees(o.items_total)} + delivery {rupees(o.delivery_charge)}
                              {o.delivery_eta ? ` · by ${o.delivery_eta}` : ""}
                            </p>
                            {o.store_note && <p className="mt-1 rounded-lg bg-muted px-2 py-1 text-xs">“{o.store_note}”</p>}
                            {(() => {
                              const swaps = o.store_order_lines.filter((l) => l.available && l.alt_brand && l.brand).length
                              return swaps > 0 ? (
                                <p className="mt-1 text-xs font-medium text-amber-700">
                                  Different brand for {swaps} item{swaps === 1 ? "" : "s"} — see items
                                </p>
                              ) : null
                            })()}
                            <button className="mt-2 flex items-center gap-1 text-xs font-medium text-primary" onClick={() => setOpenId(showLines ? null : o.id)}>
                              {showLines ? "Hide items" : "See item prices"}
                              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showLines && "rotate-180")} />
                            </button>
                            {showLines && (
                              <ul className="mt-2 divide-y divide-border/60 text-sm">
                                {sortLines(o.store_order_lines).map((l) => (
                                  <li key={l.id} className="flex items-center justify-between gap-3 py-1.5">
                                    <span className="flex min-w-0 items-center gap-2">
                                      <ItemThumb name={l.name} className="h-7 w-7 rounded-lg" />
                                      <span className="min-w-0">
                                        <span className={cn("block truncate", !l.available && "text-muted-foreground line-through")}>{l.name}</span>
                                        {l.available && l.alt_brand ? (
                                          <span className="block text-[11px] font-medium text-amber-700">
                                            {l.brand ? `${l.alt_brand} instead of ${l.brand}` : `Brand: ${l.alt_brand}`}
                                          </span>
                                        ) : l.brand ? (
                                          <span className="block text-[11px] text-muted-foreground">{l.brand}</span>
                                        ) : null}
                                      </span>
                                    </span>
                                    <span className="shrink-0 text-right text-xs">
                                      {l.available ? (
                                        <>
                                          <span className="font-semibold">{rupees(l.price)}</span>{" "}
                                          <span className="text-muted-foreground">
                                            {formatQuantity(Number(l.offer_qty))} {l.unit}
                                            {Number(l.offer_qty) !== Number(l.quantity) ? ` (asked ${formatQuantity(Number(l.quantity))})` : ""}
                                          </span>
                                        </>
                                      ) : (
                                        <span className="text-muted-foreground">Not available</span>
                                      )}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </>
                        )}

                        {!replied && !isOpen(o) && o.close_reason && <p className="mt-1 text-xs text-muted-foreground">{o.close_reason}</p>}

                        {o.status === "quoted" && isOpen(o) && canPlaceOrders && (
                          confirmId === o.id ? (
                            <div className="mt-3 flex flex-col gap-2 rounded-lg bg-muted p-2">
                              <p className="text-xs">
                                Approve {rupees(orderTotal(o))} from {st?.name ?? "this store"}? They&apos;ll get your address and phone to deliver, and the other stores&apos; requests will close.
                              </p>
                              <div className="flex gap-2">
                                <Button size="sm" className="h-9" onClick={() => approve(o)} disabled={busy === o.id || !isOnline}>
                                  {busy === o.id ? "Approving…" : "Yes, approve"}
                                </Button>
                                <Button size="sm" variant="ghost" className="h-9" onClick={() => setConfirmId(null)}>Not now</Button>
                              </div>
                            </div>
                          ) : (
                            <Button size="sm" className="mt-3 h-9 w-full" onClick={() => setConfirmId(o.id)} disabled={!isOnline}>
                              Approve this reply
                            </Button>
                          )
                        )}

                        {(o.status === "accepted" || o.status === "completed") && st && (
                          <OrderAfterApproval
                            order={o}
                            store={st}
                            canPlaceOrders={canPlaceOrders}
                            isOnline={isOnline}
                            onChanged={load}
                            onNotice={setNotice}
                          />
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })
        )}
      </div>
    </main>
  )
}
