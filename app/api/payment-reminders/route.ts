import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { pushConfigured, sendPush } from "@/lib/web-push"

// Payment reminders (decided 19 Dec 2026). The database calls this every 5
// minutes. claim_payment_reminders() decides which orders are due (every 30
// minutes, up to 6 times, then flagged for admin) and counts each reminder, so
// calling this more often sends nothing extra.

const ref = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase()
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

interface Due {
  order_id: string
  owner_id: string
  total: number
  method: string | null
  reminder: number
  max_reminders: number
}

export async function POST() {
  // Without phone alerts set up there is nothing to send, so claim nothing.
  if (!pushConfigured()) return NextResponse.json({ due: 0, sent: 0 })
  const admin = createAdminClient()
  const { data, error } = await admin.rpc("claim_payment_reminders")
  if (error) return NextResponse.json({ error: "Could not check reminders" }, { status: 500 })
  const due = (data ?? []) as Due[]

  let sent = 0
  for (const d of due) {
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", d.owner_id)
    const last = d.reminder >= d.max_reminders
    const message = {
      title: "Please confirm the payment",
      body: `The family says they paid ${rupees(Number(d.total))} by ${d.method === "upi" ? "UPI" : "cash"} for request #${ref(d.order_id)}. Tap to confirm.${last ? " This is the last reminder." : ""}`,
      url: `/store/orders/${d.order_id}`,
      tag: `payment-${d.order_id}`,
    }
    for (const sub of subs ?? []) {
      const result = await sendPush(sub as { endpoint: string; p256dh: string; auth: string }, message)
      if (result === "sent") sent++
      if (result === "gone") await admin.from("push_subscriptions").delete().eq("id", sub.id)
    }
  }
  return NextResponse.json({ due: due.length, sent })
}
