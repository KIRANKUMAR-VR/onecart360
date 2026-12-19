import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { pushConfigured, sendPush, type PushMessage } from "@/lib/web-push"

// Phone alerts for store orders only (decided 3 Dec 2026). The caller must be
// able to see the order (row level security on their own session), and the
// order must be in the state the event describes, so alerts can't be faked.

type Event =
  | "order_sent" | "order_quoted" | "order_accepted" | "order_cancelled" | "order_declined"
  | "order_out_for_delivery" | "order_delivered" | "order_received" | "order_paid"

interface OrderRow {
  id: string
  batch_id: string
  home_id: string
  store_id: string
  status: string
  sent_at: string
  expires_at: string
  quoted_at: string | null
  accepted_at: string | null
  closed_at: string | null
  delivery_status: string | null
  out_for_delivery_at: string | null
  delivered_at: string | null
  received_at: string | null
  paid_at: string | null
  paid_method: string | null
  items_total: number | null
  delivery_charge: number | null
  store_order_lines: { id: string }[]
}

const FRESH_MS = 10 * 60 * 1000
const fresh = (iso: string | null) => Boolean(iso && Date.now() - new Date(iso).getTime() < FRESH_MS)
const daysLeft = (from: string, to: string) => {
  const d = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000))
  return `${d} day${d === 1 ? "" : "s"}`
}
const ref = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase()
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

export async function POST(request: NextRequest) {
  let event: Event
  let id: string
  try {
    const body = (await request.json()) as { event?: unknown; id?: unknown }
    event = body.event as Event
    id = typeof body.id === "string" ? body.id : ""
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad request" }, { status: 400 })
  if (!pushConfigured()) return NextResponse.json({ sent: 0 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  const caller = auth.user?.id
  if (!caller) return NextResponse.json({ error: "Sign in" }, { status: 401 })

  const cols = "id, batch_id, home_id, store_id, status, sent_at, expires_at, quoted_at, accepted_at, closed_at, delivery_status, out_for_delivery_at, delivered_at, received_at, paid_at, paid_method, items_total, delivery_charge, store_order_lines(id)"
  const { data, error } = event === "order_sent"
    ? await supabase.from("store_orders").select(cols).eq("batch_id", id)
    : await supabase.from("store_orders").select(cols).eq("id", id)
  const orders = (data ?? []) as unknown as OrderRow[]
  if (error || orders.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const admin = createAdminClient()
  const storeIds = [...new Set(orders.map((o) => o.store_id))]
  const { data: storeRows } = await admin.from("stores").select("id, name, owner_id").in("id", storeIds)
  const stores = new Map((storeRows ?? []).map((s) => [s.id as string, s as { id: string; name: string; owner_id: string }]))

  const homeMembers = async (homeId: string) => {
    const { data: m } = await admin.from("home_members").select("user_id").eq("home_id", homeId).eq("status", "active")
    return (m ?? []).map((r) => r.user_id as string | null).filter((u): u is string => Boolean(u))
  }

  // Who gets what.
  const sends: { users: string[]; message: PushMessage }[] = []
  for (const o of orders) {
    const store = stores.get(o.store_id)
    if (!store) continue
    const total = Number(o.items_total ?? 0) + Number(o.delivery_charge ?? 0)
    const lines = o.store_order_lines.length
    if (event === "order_sent" && o.status === "sent" && fresh(o.sent_at)) {
      sends.push({
        users: [store.owner_id],
        message: { title: "New shopping list", body: `${lines} item${lines === 1 ? "" : "s"} from a family near you. Reply with prices within ${daysLeft(o.sent_at, o.expires_at)}.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
      })
    } else if (event === "order_quoted" && o.status === "quoted" && fresh(o.quoted_at)) {
      sends.push({
        users: await homeMembers(o.home_id),
        message: { title: `${store.name} replied`, body: `${rupees(total)} for your list. Compare and approve in OneCart360.`, url: "/orders", tag: `reply-${o.id}` },
      })
    } else if (event === "order_accepted" && o.status === "accepted" && fresh(o.accepted_at)) {
      sends.push({
        users: [store.owner_id],
        message: { title: "Your reply was approved", body: `Request #${ref(o.id)} · ${rupees(total)}. The delivery address is ready.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
      })
    } else if (event === "order_cancelled" && o.status === "cancelled" && fresh(o.closed_at)) {
      sends.push({
        users: [store.owner_id],
        message: { title: "Order cancelled", body: `The family cancelled request #${ref(o.id)}.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
      })
    } else if (event === "order_out_for_delivery" && o.delivery_status === "out_for_delivery" && fresh(o.out_for_delivery_at)) {
      sends.push({
        users: await homeMembers(o.home_id),
        message: { title: `${store.name}: your order is on the way`, body: `${rupees(total)} · pay the store by cash or UPI when it arrives.`, url: "/orders", tag: `delivery-${o.id}` },
      })
    } else if (event === "order_delivered" && o.delivery_status === "delivered" && o.status === "accepted" && fresh(o.delivered_at)) {
      sends.push({
        users: await homeMembers(o.home_id),
        message: { title: `${store.name} delivered your order`, body: "Tap Received to add the items to your stock.", url: "/orders", tag: `delivery-${o.id}` },
      })
    } else if (event === "order_received" && o.status === "completed" && fresh(o.received_at)) {
      sends.push({
        users: [store.owner_id],
        message: { title: "The family received the order", body: `Request #${ref(o.id)} · ${rupees(total)}.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
      })
    } else if (event === "order_paid" && o.paid_at && fresh(o.paid_at)) {
      sends.push({
        users: [store.owner_id],
        message: { title: "Payment marked as done", body: `The family says they paid ${rupees(total)} by ${o.paid_method === "upi" ? "UPI" : "cash"} for request #${ref(o.id)}. Please check and confirm.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
      })
    } else if (event === "order_declined" && o.status === "store_declined" && fresh(o.closed_at)) {
      sends.push({
        users: await homeMembers(o.home_id),
        message: { title: `${store.name} can't serve this order`, body: "See the other stores' replies, or send your list again.", url: "/orders", tag: `reply-${o.id}` },
      })
    }
  }

  let sent = 0
  for (const s of sends) {
    const users = s.users.filter((u) => u !== caller)
    if (users.length === 0) continue
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", users)
    for (const sub of subs ?? []) {
      const result = await sendPush(sub as { endpoint: string; p256dh: string; auth: string }, s.message)
      if (result === "sent") sent++
      if (result === "gone") await admin.from("push_subscriptions").delete().eq("id", sub.id)
    }
  }
  return NextResponse.json({ sent })
}
