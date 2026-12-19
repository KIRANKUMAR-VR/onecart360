"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowLeft, CalendarClock, Camera, Loader2, Plus, Search, Trash2, X } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"
import { ItemThumb } from "@/components/item-thumb"
import { createClient } from "@/lib/supabase/client"
import { UNITS, formatQuantity, stepFor, todayIST } from "@/lib/catalogue"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"
import { noteOwnItemAdded } from "@/lib/suggest"

interface ProductHit {
  id: string
  item_name: string
  category: string
  unit: string
  image_url?: string | null
}

/** One thing bought. Items at home and OneCart picks keep their own unit. */
interface Line {
  key: string
  kind: "item" | "product" | "custom"
  id?: string
  name: string
  quantity: string
  unit: string
  expiry: string
  showExpiry: boolean
  /** Text as printed on a scanned bill, remembered as a match when saved. */
  billText?: string
  /** The name read from the bill, used if the family says it's a new item. */
  scanName?: string
  /** A scanned line the family should check before saving. */
  unsure?: boolean
}

interface ScannedLine {
  billText: string
  name: string
  readName: string
  quantity: number
  unit: string
  price: number | null
  itemId: string | null
  sure: boolean
}

// Phone photos are large: shrink to at most 1600px on the long side as JPEG.
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("That file isn't a photo we can read."))
      el.src = url
    })
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL("image/jpeg", 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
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
  const photoInput = useRef<HTMLInputElement>(null)
  const [scanning, setScanning] = useState(false)
  const [scanInfo, setScanInfo] = useState<{ shop: string | null; count: number; unsure: number; scansLeft: number | null } | null>(null)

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

  const scanBill = async (file: File | undefined) => {
    if (!file || !currentHome) return
    setError(null)
    if (!isOnline) return setError("You're offline. Scanning a bill needs a connection.")
    setScanning(true)
    try {
      const image = await shrinkPhoto(file)
      const res = await fetch("/api/bill-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeId: currentHome.id, image }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        error?: string; shop?: string | null; date?: string | null; total?: number | null; lines?: ScannedLine[]; scansLeft?: number | null
      }
      if (!res.ok || !Array.isArray(body.lines)) throw new Error(body.error ?? "Couldn't read the bill. Try again.")
      const byId = new Map(items.map((i) => [i.id, i]))
      const scanned: Line[] = body.lines.map((l) => {
        const item = l.itemId ? byId.get(l.itemId) : undefined
        return {
          key: newKey(),
          kind: item ? "item" : "custom",
          id: item?.id,
          name: item ? item.name : l.name,
          quantity: formatQuantity(l.quantity),
          unit: item ? item.unit : l.unit,
          expiry: "",
          showExpiry: false,
          billText: l.billText || undefined,
          scanName: l.readName || l.name,
          unsure: !l.sure,
        }
      })
      setLines((prev) => [...prev, ...scanned])
      if (body.date && body.date <= todayIST()) setDate(body.date)
      if (body.total != null && !total.trim()) setTotal(String(body.total))
      setScanInfo({ shop: body.shop ?? null, count: scanned.length, unsure: scanned.filter((l) => l.unsure).length, scansLeft: body.scansLeft ?? null })
    } catch (err) {
      setError(messageOf(err, "Couldn't read the bill. Try again."))
    } finally {
      setScanning(false)
      if (photoInput.current) photoInput.current.value = ""
    }
  }

  // Change what a scanned line is: one of the home's items, or a new item.
  const rematch = (l: Line, value: string) => {
    if (value === "__new") {
      update(l.key, { kind: "custom", id: undefined, name: l.scanName ?? l.name, unsure: false })
      return
    }
    const item = items.find((i) => i.id === value)
    if (item) update(l.key, { kind: "item", id: item.id, name: item.name, unit: item.unit, unsure: false })
  }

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
      if (lines.some((l) => l.kind !== "item" && l.kind !== "product")) noteOwnItemAdded()
      // Remember confirmed matches so the next bill from this shop matches by itself.
      const learnt = lines.filter((l) => l.billText && l.kind === "item" && l.id).map((l) => ({ text: l.billText, item_id: l.id }))
      if (learnt.length > 0) {
        await createClient().rpc("remember_bill_aliases", { p_home_id: currentHome.id, p_pairs: learnt }).then(() => undefined, () => undefined)
      }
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
            <p className="truncate text-xs text-muted-foreground">Scan the bill, or add what you bought</p>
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

        {/* Scan a bill */}
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3">
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void scanBill(e.target.files?.[0])}
          />
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Have the bill?</p>
              <p className="text-xs text-muted-foreground">Take a photo and we&apos;ll fill this in. You check it before saving.</p>
            </div>
            <Button onClick={() => photoInput.current?.click()} disabled={scanning} className="shrink-0">
              {scanning ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Camera className="mr-1.5 h-4 w-4" />}
              {scanning ? "Reading…" : "Scan bill"}
            </Button>
          </div>
          {scanning && <p className="mt-2 text-xs text-muted-foreground">Reading your bill. This takes a few seconds.</p>}
          {scanInfo && !scanning && (
            <p className="mt-2 text-xs text-muted-foreground">
              Read {scanInfo.count} item{scanInfo.count === 1 ? "" : "s"}{scanInfo.shop ? ` from ${scanInfo.shop}` : ""}.{" "}
              {scanInfo.unsure > 0 ? `Check the ${scanInfo.unsure} highlighted, then save.` : "Check the quantities, then save."}
              {scanInfo.scansLeft != null && ` ${scanInfo.scansLeft} scans left this month.`}
            </p>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">The photo is read by AI and not kept.</p>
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
                  <span className="flex min-w-0 items-center gap-2">
                    <ItemThumb productId={i.productId} name={i.name} category={i.category} className="h-8 w-8" />
                    <span className="min-w-0 truncate font-medium">{i.name}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatQuantity(i.quantity)} {i.unit} left</span>
                </button>
              ))}
              {productHits.length > 0 && <p className="bg-muted/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From OneCart picks</p>}
              {productHits.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addLine({ kind: "product", id: p.id, name: p.item_name, quantity: p.unit === "g" || p.unit === "ml" ? "500" : "1", unit: p.unit })}
                  className="flex w-full items-center justify-between gap-2 border-b border-border/50 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-accent"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ItemThumb productId={p.id} imageUrl={p.image_url} name={p.item_name} category={p.category} className="h-8 w-8" />
                    <span className="min-w-0 truncate">{p.item_name}</span>
                  </span>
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
              <li key={l.key} className={cn("rounded-xl border bg-card p-3 shadow-sm", l.unsure ? "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20" : "border-border/60")}>
                <div className="flex items-center gap-2">
                  <ItemThumb
                    productId={l.kind === "product" ? l.id : l.kind === "item" ? items.find((i) => i.id === l.id)?.productId : undefined}
                    name={l.name}
                    category={l.kind === "item" ? items.find((i) => i.id === l.id)?.category : undefined}
                    className="h-9 w-9"
                  />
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
                {l.billText && (
                  <div className="mt-2">
                    <p className={cn("flex items-center gap-1 text-xs", l.unsure ? "text-amber-900 dark:text-amber-200" : "text-muted-foreground")}>
                      {l.unsure && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                      {l.unsure ? "Check this. " : ""}On the bill: “{l.billText}”
                    </p>
                    <div className="mt-1.5">
                      <Label className="text-xs">This is</Label>
                      <Select value={l.kind === "item" && l.id ? l.id : "__new"} onValueChange={(v) => rematch(l, v)}>
                        <SelectTrigger className="mt-1 h-9 w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__new">A new item: {l.scanName ?? l.name}</SelectItem>
                          {items.map((i) => (
                            <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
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
