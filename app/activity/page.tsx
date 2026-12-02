"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft, Check, Crown, History, Minus, PackagePlus, PackageX, Pencil, Plus, ShoppingCart, UserPlus, X,
} from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { formatQuantity } from "@/lib/catalogue"

interface Row {
  id: number
  user_id: string | null
  action: string
  details: Record<string, unknown> | null
  created_at: string
}

const PAGE = 50

function n(v: unknown): string {
  const x = Number(v)
  return Number.isFinite(x) ? formatQuantity(Math.abs(x)) : ""
}

function describe(r: Row): { icon: typeof Plus; text: string; tone: string } {
  const d = r.details ?? {}
  const name = typeof d.name === "string" ? d.name : "an item"
  const unit = typeof d.unit === "string" ? d.unit : ""
  switch (r.action) {
    case "item_added":
      return { icon: PackagePlus, text: `added ${name} to the home`, tone: "bg-emerald-50 text-emerald-700" }
    case "item_removed":
      return { icon: PackageX, text: `deleted ${name}`, tone: "bg-red-50 text-red-700" }
    case "quantity_changed": {
      const used = Number(d.delta) < 0
      return {
        icon: used ? Minus : Plus,
        text: `${used ? "used" : "added"} ${n(d.delta)} ${unit} of ${name} (now ${n(d.quantity)} ${unit})`,
        tone: used ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700",
      }
    }
    case "quantity_set":
      return { icon: Pencil, text: `changed ${name} from ${n(d.from)} to ${n(d.to)} ${unit}`, tone: "bg-sky-50 text-sky-700" }
    case "cart_added":
      return { icon: ShoppingCart, text: `put ${n(d.quantity)} ${unit} of ${name} in the cart`, tone: "bg-primary/10 text-primary" }
    case "cart_removed":
      return { icon: X, text: `took ${name} out of the cart`, tone: "bg-muted text-muted-foreground" }
    case "cart_bought": {
      const names = Array.isArray(d.names) ? (d.names as string[]) : []
      const list = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`
      const total = d.total != null && d.total !== "" ? ` · ₹${n(d.total)}` : ""
      return { icon: Check, text: `bought ${list || "items"}${total}`, tone: "bg-emerald-50 text-emerald-700" }
    }
    case "purchase_recorded":
      return { icon: Check, text: `recorded a purchase of ${d.lines ?? "some"} items`, tone: "bg-emerald-50 text-emerald-700" }
    case "member_joined":
      return { icon: UserPlus, text: `joined the home`, tone: "bg-violet-50 text-violet-700" }
    case "owner_changed":
      return { icon: Crown, text: `made ${typeof d.to === "string" ? d.to : "someone"} the owner`, tone: "bg-amber-50 text-amber-700" }
    default:
      return { icon: History, text: r.action.replace(/_/g, " "), tone: "bg-muted text-muted-foreground" }
  }
}

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
}

export default function ActivityPage() {
  const { currentHome, userId } = useHome()
  const homeId = currentHome?.id ?? null
  const [rows, setRows] = useState<Row[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (before?: number) => {
    if (!homeId) {
      setRows([])
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      setError(null)
      const supabase = createClient()
      let query = supabase
        .from("activity_log")
        .select("id, user_id, action, details, created_at")
        .eq("home_id", homeId)
        .order("id", { ascending: false })
        .limit(PAGE)
      if (before) query = query.lt("id", before)
      const [act, mem] = await Promise.all([
        query,
        before ? Promise.resolve(null) : supabase.from("home_members").select("user_id, name").eq("home_id", homeId),
      ])
      if (act.error) throw act.error
      const data = (act.data ?? []) as Row[]
      setRows((prev) => (before ? [...prev, ...data] : data))
      setMore(data.length === PAGE)
      if (mem && !mem.error) {
        setNames(new Map(((mem.data ?? []) as { user_id: string | null; name: string }[])
          .flatMap((m) => (m.user_id ? [[m.user_id, m.name] as const] : []))))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activity")
    } finally {
      setLoading(false)
    }
  }, [homeId])

  useEffect(() => {
    void load()
  }, [load])

  const who = (r: Row) =>
    r.user_id === null ? "OneCart360" : r.user_id === userId ? "You" : names.get(r.user_id) ?? "A family member"

  // Group by day.
  const groups: { day: string; rows: Row[] }[] = []
  for (const r of rows) {
    const day = dayLabel(r.created_at)
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.rows.push(r)
    else groups.push({ day, rows: [r] })
  }

  return (
    <main className="min-h-screen pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Activity</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">Recent changes in {currentHome.name}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-lg px-4 pt-4">
        {error && <p className="mb-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        {loading && rows.length === 0 ? (
          <div className="flex flex-col gap-2">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
              <History className="h-8 w-8 text-primary/60" />
            </div>
            <p className="font-semibold">Nothing yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">When anyone in the home updates stock, the cart or buys things, it shows up here.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((g) => (
              <section key={g.day}>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.day}</h2>
                <ul className="flex flex-col gap-1.5">
                  {g.rows.map((r) => {
                    const info = describe(r)
                    return (
                      <li key={r.id} className="flex items-start gap-3 rounded-xl border border-border/50 bg-card px-3 py-2.5">
                        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${info.tone}`}>
                          <info.icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="leading-5"><span className="font-semibold">{who(r)}</span> {info.text}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {new Date(r.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
            {more && (
              <Button variant="outline" onClick={() => load(rows[rows.length - 1]?.id)} disabled={loading}>
                {loading ? "Loading…" : "Show older"}
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
