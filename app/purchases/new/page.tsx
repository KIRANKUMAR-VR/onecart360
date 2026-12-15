"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, CalendarClock, Plus, Search, Trash2, X } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"
import { createClient } from "@/lib/supabase/client"
import { UNITS, formatQuantity, stepFor, todayIST } from "@/lib/catalogue"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"

interface ProductHit {
  id: string
  item_name: string
  category: string
  unit: string
}

/** One thing bought. Items at home and ready-made list products keep their own unit. */
interface Line {
  key: string
  kind: "item" | "product" | "custom"
  id?: string
  name: string
  quantity: string
  unit: string
  expiry: string
  showExpiry: boolean
}

const newKey = () => Math.random().toString(36).slice(2)

function messageOf(err: unknown, fallback: string) {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  return err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) || fallback : fallback
}

export default function RecordShoppingPage() {
  const router = useRouter()
  const { currentHome } = useHome()
  const { items, cartByItem, isOnline, refresh } = useItems()

  const [date, setDate] = useState(todayIST())
  const [lines, setLines] = useState<Line[]>([])
  const [total, setTotal] = useState("")
  const [text, setText] = useState("")
  const [hits, setHits] = useState<ProductHit[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqId = useRef(0)

  const q = text.trim().toLowerCase()
  const homeHits = useMemo(
    () => (q.length < 1 ? [] : items.filter((i) => i.name.toLowerCase().includes(q)).slice(0, 5)),
    [items, q],
  )

  useEffect(() => {
    if (q.length < 2) {
      setHits([])
      return
    }
    const id = ++reqId.current
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products/search?query=${encodeURIComponent(q)}`)
        const data = res.ok ? ((await res.json()) as ProductHit[]) : []
        if (id === reqId.current) setHits(Array.isArray(data) ? data : [])
      } catch {
        if (id === reqId.current) setHits([])
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  const homeProductIds = new Set(items.flatMap((i) => (i.productId ? [i.productId] : [])))
  const productHits = hits.filter((h) => !homeProductIds.has(h.id)).slice(0, 6)

  const addLine = (line: Omit<Line, "key" | "expiry" | "showExpiry">) => {
    setLines((prev) => [...prev, { ...line, key: newKey(), expiry: "", showExpiry: false }])
    setText("")
    setHits([])
    setError(null)
  }

  const update = (key: string, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  const save = async () => {
    setError(null)
    if (!currentHome) return setError("Choose a home first.")
    if (!isOnline) return setError("You're offline. Recording shopping needs a connection — try again when you're back online.")
    if (lines.length === 0) return setError("Add at least one item you bought.")
    if (!date || date > todayIST()) return setError("Choose the day you went shopping (not a future date).")
    for (const l of lines) {
      if (!(Number(l.quantity) > 0)) return setError(`Enter how much ${l.name} you bought.`)
    }
    let t: number | null = null
    if (total.trim()) {
      t = Number(total)
      if (!(t >= 0)) return setError("Enter the total as a number, or leave it empty.")
    }
    try {
      setSaving(true)
      const { error } = await createClient().rpc("record_purchase", {
        p_home_id: currentHome.id,
        p_lines: lines.map((l) => ({
          ...(l.kind === "item" ? { item_id: l.id } : l.kind === "product" ? { product_id: l.id } : { name: l.name }),
          quantity: Number(l.quantity),
          unit: l.unit,
          ...(l.expiry ? { expiry_date: l.expiry } : {}),
        })),
        p_purchased_on: date,
        p_total: t,
      })
      if (error) throw error
      await refresh()
      router.push("/purchases?recorded=1")
    } catch (err) {
      setError(messageOf(err, "Could not save. Please try again."))
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-background pb-28">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to purchase history">
            <Link href="/purchases"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Record shopping</h1>
            <p className="truncate text-xs text-muted-foreground">Bought something that wasn&apos;t in the cart</p>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        <div className="flex items-end gap-3">
          <div>
            <Label htmlFor="rs-date" className="text-xs">Shopping date</Label>
            <Input id="rs-date" type="date" max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-44" />
          </div>
          <p className="pb-2 text-xs text-muted-foreground">Stock goes up, and it shows in purchase history.</p>
        </div>

        {/* Find what was bought */}
        <div className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
          <Label htmlFor="rs-search" className="text-sm font-semibold">What did you buy?</Label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="rs-search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search items, e.g. atta, milk" className="h-10 pl-9 pr-9" autoComplete="off" />
            {text && (
              <button onClick={() => setText("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label="Clear">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {q.length > 0 && (
            <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-border/70">
              {homeHits.length > 0 && <p className="bg-muted/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">At home</p>}
              {homeHits.map((i) => (
                <button
                  key={i.id}
                  onClick={() => {
                    const cartLine = cartByItem.get(i.id)
                    const qty = cartLine ? cartLine.quantity : i.targetLevel != null && i.targetLevel > i.quantity ? i.targetLevel - i.quantity : stepFor(i.unit)
                    addLine({ kind: "item", id: i.id, name: i.name, quantity: formatQuantity(qty), unit: i.unit })
                  }}
                  className="flex w-full items-center justify-between gap-2 border-b border-border/50 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-accent"
                >
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatQuantity(i.quantity)} {i.unit} left</span>
                </button>
              ))}
              {productHits.length > 0 && <p className="bg-muted/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From the ready-made list</p>}
              {productHits.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addLine({ kind: "product", id: p.id, name: p.item_name, quantity: p.unit === "g" || p.unit === "ml" ? "500" : "1", unit: p.unit })}
                  className="flex w-full items-center justify-between gap-2 border-b border-border/50 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-accent"
                >
                  <span className="min-w-0 truncate">{p.item_name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{p.category}</span>
                </button>
              ))}
              <button
                onClick={() => addLine({ kind: "custom", name: text.trim(), quantity: "1", unit: "pcs" })}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-primary hover:bg-accent"
              >
                <Plus className="h-4 w-4" /> Add “{text.trim()}” as a new item
              </button>
            </div>
          )}
        </div>

        {/* What was bought */}
        {lines.length > 0 && (
          <ul className="flex flex-col gap-2">
            {lines.map((l) => (
              <li key={l.key} className="rounded-xl border border-border/60 bg-card p-3 shadow-sm">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold">{l.name}</p>
                  {l.kind === "custom" && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">New item</span>}
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.name}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="mt-2 flex items-end gap-2">
                  <div className="w-24">
                    <Label htmlFor={`q-${l.key}`} className="text-xs">Quantity</Label>
                    <Input id={`q-${l.key}`} inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} className="mt-1 h-9" />
                  </div>
                  <div className="w-28">
                    <Label className="text-xs">Unit</Label>
                    {l.kind === "custom" ? (
                      <Select value={l.unit} onValueChange={(v) => update(l.key, { unit: v })}>
                        <SelectTrigger className="mt-1 h-9 w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
                      </Select>
                    ) : (
                      <div className="mt-1 flex h-9 items-center rounded-md border border-input bg-muted/40 px-3 text-sm">{l.unit}</div>
                    )}
                  </div>
                  {!l.showExpiry ? (
                    <Button variant="ghost" size="sm" className="h-9 px-2 text-xs" onClick={() => update(l.key, { showExpiry: true })}>
                      <CalendarClock className="mr-1 h-3.5 w-3.5" /> Expiry
                    </Button>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`e-${l.key}`} className="text-xs">Expires on</Label>
                      <Input id={`e-${l.key}`} type="date" value={l.expiry} onChange={(e) => update(l.key, { expiry: e.target.value })} className="mt-1 h-9" />
                    </div>
                  )}
                </div>
                {l.kind === "item" && cartByItem.has(l.id ?? "") && (
                  <p className="mt-2 text-xs text-muted-foreground">On the cart — it will be taken off (or reduced if you bought less).</p>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-3">
          <Label htmlFor="rs-total" className="text-sm">Total paid (optional)</Label>
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-muted-foreground">₹</span>
            <Input id="rs-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0" className="h-9 w-28 text-right" />
          </div>
        </div>

        {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-lg">
          <Button className={cn("h-12 w-full text-base font-semibold")} disabled={saving || lines.length === 0} onClick={save}>
            {saving ? "Saving…" : lines.length === 0 ? "Add what you bought" : `Save ${lines.length} item${lines.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </main>
  )
}
