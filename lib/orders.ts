// Store orders (Phase 6b): a family sends its cart to up to 3 stores, each
// store replies with what it has and the prices, and the family approves one.

export type OrderStatus = "sent" | "quoted" | "accepted" | "completed" | "store_declined" | "cancelled" | "closed"
export type DeliveryStatus = "preparing" | "out_for_delivery" | "delivered"

export interface OrderLine {
  id: string
  position: number
  name: string
  quantity: number | string
  unit: string
  available: boolean | null
  offer_qty: number | string | null
  price: number | string | null
}

export interface StoreOrder {
  id: string
  batch_id: string
  home_id: string
  store_id: string
  status: OrderStatus
  sent_at: string
  expires_at: string
  quoted_at: string | null
  items_total: number | string | null
  delivery_charge: number | string | null
  delivery_eta: string | null
  store_note: string | null
  accepted_at: string | null
  closed_at: string | null
  close_reason: string | null
  delivery_status: DeliveryStatus | null
  out_for_delivery_at: string | null
  delivered_at: string | null
  received_at: string | null
  paid_at: string | null
  paid_method: "cash" | "upi" | null
  payment_confirmed_at: string | null
  store_order_lines: OrderLine[]
}

export const ORDER_SELECT =
  "id, batch_id, home_id, store_id, status, sent_at, expires_at, quoted_at, items_total, delivery_charge, delivery_eta, store_note, accepted_at, closed_at, close_reason, delivery_status, out_for_delivery_at, delivered_at, received_at, paid_at, paid_method, payment_confirmed_at, store_order_lines(id, position, name, quantity, unit, available, offer_qty, price)"

/** Still waiting on the store or the family, but past the 3 days. */
export function isExpired(o: Pick<StoreOrder, "status" | "expires_at">): boolean {
  return (o.status === "sent" || o.status === "quoted") && new Date(o.expires_at).getTime() < Date.now()
}

export function isOpen(o: Pick<StoreOrder, "status" | "expires_at">): boolean {
  return (o.status === "sent" || o.status === "quoted") && !isExpired(o)
}

export function orderTotal(o: Pick<StoreOrder, "items_total" | "delivery_charge">): number {
  return Number(o.items_total ?? 0) + Number(o.delivery_charge ?? 0)
}

export function rupees(n: number | string | null | undefined): string {
  const v = Number(n ?? 0)
  return `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
}

export function sortLines(lines: OrderLine[]): OrderLine[] {
  return [...lines].sort((a, b) => a.position - b.position)
}

export function availableCount(o: StoreOrder): number {
  return o.store_order_lines.filter((l) => l.available).length
}

/** Short reference a store and a family can both read out on the phone. */
export function orderRef(id: string): string {
  return id.replace(/-/g, "").slice(0, 6).toUpperCase()
}

export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? "" : "s"} ago`
}

export function expiresIn(iso: string): string {
  const hours = Math.round((new Date(iso).getTime() - Date.now()) / 3600000)
  if (hours <= 0) return "expired"
  if (hours < 24) return `${hours} h left`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? "" : "s"} left`
}

export const FAMILY_STATUS: Record<OrderStatus | "expired", { label: string; tone: string }> = {
  sent: { label: "Waiting for the store", tone: "bg-amber-100 text-amber-800" },
  quoted: { label: "Store replied", tone: "bg-primary/10 text-primary" },
  accepted: { label: "Approved", tone: "bg-emerald-100 text-emerald-800" },
  completed: { label: "Received", tone: "bg-emerald-100 text-emerald-800" },
  store_declined: { label: "Store can't serve", tone: "bg-muted text-muted-foreground" },
  cancelled: { label: "Cancelled", tone: "bg-muted text-muted-foreground" },
  closed: { label: "Closed", tone: "bg-muted text-muted-foreground" },
  expired: { label: "Expired", tone: "bg-muted text-muted-foreground" },
}

export function statusKey(o: Pick<StoreOrder, "status" | "expires_at">): OrderStatus | "expired" {
  return isExpired(o) ? "expired" : o.status
}

// A dropped or weak connection shows up as a raw browser error
// ("TypeError: Load failed" on iPhone, "Failed to fetch" on Chrome).
export function isNetworkError(err: unknown): boolean {
  const msg = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : ""
  return /load failed|failed to fetch|networkerror|network request failed|network connection was lost/i.test(msg)
}

export const NETWORK_MESSAGE = "Your internet connection dropped. Check your signal and try again."

export function messageOf(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return NETWORK_MESSAGE
  return err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) || fallback : fallback
}

export const DELIVERY_STEPS: { key: DeliveryStatus; label: string }[] = [
  { key: "preparing", label: "Preparing" },
  { key: "out_for_delivery", label: "Out for delivery" },
  { key: "delivered", label: "Delivered" },
]

export function deliveryLabel(o: Pick<StoreOrder, "status" | "delivery_status">): string {
  if (o.status === "completed") return "Received"
  return DELIVERY_STEPS.find((d) => d.key === o.delivery_status)?.label ?? "Approved, not started"
}

/** Opens the person's UPI app with the store, amount and a note filled in. */
export function upiLink(upiId: string, storeName: string, amount: number, id: string): string {
  const q = new URLSearchParams({
    pa: upiId,
    pn: storeName,
    am: amount.toFixed(2),
    cu: "INR",
    tn: `OneCart360 order ${orderRef(id)}`,
  })
  return `upi://pay?${q.toString()}`
}
