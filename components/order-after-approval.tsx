"use client"

import { useState } from "react"
import { Check, Copy, IndianRupee, PackageCheck, Phone, Truck } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatQuantity } from "@/lib/catalogue"
import { notifyOrder } from "@/lib/notify"
import {
  DELIVERY_STEPS, messageOf, orderTotal, rupees, sortLines, timeAgo, upiLink, type StoreOrder,
} from "@/lib/orders"
import { cn } from "@/lib/utils"
import { ItemThumb } from "@/components/item-thumb"

interface StoreInfo {
  name: string
  phone: string | null
  upi_id: string | null
}

/**
 * The family's part after approving a store's reply: follow the delivery,
 * tap Received to add the items to stock, pay the store directly (UPI app or
 * cash) and mark it paid. Payment never goes through OneCart360.
 */
export function OrderAfterApproval({
  order, store, canPlaceOrders, isOnline, onChanged, onNotice,
}: {
  order: StoreOrder
  store: StoreInfo
  canPlaceOrders: boolean
  isOnline: boolean
  onChanged: () => Promise<void> | void
  onNotice: (text: string) => void
}) {
  const [receiving, setReceiving] = useState(false)
  const [qty, setQty] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const total = orderTotal(order)
  const lines = sortLines(order.store_order_lines).filter((l) => l.available)
  const stepIndex = order.status === "completed" ? 3 : DELIVERY_STEPS.findIndex((d) => d.key === order.delivery_status) + 1
  const canCancel = order.status === "accepted" && order.delivery_status !== "out_for_delivery" && order.delivery_status !== "delivered"

  const run = async (fn: () => PromiseLike<{ error: unknown }>, done: string, after?: () => void) => {
    setError(null)
    setBusy(true)
    const { error } = await fn()
    setBusy(false)
    if (error) return setError(messageOf(error, "Could not update. Please try again."))
    after?.()
    onNotice(done)
    await onChanged()
  }

  const startReceiving = () => {
    setQty(Object.fromEntries(lines.map((l) => [l.id, formatQuantity(Number(l.offer_qty ?? l.quantity))])))
    setReceiving(true)
  }

  const receive = () =>
    run(
      () =>
        createClient().rpc("receive_store_order", {
          p_order_id: order.id,
          p_lines: lines.map((l) => ({ line_id: l.id, quantity: Number(qty[l.id] || 0) })),
        }),
      "Added to your stock and taken off the cart.",
      () => {
        setReceiving(false)
        notifyOrder("order_received", order.id)
      },
    )

  const markPaid = (method: "cash" | "upi") =>
    run(
      () => createClient().rpc("mark_store_order_paid", { p_order_id: order.id, p_method: method }),
      `Marked as paid by ${method === "upi" ? "UPI" : "cash"}.`,
      () => notifyOrder("order_paid", order.id),
    )

  const cancel = () =>
    run(
      () => createClient().rpc("cancel_store_order", { p_order_id: order.id }),
      "Order cancelled.",
      () => notifyOrder("order_cancelled", order.id),
    )

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onNotice("UPI ID copied")
    } catch {
      onNotice(text)
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg bg-background p-3 text-sm">
      {/* Delivery progress */}
      <div>
        <ol className="flex items-center gap-1">
          {DELIVERY_STEPS.map((d, i) => {
            const reached = stepIndex > i
            return (
              <li key={d.key} className="flex flex-1 items-center gap-1">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold", reached ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {reached ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={cn("text-[11px] leading-tight", reached ? "font-semibold" : "text-muted-foreground")}>{d.label}</span>
              </li>
            )
          })}
        </ol>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {order.status === "completed"
            ? `Received ${order.received_at ? timeAgo(order.received_at) : ""} and added to your stock.`
            : order.delivery_status === "out_for_delivery"
              ? `On the way${order.out_for_delivery_at ? ` since ${timeAgo(order.out_for_delivery_at)}` : ""}.`
              : order.delivery_status === "delivered"
                ? "The store says it's delivered. Tap Received to add the items to stock."
                : order.delivery_eta
                  ? `The store will deliver by ${order.delivery_eta}.`
                  : "The store is getting your order ready."}
        </p>
      </div>

      {/* Received */}
      {order.status === "accepted" && !receiving && (
        <Button className="h-10 w-full" onClick={startReceiving} disabled={busy || !isOnline}>
          <PackageCheck className="mr-2 h-4 w-4" /> Received — add to stock
        </Button>
      )}
      {order.status === "accepted" && receiving && (
        <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-2">
          <p className="text-xs text-muted-foreground">Check what arrived. Set 0 for anything that didn't come.</p>
          {lines.map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <ItemThumb name={l.name} className="h-7 w-7 rounded-lg" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate">{l.name}</span>
                {(l.alt_brand || l.brand) && <span className="block truncate text-[11px] text-muted-foreground">{l.alt_brand || l.brand}</span>}
              </span>
              <Input
                inputMode="decimal"
                aria-label={`Quantity of ${l.name}`}
                value={qty[l.id] ?? ""}
                onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                className="h-8 w-20 text-right"
              />
              <span className="w-10 shrink-0 text-xs text-muted-foreground">{l.unit}</span>
            </div>
          ))}
          <div className="flex gap-2">
            <Button size="sm" className="h-9" onClick={receive} disabled={busy}>{busy ? "Saving…" : "Add to stock"}</Button>
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setReceiving(false)}>Back</Button>
          </div>
        </div>
      )}

      {/* Payment */}
      <div className="border-t border-border/60 pt-3">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <IndianRupee className="h-4 w-4" /> {rupees(total)} to {store.name}
        </p>
        {order.paid_at ? (
          <p className="mt-1 text-xs text-emerald-700">
            Paid by {order.paid_method === "upi" ? "UPI" : "cash"} {timeAgo(order.paid_at)}
            {order.payment_confirmed_at ? " · the store confirmed it" : " · waiting for the store to confirm"}
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted-foreground">Pay the store directly. OneCart360 never handles your money.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {store.upi_id && (
                <Button asChild size="sm" className="h-9">
                  <a href={upiLink(store.upi_id, store.name, total, order.id)}>Pay {rupees(total)} by UPI</a>
                </Button>
              )}
              {store.upi_id && (
                <Button size="sm" variant="outline" className="h-9" onClick={() => copy(store.upi_id!)}>
                  <Copy className="mr-1.5 h-4 w-4" /> {store.upi_id}
                </Button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Already paid?</span>
              <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy || !isOnline} onClick={() => markPaid("upi")}>Paid by UPI</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy || !isOnline} onClick={() => markPaid("cash")}>Paid in cash</Button>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        {store.phone && (
          <Button asChild size="sm" variant="outline" className="h-9">
            <a href={`tel:${store.phone.replace(/[^\d+]/g, "")}`}><Phone className="mr-1.5 h-4 w-4" /> Call the store</a>
          </Button>
        )}
        {canCancel && canPlaceOrders && (
          <Button size="sm" variant="ghost" className="h-9 text-xs text-destructive" disabled={busy} onClick={cancel}>
            Cancel this order
          </Button>
        )}
        {order.status === "accepted" && !canCancel && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><Truck className="h-3.5 w-3.5" /> On its way — call the store to change anything</span>
        )}
      </div>

      {error && <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</p>}
    </div>
  )
}
