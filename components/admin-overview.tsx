"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { friendlyError } from "@/lib/offline"
import { cn } from "@/lib/utils"

type N = number
interface Overview {
  users: { total: N; store_owners: N; new_today: N; new_7d: N; new_30d: N; deleting: N }
  logins: { today: N; d7: N; d30: N; all: N; since: string | null; last_seen_7d: N }
  active: { today: N; d7: N; d30: N; since: string | null }
  homes: { total: N; new_7d: N; deleted: N; members: N; invited: N; active_7d: N; suggest_yes: N; suggest_no: N }
  items: { total: N; own: N; in_cart: N; brand_choices: N }
  shopping: { purchases_month: N; spent_month: N; scans_month: N }
  stores: { approved: N; pending: N; leads_new: N; requests_7d: N; approved_30d: N; completed_30d: N; payments_to_check: N }
  products: { active: N; brands: N; brands_pending: N; suggest_ready: N; suggest_review: N }
  daily: { day: string; signups: N; logins: N; active: N }[]
}

const num = (n: number) => Number(n).toLocaleString("en-IN")
const rupees = (n: number) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })

function Stat({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-0.5 rounded-xl border bg-card p-3", alert && "border-amber-300 bg-amber-50")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </section>
  )
}

const SERIES = [
  { key: "active", label: "Opened the app", color: "bg-primary" },
  { key: "logins", label: "Logins", color: "bg-sky-500" },
  { key: "signups", label: "Sign-ups", color: "bg-amber-500" },
] as const

function Daily({ rows }: { rows: Overview["daily"] }) {
  const [series, setSeries] = useState<(typeof SERIES)[number]["key"]>("active")
  const s = SERIES.find((x) => x.key === series)!
  const max = Math.max(1, ...rows.map((r) => r[series]))
  const total = rows.reduce((a, r) => a + r[series], 0)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Last 14 days</h2>
        <p className="text-xs text-muted-foreground">
          {s.label}: {num(total)} in total
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SERIES.map((x) => (
          <Button key={x.key} size="sm" variant={series === x.key ? "default" : "outline"} onClick={() => setSeries(x.key)}>
            {x.label}
          </Button>
        ))}
      </div>
      <div className="rounded-xl border bg-card p-3">
        <div className="flex h-32 items-end gap-1" role="img" aria-label={`${s.label} per day, last 14 days`}>
          {rows.map((r) => (
            <div key={r.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${shortDate(r.day)}: ${r[series]}`}>
              {r[series] > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{r[series]}</span>}
              <div className={cn("w-full rounded-t", s.color)} style={{ height: `${(r[series] / max) * 100}%`, minHeight: r[series] > 0 ? 3 : 1, opacity: r[series] > 0 ? 1 : 0.2 }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          <span>{rows[0] && shortDate(rows[0].day)}</span>
          <span>Today</span>
        </div>
      </div>
    </section>
  )
}

/** Admin › Overview: how OneCart360 is being used, at a glance. */
export function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    const { data, error } = await createClient().rpc("admin_overview")
    setBusy(false)
    if (error) return setError(friendlyError(error, "Could not load the overview"))
    setError(null)
    setData(data as Overview)
    setLoadedAt(new Date())
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (error) return <p className="rounded-xl bg-muted px-3 py-2 text-sm">{error}</p>
  if (!data) return <div className="h-64 animate-pulse rounded-xl bg-muted" />

  const { users, logins, active, homes, items, shopping, stores, products } = data
  const trackingSince = (iso: string | null) => (iso ? `Counted since ${shortDate(iso)}.` : "Counting starts now.")
  const toDo = [
    stores.payments_to_check > 0 && `${stores.payments_to_check} payment${stores.payments_to_check === 1 ? "" : "s"} to check (Stores)`,
    stores.pending > 0 && `${stores.pending} store${stores.pending === 1 ? "" : "s"} waiting for approval (Stores)`,
    products.suggest_ready > 0 && `${products.suggest_ready} new product${products.suggest_ready === 1 ? "" : "s"} ready to approve (Suggested)`,
    products.suggest_review > 0 && `${products.suggest_review} suggestion${products.suggest_review === 1 ? "" : "s"} to review (Suggested)`,
    stores.leads_new > 0 && `${stores.leads_new} new shop${stores.leads_new === 1 ? "" : "s"} suggested by families (Stores)`,
  ].filter(Boolean) as string[]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {loadedAt ? `Updated ${loadedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : ""}
        </p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
          <RefreshCw className={cn("mr-1 h-4 w-4", busy && "animate-spin")} /> Refresh
        </Button>
      </div>

      <section className={cn("rounded-xl border p-3", toDo.length ? "border-amber-300 bg-amber-50" : "bg-card")}>
        <h2 className="text-base font-semibold">Needs you</h2>
        {toDo.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing waiting.</p>
        ) : (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {toDo.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </section>

      <Section title="People">
        <Stat label="Signed up" value={num(users.total)} sub={`${num(users.new_7d)} this week · ${num(users.new_today)} today`} />
        <Stat label="New in 30 days" value={num(users.new_30d)} />
        <Stat label="Store owners" value={num(users.store_owners)} />
        {users.deleting > 0 && <Stat label="Deleting their account" value={num(users.deleting)} sub="Within the 30 days to restore" />}
      </Section>

      <Section title="Logins and use" note={`${trackingSince(logins.since)} "Opened the app" counts each person once a day. ${trackingSince(active.since)}`}>
        <Stat label="Logins today" value={num(logins.today)} sub={`${num(logins.d7)} this week · ${num(logins.d30)} in 30 days`} />
        <Stat label="Logins in all" value={num(logins.all)} />
        <Stat label="Logged in this week" value={num(logins.last_seen_7d)} sub="People whose last login was in the last 7 days" />
        <Stat label="Opened the app today" value={num(active.today)} sub="People" />
        <Stat label="Opened the app this week" value={num(active.d7)} sub={`${num(active.d30)} in 30 days`} />
      </Section>

      <Daily rows={data.daily} />

      <Section title="Homes">
        <Stat label="Homes" value={num(homes.total)} sub={`${num(homes.new_7d)} new this week`} />
        <Stat label="Active this week" value={num(homes.active_7d)} sub="Homes with any change" />
        <Stat label="Family members" value={num(homes.members)} sub={`${num(homes.invited)} invited, not joined yet`} />
        <Stat label="Share new item names" value={num(homes.suggest_yes)} sub={`${num(homes.suggest_no)} said no · the rest not asked yet`} />
        {homes.deleted > 0 && <Stat label="Deleted homes" value={num(homes.deleted)} sub="Within the 30 days to restore" />}
      </Section>

      <Section title="Items and shopping" note="Shopping is for this month.">
        <Stat label="Items in homes" value={num(items.total)} sub={`${num(items.own)} are families' own items`} />
        <Stat label="In carts now" value={num(items.in_cart)} />
        <Stat label="Items with a brand chosen" value={num(items.brand_choices)} />
        <Stat label="Shopping trips recorded" value={num(shopping.purchases_month)} sub={`${rupees(shopping.spent_month)} spent`} />
        <Stat label="Bill scans" value={num(shopping.scans_month)} />
      </Section>

      <Section title="Stores">
        <Stat label="Approved stores" value={num(stores.approved)} sub={stores.pending ? `${num(stores.pending)} waiting` : undefined} alert={stores.pending > 0} />
        <Stat label="Lists sent to stores" value={num(stores.requests_7d)} sub="This week" />
        <Stat label="Orders approved" value={num(stores.approved_30d)} sub={`${num(stores.completed_30d)} received · 30 days`} />
        <Stat label="Payments to check" value={num(stores.payments_to_check)} alert={stores.payments_to_check > 0} />
      </Section>

      <Section title="Products">
        <Stat label="OneCart products" value={num(products.active)} />
        <Stat label="Brands" value={num(products.brands)} sub={products.brands_pending ? `${num(products.brands_pending)} typed by families, not approved` : undefined} />
        <Stat label="New products ready" value={num(products.suggest_ready)} alert={products.suggest_ready > 0} />
      </Section>
    </div>
  )
}
