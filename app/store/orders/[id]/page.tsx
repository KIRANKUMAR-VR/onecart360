"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Check, MapPin, MessageCircle, Phone, X } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { formatQuantity } from "@/lib/catalogue"
import {
  DELIVERY_STEPS, FAMILY_STATUS, ORDER_SELECT, expiresIn, isOpen, messageOf, orderRef, orderTotal, rupees, sortLines, statusKey, timeAgo,
  type OrderLine, type StoreOrder,
} from "@/lib/orders"
import { cn } from "@/lib/utils"
import { ItemThumb } from "@/components/item-thumb"
import { notifyOrder } from "@/lib/notify"

interface Draft {
  available: boolean | null
  quantity: string
  price: string
  altBrand: string
}

interface Delivery {
  contact_name: string
  contact_phone: string | null
  address: string | null
  pincode: string | null
  lat: number | null
  lng: number | null
}

const STORE_STATUS: Record<string, string> = {
  sent: "New request",
  quoted: "Reply sent — waiting for the family",
  accepted: "Approved — please deliver",
  completed: "Received by the family",
  store_declined: "You couldn't serve this",
  cancelled: "Cancelled by the family",
  closed: "Closed",
  expired: "Expired",
}

function toDraft(l: OrderLine): Draft {
  return {
    available: l.available,
    quantity: formatQuantity(Number(l.offer_qty ?? l.quantity)),
    price: l.price == null ? "" : String(Number(l.price)),
    altBrand: l.alt_brand ?? "",
  }
}

export default function StoreOrderPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { myStore } = useHome()
  const [order, setOrder] = useState<StoreOrder | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [delivery, setDelivery] = useState<Delivery | null>(null)
  const [charge, setCharge] = useState("0")
  const [eta, setEta] = useState("")
  const [note, setNote] = useState("")
  const [editing, setEditing] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data, error } = await supabase.from("store_orders").select(ORDER_SELECT).eq("id", id).maybeSingle()
    if (error) setError(messageOf(error, "Could not load this request"))
    const o = (data as unknown as StoreOrder | null) ?? null
    setOrder(o)
    if (o) {
      setDrafts(Object.fromEntries(o.store_order_lines.map((l) => [l.id, toDraft(l)])))
      setCharge(String(Number(o.delivery_charge ?? 0)))
      setEta(o.delivery_eta ?? "")
      setNote(o.store_note ?? "")
      if (o.status === "accepted" || o.status === "completed") {
        const { data: d } = await supabase.rpc("store_order_delivery", { p_order_id: o.id })
        setDelivery((d as Delivery | null) ?? null)
      }
    }
    setLoading(false)
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`store-order-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "store_orders", filter: `id=eq.${id}` }, () => void load())
      .subscribe()
    return () => void supabase.removeChannel(channel)
  }, [id, load])

  const lines = useMemo(() => (order ? sortLines(order.store_order_lines) : []), [order])
  const setDraft = (lineId: string, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [lineId]: { ...d[lineId], ...patch } }))

  const itemsTotal = lines.reduce((sum, l) => {
    const d = drafts[l.id]
    return d?.available && d.price ? sum + Number(d.price) : sum
  }, 0)
  const open = order ? isOpen(order) : false
  const canEdit = open && (order?.status === "sent" || editing)

  const send = async () => {
    if (!order) return
    setError(null)
    const payload = []
    for (const l of lines) {
      const d = drafts[l.id]
      if (d?.available == null) return setError(`Tick “Have it” or “Don't have” for ${l.name}.`)
      if (d.available) {
        const price = Number(d.price)
        const qty = Number(d.quantity)
        if (d.price === "" || !(price >= 0)) return setError(`Enter the price for ${l.name}.`)
        if (!(qty > 0)) return setError(`Enter the quantity for ${l.name}.`)
        payload.push({ line_id: l.id, available: true, quantity: qty, price, alt_brand: d.altBrand.trim() || null })
      } else {
        payload.push({ line_id: l.id, available: false })
      }
    }
    const c = Number(charge || 0)
    if (!(c >= 0)) return setError("Delivery charge should be 0 or more.")
    setBusy(true)
    const { error } = await createClient().rpc("store_reply", {
      p_order_id: order.id, p_lines: payload, p_delivery_charge: c, p_eta: eta, p_note: note,
    })
    setBusy(false)
    if (error) return setError(messageOf(error, "Could not send. Please try again."))
    notifyOrder("order_quoted", order.id)
    setEditing(false)
    await load()
  }

  const setDelivery_ = async (step: "preparing" | "out_for_delivery" | "delivered") => {
    if (!order) return
    setError(null)
    setBusy(true)
    const { error } = await createClient().rpc("store_set_delivery", { p_order_id: order.id, p_status: step })
    setBusy(false)
    if (error) return setError(messageOf(error, "Could not update. Please try again."))
    if (step === "out_for_delivery") notifyOrder("order_out_for_delivery", order.id)
    if (step === "delivered") notifyOrder("order_delivered", order.id)
    await load()
  }

  const confirmPayment = async () => {
    if (!order) return
    setError(null)
    setBusy(true)
    const { error } = await createClient().rpc("store_confirm_payment", { p_order_id: order.id })
    setBusy(false)
    if (error) return setError(messageOf(error, "Could not update. Please try again."))
    await load()
  }

  const decline = async () => {
    if (!order) return
    setBusy(true)
    const { error } = await createClient().rpc("store_decline", { p_order_id: order.id, p_reason: reason })
    setBusy(false)
    if (error) return setError(messageOf(error, "Could not update. Please try again."))
    notifyOrder("order_declined", order.id)
    router.push("/store")
  }

  if (myStore && myStore.status !== "approved") {
    return <main className="mx-auto max-w-lg px-4 pt-6 text-sm text-muted-foreground">Your store isn&apos;t approved right now.</main>
  }

  const key = order ? statusKey(order) : "sent"
  const phone = delivery?.contact_phone?.replace(/\D/g, "").slice(-10)
  const mapsUrl = delivery?.lat != null && delivery?.lng != null
    ? `https://www.google.com/maps/search/?api=1&query=${delivery.lat},${delivery.lng}`
    : delivery?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${delivery.address} ${delivery.pincode ?? ""}`)}` : null

  return (
    <main className="min-h-screen bg-background pb-32">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to my store">
            <Link href="/store"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Request #{order ? orderRef(order.id) : "…"}</h1>
            {order && <p className="truncate text-xs text-muted-foreground">Sent {timeAgo(order.sent_at)} · {STORE_STATUS[key]}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        {loading ? (
          <div className="h-64 animate-pulse rounded-xl bg-muted" />
        ) : !order ? (
          <p className="text-sm text-muted-foreground">This request was not found.</p>
        ) : (
          <>
            {(order.status === "accepted" || order.status === "completed") && (
              <Card className="gap-2 border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
                <p className="font-semibold">
                  {order.status === "completed" ? "The family received this order" : "The family approved your reply"} — {rupees(orderTotal(order))}
                </p>
                {delivery ? (
                  <>
                    <p className="text-sm"><span className="font-medium">{delivery.contact_name}</span>{phone ? ` · ${phone}` : ""}</p>
                    {delivery.address && <p className="text-sm">{delivery.address}{delivery.pincode ? ` – ${delivery.pincode}` : ""}</p>}
                    <div className="mt-1 flex flex-wrap gap-2">
                      {phone && (
                        <Button asChild size="sm" variant="outline" className="h-9 bg-background">
                          <a href={`tel:+91${phone}`}><Phone className="mr-1.5 h-4 w-4" /> Call</a>
                        </Button>
                      )}
                      {phone && (
                        <Button asChild size="sm" variant="outline" className="h-9 bg-background">
                          <a href={`https://wa.me/91${phone}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp</a>
                        </Button>
                      )}
                      {mapsUrl && (
                        <Button asChild size="sm" variant="outline" className="h-9 bg-background">
                          <a href={mapsUrl} target="_blank" rel="noopener noreferrer"><MapPin className="mr-1.5 h-4 w-4" /> Map</a>
                        </Button>
                      )}
                    </div>
                    <p className="text-xs">The family pays you directly by cash or UPI.</p>
                  </>
                ) : (
                  <p className="text-sm">Loading delivery details…</p>
                )}
              </Card>
            )}

            {(order.status === "accepted" || order.status === "completed") && (
              <Card className="gap-3 p-4">
                <div>
                  <p className="mb-2 text-sm font-semibold">Delivery</p>
                  <ol className="flex items-center gap-1">
                    {DELIVERY_STEPS.map((d, i) => {
                      const reached = order.status === "completed" || DELIVERY_STEPS.findIndex((x) => x.key === order.delivery_status) >= i
                      return (
                        <li key={d.key} className="flex flex-1 items-center gap-1">
                          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", reached ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                            {reached ? <Check className="h-3.5 w-3.5" /> : i + 1}
                          </span>
                          <span className={cn("text-xs", reached ? "font-semibold" : "text-muted-foreground")}>{d.label}</span>
                        </li>
                      )
                    })}
                  </ol>
                  {order.status === "accepted" && order.delivery_status !== "delivered" && (
                    <Button
                      className="mt-3 w-full"
                      disabled={busy}
                      onClick={() => setDelivery_(order.delivery_status === "out_for_delivery" ? "delivered" : order.delivery_status === "preparing" ? "out_for_delivery" : "preparing")}
                    >
                      {order.delivery_status === "out_for_delivery" ? "Mark as delivered" : order.delivery_status === "preparing" ? "Out for delivery" : "Start preparing"}
                    </Button>
                  )}
                  {order.status === "accepted" && order.delivery_status === "delivered" && (
                    <p className="mt-2 text-xs text-muted-foreground">Delivered. Waiting for the family to tap Received.</p>
                  )}
                  {order.status === "accepted" && !order.delivery_status && (
                    <button className="mt-2 text-xs font-medium text-primary" disabled={busy} onClick={() => setDelivery_("out_for_delivery")}>
                      Already on the way? Mark out for delivery
                    </button>
                  )}
                </div>
                <div className="border-t border-border/60 pt-3">
                  <p className="text-sm font-semibold">Payment</p>
                  <p className="text-xs text-muted-foreground">
                    {order.paid_at
                      ? `The family says they paid by ${order.paid_method === "upi" ? "UPI" : "cash"} ${timeAgo(order.paid_at)}.`
                      : "The family hasn't marked it paid yet."}
                    {order.payment_confirmed_at ? " You confirmed the payment." : ""}
                  </p>
                  {!order.payment_confirmed_at && (
                    <Button variant="outline" className="mt-2 w-full" disabled={busy} onClick={confirmPayment}>
                      Payment received — {rupees(orderTotal(order))}
                    </Button>
                  )}
                </div>
              </Card>
            )}

            {!open && order.status !== "accepted" && order.status !== "completed" && (
              <p className={cn("rounded-xl px-3 py-2 text-sm", FAMILY_STATUS[key].tone)}>
                {key === "expired" ? "This request expired — the family didn't decide in time." : order.close_reason ?? STORE_STATUS[key]}
              </p>
            )}

            {open && order.status === "sent" && (
              <p className="rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary">
                Tick what you have and enter the price for each line. {expiresIn(order.expires_at)} to reply.
              </p>
            )}
            {open && order.status === "quoted" && !editing && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2 text-sm">
                <span>Reply sent. You can change it until the family decides.</span>
                <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setEditing(true)}>Change</Button>
              </div>
            )}

            <ul className="flex flex-col gap-2">
              {lines.map((l) => {
                const d = drafts[l.id] ?? toDraft(l)
                return (
                  <li key={l.id} className={cn("rounded-xl border border-border/60 bg-card p-3 shadow-sm", d.available === false && "opacity-70")}>
                    <div className="flex items-start justify-between gap-3">
                      <ItemThumb name={l.name} className="h-9 w-9" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{l.name}</p>
                        {l.brand ? (
                          <p className="text-xs font-medium text-primary">Brand: {l.brand}</p>
                        ) : (
                          <p className="text-xs text-muted-foreground">Any brand</p>
                        )}
                        <p className="text-xs text-muted-foreground">Wants {formatQuantity(Number(l.quantity))} {l.unit}</p>
                        {!canEdit && l.available && l.alt_brand && (
                          <p className="text-xs text-amber-700">You offered {l.alt_brand}</p>
                        )}
                      </div>
                      {canEdit ? (
                        <div className="flex shrink-0 gap-1">
                          <Button size="sm" variant={d.available === true ? "default" : "outline"} className="h-8 px-2.5" onClick={() => setDraft(l.id, { available: true })}>
                            <Check className="mr-1 h-3.5 w-3.5" /> Have it
                          </Button>
                          <Button size="sm" variant={d.available === false ? "secondary" : "outline"} className="h-8 px-2.5" onClick={() => setDraft(l.id, { available: false })}>
                            <X className="mr-1 h-3.5 w-3.5" /> Don&apos;t have
                          </Button>
                        </div>
                      ) : (
                        <p className="shrink-0 text-right text-sm">
                          {l.available ? (
                            <><span className="font-semibold">{rupees(l.price)}</span><br /><span className="text-xs text-muted-foreground">{formatQuantity(Number(l.offer_qty))} {l.unit}</span></>
                          ) : l.available === false ? (
                            <span className="text-xs text-muted-foreground">Not available</span>
                          ) : null}
                        </p>
                      )}
                    </div>
                    {canEdit && d.available && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-xs" htmlFor={`q-${l.id}`}>Quantity ({l.unit})</Label>
                          <Input id={`q-${l.id}`} inputMode="decimal" value={d.quantity} onChange={(e) => setDraft(l.id, { quantity: e.target.value })} className="mt-1 h-9" />
                        </div>
                        <div>
                          <Label className="text-xs" htmlFor={`p-${l.id}`}>Price for this line (₹)</Label>
                          <Input id={`p-${l.id}`} inputMode="decimal" value={d.price} onChange={(e) => setDraft(l.id, { price: e.target.value })} placeholder="0" className="mt-1 h-9" />
                        </div>
                        <div className="col-span-2">
                          <Label className="text-xs" htmlFor={`b-${l.id}`}>
                            {l.brand ? `Don't have ${l.brand}? Brand you'll send instead (optional)` : "Brand you'll send (optional)"}
                          </Label>
                          <Input id={`b-${l.id}`} maxLength={80} value={d.altBrand} onChange={(e) => setDraft(l.id, { altBrand: e.target.value })} placeholder={l.brand ? `Leave empty if it's ${l.brand}` : "e.g. Aashirvaad"} className="mt-1 h-9" />
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>

            {canEdit ? (
              <Card className="gap-3 p-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="charge" className="text-xs">Delivery charge (₹)</Label>
                    <Input id="charge" inputMode="decimal" value={charge} onChange={(e) => setCharge(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="eta" className="text-xs">Delivery by</Label>
                    <Input id="eta" maxLength={60} value={eta} onChange={(e) => setEta(e.target.value)} placeholder="Today 6 pm" className="mt-1" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="note" className="text-xs">Note for the family (optional)</Label>
                  <Textarea id="note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Only 1 kg Sona Masoori left, sending India Gate instead" className="mt-1" rows={2} />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Items {rupees(itemsTotal)} + delivery {rupees(Number(charge || 0))}</span>
                  <span className="font-bold">{rupees(itemsTotal + Number(charge || 0))}</span>
                </div>
                {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
                <Button onClick={send} disabled={busy}>{busy ? "Sending…" : order.status === "quoted" ? "Update reply" : "Send reply to the family"}</Button>
                {editing && <Button variant="ghost" onClick={() => { setEditing(false); void load() }}>Keep the earlier reply</Button>}
              </Card>
            ) : (
              order.status !== "sent" && order.items_total != null && (
                <Card className="gap-1 p-4 text-sm">
                  <div className="flex justify-between"><span>Items</span><span>{rupees(order.items_total)}</span></div>
                  <div className="flex justify-between"><span>Delivery</span><span>{rupees(order.delivery_charge)}</span></div>
                  <div className="flex justify-between font-bold"><span>Total</span><span>{rupees(orderTotal(order))}</span></div>
                  {order.delivery_eta && <p className="text-muted-foreground">Delivery by {order.delivery_eta}</p>}
                  {order.store_note && <p className="text-muted-foreground">Note: {order.store_note}</p>}
                </Card>
              )
            )}

            {!canEdit && error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

            {open && (
              declining ? (
                <Card className="gap-2 p-4">
                  <Label htmlFor="reason" className="text-xs">Tell the family why (optional)</Label>
                  <Input id="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Shop closed till Monday" />
                  <div className="flex gap-2">
                    <Button variant="destructive" onClick={decline} disabled={busy}>Can&apos;t serve this order</Button>
                    <Button variant="ghost" onClick={() => setDeclining(false)}>Back</Button>
                  </div>
                </Card>
              ) : (
                <Button variant="ghost" className="text-destructive" onClick={() => setDeclining(true)}>Can&apos;t serve this order</Button>
              )
            )}
          </>
        )}
      </div>
    </main>
  )
}
