"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, Plus, Receipt } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { formatQuantity } from "@/lib/catalogue"
import { friendlyError } from "@/lib/offline"

interface Line {
  name: string
  quantity: number | string
  unit: string
}

interface Purchase {
  id: string
  total: number | string | null
  entered_by: string | null
  purchased_on: string
  created_at: string
  purchase_lines: Line[]
}

const PAGE = 30

const rupees = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

// Shopping date (YYYY-MM-DD) → month key.
function monthKey(day: string) {
  return day.slice(0, 7)
}

function localDate(day: string) {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d)
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
}

export default function PurchasesPage() {
  const { currentHome, userId } = useHome()
  const homeId = currentHome?.id ?? null
  const [rows, setRows] = useState<Purchase[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [recorded, setRecorded] = useState(false)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("recorded") === "1") {
      setRecorded(true)
      window.history.replaceState(null, "", "/purchases")
      const t = setTimeout(() => setRecorded(false), 4000)
      return () => clearTimeout(t)
    }
  }, [])

  const load = useCallback(async (offset = 0) => {
    if (!homeId) {
      setRows([])
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      setError(null)
      const supabase = createClient()
      let q = supabase
        .from("purchases")
        .select("id, total, entered_by, purchased_on, created_at, purchase_lines(name, quantity, unit)")
        .eq("home_id", homeId)
        .order("purchased_on", { ascending: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE - 1)
      const [res, mem] = await Promise.all([
        q,
        offset ? Promise.resolve(null) : supabase.from("home_members").select("user_id, name").eq("home_id", homeId),
      ])
      if (res.error) throw res.error
      const data = (res.data ?? []) as Purchase[]
      setRows((prev) => (offset ? [...prev, ...data] : data))
      setMore(data.length === PAGE)
      if (mem && !mem.error) {
        setNames(new Map(((mem.data ?? []) as { user_id: string | null; name: string }[])
          .flatMap((m) => (m.user_id ? [[m.user_id, m.name] as const] : []))))
      }
    } catch (err) {
      setError(friendlyError(err, "Could not load purchases"))
    } finally {
      setLoading(false)
    }
  }, [homeId])

  useEffect(() => {
    void load()
  }, [load])

  const who = (id: string | null) => (id === userId ? "You" : (id && names.get(id)) || "A family member")

  // Group by month, with the month's spend (only purchases where a total was entered).
  const months: { key: string; items: Purchase[]; spent: number; withTotal: number }[] = []
  for (const p of rows) {
    const key = monthKey(p.purchased_on)
    let m = months[months.length - 1]
    if (!m || m.key !== key) {
      m = { key, items: [], spent: 0, withTotal: 0 }
      months.push(m)
    }
    m.items.push(p)
    if (p.total != null && p.total !== "") {
      m.spent += Number(p.total)
      m.withTotal += 1
    }
  }

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight">Purchase history</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
          <Button asChild size="sm" className="h-9 shrink-0">
            <Link href="/purchases/new"><Plus className="mr-1 h-4 w-4" /> Record shopping</Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-lg px-4 pt-4">
        {recorded && (
          <p className="mb-3 flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
            <Check className="h-4 w-4" /> Shopping saved — stock updated
          </p>
        )}
        {error && <p className="mb-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        {loading && rows.length === 0 ? (
          <div className="flex flex-col gap-2">
            {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
              <Receipt className="h-8 w-8 text-primary/60" />
            </div>
            <p className="font-semibold">No purchases yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              When anyone ticks items in the cart and taps “Mark bought”, or records shopping done without the cart, it shows up here.
            </p>
            <div className="flex gap-2">
              <Button asChild variant="outline"><Link href="/cart">Go to cart</Link></Button>
              <Button asChild><Link href="/purchases/new">Record shopping</Link></Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {months.map((m) => (
              <section key={m.key}>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold">{monthLabel(m.key)}</h2>
                  <p className="text-xs text-muted-foreground">
                    {m.items.length} shopping trip{m.items.length === 1 ? "" : "s"}
                    {m.withTotal > 0 && <> · <span className="font-semibold text-foreground">{rupees(m.spent)}</span> spent</>}
                  </p>
                </div>
                <ul className="flex flex-col gap-2">
                  {m.items.map((p) => {
                    const lines = p.purchase_lines ?? []
                    const expanded = open.has(p.id)
                    const shown = expanded ? lines : lines.slice(0, 4)
                    const d = localDate(p.purchased_on)
                    const sameDay = p.created_at.slice(0, 10) === p.purchased_on
                    return (
                      <li key={p.id} className="rounded-xl border border-border/60 bg-card p-3 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">
                              {d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                              {sameDay && (
                                <span className="font-normal text-muted-foreground"> · {new Date(p.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {who(p.entered_by)} bought {lines.length} item{lines.length === 1 ? "" : "s"}
                            </p>
                          </div>
                          <p className="shrink-0 text-sm font-semibold">
                            {p.total != null && p.total !== "" ? rupees(Number(p.total)) : <span className="text-xs font-normal text-muted-foreground">No total</span>}
                          </p>
                        </div>
                        <ul className="mt-2 flex flex-col gap-1 border-t border-border/50 pt-2 text-sm">
                          {shown.map((l, i) => (
                            <li key={i} className="flex justify-between gap-3">
                              <span className="min-w-0 truncate">{l.name}</span>
                              <span className="shrink-0 text-muted-foreground">{formatQuantity(Number(l.quantity))} {l.unit}</span>
                            </li>
                          ))}
                        </ul>
                        {lines.length > 4 && (
                          <button className="mt-1 text-xs font-medium text-primary" onClick={() => toggle(p.id)}>
                            {expanded ? "Show less" : `Show all ${lines.length}`}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
            {more && (
              <Button variant="outline" onClick={() => load(rows.length)} disabled={loading}>
                {loading ? "Loading…" : "Show older"}
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
