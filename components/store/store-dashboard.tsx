"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ChevronRight, Clock, Inbox, PackageCheck, QrCode, Settings, Truck, User, Wallet } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { ModeSwitch } from "@/components/mode-switch"
import { DashboardMenu } from "@/components/dashboard-menu"
import { AlertsToggle } from "@/components/alerts-toggle"
import {
  ORDER_SELECT, availableCount, deliveryLabel, expiresIn, isExpired, isOpen, messageOf, orderRef, orderTotal, rupees, timeAgo,
  type StoreOrder,
} from "@/lib/orders"
import { cn } from "@/lib/utils"

interface ShopRow {
  id: string
  name: string
  accepting_orders: boolean
}

function isToday(iso: string | null) {
  if (!iso) return false
  const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  return fmt(new Date(iso)) === fmt(new Date())
}

export function StoreDashboard() {
  const { userId, homes } = useHome()
  const [shop, setShop] = useState<ShopRow | null>(null)
  const [orders, setOrders] = useState<StoreOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [toggling, setToggling] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    const supabase = createClient()
    const { data: s, error: e1 } = await supabase
      .from("stores").select("id, name, accepting_orders").eq("owner_id", userId).maybeSingle()
    if (e1) setError(messageOf(e1, "Could not load your store"))
    setShop((s as ShopRow | null) ?? null)
    if (s) {
      const { data, error: e2 } = await supabase
        .from("store_orders").select(ORDER_SELECT).eq("store_id", s.id).order("sent_at", { ascending: false }).limit(100)
      if (e2) setError(messageOf(e2, "Could not load orders"))
      setOrders((data ?? []) as unknown as StoreOrder[])
    }
    setLoading(false)
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  // New requests and family decisions show up without refreshing.
  useEffect(() => {
    if (!shop) return
    const supabase = createClient()
    const channel = supabase
      .channel(`store-${shop.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "store_orders", filter: `store_id=eq.${shop.id}` }, () => void load())
      .subscribe()
    const onFocus = () => void load()
    window.addEventListener("focus", onFocus)
    return () => {
      window.removeEventListener("focus", onFocus)
      void supabase.removeChannel(channel)
    }
  }, [shop, load])

  const toggleOpen = async (open: boolean) => {
    if (!shop) return
    setError(null)
    setToggling(true)
    setShop({ ...shop, accepting_orders: open })
    const { error } = await createClient().from("stores").update({ accepting_orders: open }).eq("id", shop.id)
    if (error) {
      setShop({ ...shop })
      setError(messageOf(error, "Could not update. Please try again."))
    }
    setToggling(false)
  }

  const groups = useMemo(() => {
    const fresh = orders.filter((o) => o.status === "sent" && !isExpired(o))
    const waiting = orders.filter((o) => o.status === "quoted" && !isExpired(o))
    const deliver = orders.filter((o) => o.status === "accepted" && o.delivery_status !== "delivered")
    const payment = orders.filter(
      (o) => !o.payment_confirmed_at && ((o.status === "accepted" && o.delivery_status === "delivered") || o.status === "completed"),
    )
    const done = orders
      .filter((o) => !isOpen(o) && !deliver.includes(o) && !payment.includes(o))
      .slice(0, 15)
    const acceptedToday = orders.filter((o) => (o.status === "accepted" || o.status === "completed") && isToday(o.accepted_at))
    return {
      fresh, waiting, deliver, payment, done,
      todayCount: acceptedToday.length,
      todayValue: acceptedToday.reduce((sum, o) => sum + orderTotal(o), 0),
    }
  }, [orders])

  const Row = ({ o }: { o: StoreOrder }) => {
    const lines = o.store_order_lines.length
    const sub =
      o.status === "sent" ? `${lines} item${lines === 1 ? "" : "s"} · ${expiresIn(o.expires_at)}`
      : o.status === "quoted" ? `${availableCount(o)} of ${lines} items · ${rupees(orderTotal(o))} · ${expiresIn(o.expires_at)}`
      : o.status === "accepted" || o.status === "completed"
        ? `${rupees(orderTotal(o))} · ${deliveryLabel(o)}${o.paid_at ? ` · paid by ${o.paid_method === "upi" ? "UPI" : "cash"}` : ""}${o.payment_confirmed_at ? " ✓" : ""}${o.status === "accepted" && !o.delivery_status && o.delivery_eta ? ` · ${o.delivery_eta}` : ""}`
      : isExpired(o) ? "Expired — the family didn't decide in time"
      : o.close_reason ?? o.status
    return (
      <li>
        <Link href={`/store/orders/${o.id}`} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3 shadow-sm transition-colors hover:bg-accent">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Request #{orderRef(o.id)}
              <span className="ml-2 text-xs font-normal text-muted-foreground">{timeAgo(o.sent_at)}</span>
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      </li>
    )
  }

  const Section = ({ title, icon: Icon, list, empty }: { title: string; icon: typeof Inbox; list: StoreOrder[]; empty?: string }) =>
    list.length === 0 && !empty ? null : (
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Icon className="h-4 w-4 text-primary" /> {title}
          {list.length > 0 && <span className="rounded-full bg-primary/10 px-2 text-xs text-primary">{list.length}</span>}
        </h2>
        {list.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="flex flex-col gap-2">{list.map((o) => <Row key={o.id} o={o} />)}</ul>
        )}
      </section>
    )

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto max-w-lg px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Image src="/icon-512.png" alt="OneCart360" width={38} height={38} className="h-9 w-9 shrink-0 rounded-xl" />
              <div className="min-w-0">
                <p className="text-xs font-medium leading-none text-muted-foreground">My store</p>
                <h1 className="truncate text-lg font-bold leading-tight">{shop?.name ?? "…"}</h1>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button asChild variant="outline" size="sm" className="h-9 w-9 p-0" aria-label="Store details">
                <Link href="/store/settings"><Settings className="h-4 w-4" /></Link>
              </Button>
              {homes.length > 0 ? (
                <DashboardMenu />
              ) : (
                <Button asChild variant="outline" size="sm" className="h-9 w-9 p-0" aria-label="Profile and log out">
                  <Link href="/profile"><User className="h-4 w-4" /></Link>
                </Button>
              )}
            </div>
          </div>
          <ModeSwitch active="store" className="mt-3" />
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-5 px-4 pt-4">
        {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        {shop && (
          <Card className={cn("flex-row items-center gap-3 p-4", !shop.accepting_orders && "border-amber-300 bg-amber-50")}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{shop.accepting_orders ? "Open for orders" : "Closed today"}</p>
              <p className="text-xs text-muted-foreground">
                {shop.accepting_orders ? "Families near you can send you their list." : "Families can see your store but can't send new requests."}
              </p>
            </div>
            <Switch checked={shop.accepting_orders} onCheckedChange={toggleOpen} disabled={toggling} aria-label="Open for orders" />
          </Card>
        )}

        <Button asChild className="h-12 text-base font-semibold">
          <Link href="/store/scan"><QrCode className="mr-2 h-5 w-5" /> Scan a customer's cart</Link>
        </Button>

        <AlertsToggle who="store" />

        {loading ? (
          <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "New requests", value: String(groups.fresh.length) },
                { label: "Approved today", value: String(groups.todayCount) },
                { label: "Today's orders", value: rupees(groups.todayValue) },
              ].map((t) => (
                <div key={t.label} className="rounded-xl border border-border/60 bg-card p-3 text-center shadow-sm">
                  <p className="text-lg font-bold">{t.value}</p>
                  <p className="text-[11px] text-muted-foreground">{t.label}</p>
                </div>
              ))}
            </div>

            <Section title="New requests" icon={Inbox} list={groups.fresh} empty="No new requests. They appear here as soon as a family sends their list." />
            <Section title="Waiting for the family" icon={Clock} list={groups.waiting} />
            <Section title="Approved — to deliver" icon={Truck} list={groups.deliver} />
            <Section title="Delivered — confirm payment" icon={Wallet} list={groups.payment} />
            <Section title="Closed" icon={PackageCheck} list={groups.done} />

            <p className="text-center text-xs text-muted-foreground">
              Families see only the items until they approve your reply — then you get their address and phone.
            </p>
          </>
        )}
      </div>
    </main>
  )
}
