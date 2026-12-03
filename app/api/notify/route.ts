import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { pushConfigured, sendPush, type PushMessage } from "@/lib/web-push"

// Phone alerts for store orders only (decided 3 Dec 2026). The caller must be
// able to see the order (row level security on their own session), and the
// order must be in the state the event describes, so alerts can't be faked.

type Event = "order_sent" | "order_quoted" | "order_accepted" | "order_cancelled" | "order_declined"

interface OrderRow {
  id: string
  batch_id: string
  home_id: string
  store_id: string
  status: string
  sent_at: string
  quoted_at: string | null
  accepted_at: string | null
  closed_at: string | null
  items_total: number | null
  delivery_charge: number | null
  store_order_lines: { id: string }[]
}

const FRESH_MS = 10 * 60 * 1000
const fresh = (iso: string | null) => Boolean(iso && Date.now() - new Date(iso).getTime() < FRESH_MS)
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

  const cols = "id, batch_id, home_id, store_id, status, sent_at, quoted_at, accepted_at, closed_at, items_total, delivery_charge, store_order_lines(id)"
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
        message: { title: "New shopping list", body: `${lines} item${lines === 1 ? "" : "s"} from a family near you. Reply with prices within 3 days.`, url: `/store/orders/${o.id}`, tag: `order-${o.id}` },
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
