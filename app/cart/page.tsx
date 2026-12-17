"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft, Check, Copy, MessageCircle, Minus, Plus, Repeat, Search, ShoppingCart, Store, TriangleAlert, X,
} from "lucide-react"
import { statusOf, useItems, type CartLine } from "@/contexts/items-context"
import { ItemThumb } from "@/components/item-thumb"
import { ViewToggle } from "@/components/view-toggle"
import { useViewMode } from "@/lib/view-mode"
import { createClient } from "@/lib/supabase/client"
import { useHome } from "@/contexts/home-context"
import { useFeature } from "@/lib/features"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { UNITS, displayName, formatQuantity, stepFor } from "@/lib/catalogue"
import { cn } from "@/lib/utils"
import { friendlyError } from "@/lib/offline"

const SOURCE: Record<CartLine["source"], { label: string; className: string; icon: typeof Repeat }> = {
  low_stock: { label: "Low", className: "bg-amber-50 text-amber-800 border-amber-200", icon: TriangleAlert },
  recurring: { label: "Regular", className: "bg-sky-50 text-sky-700 border-sky-200", icon: Repeat },
  manual: { label: "Added", className: "bg-muted text-muted-foreground border-border", icon: Plus },
}

interface ProductHit {
  id: string
  item_name: string
  category: string
  unit: string
  image_url?: string | null
}

type Pick =
  | { kind: "item"; id: string; name: string; unit: string }
  | { kind: "product"; id: string; name: string; unit: string }
  | { kind: "custom"; name: string }

function round(n: number) {
  return Number(n.toFixed(3))
}

// ── Add to cart ────────────────────────────────────────────────────────────
function AddToCart() {
  const { items, addToCart, cartByItem } = useItems()
  const [text, setText] = useState("")
  const [hits, setHits] = useState<ProductHit[]>([])
  const [pick, setPick] = useState<Pick | null>(null)
  const [qty, setQty] = useState("1")
  const [unit, setUnit] = useState("pcs")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqId = useRef(0)

  const q = text.trim().toLowerCase()
  const homeHits = useMemo(
    () => (q.length < 1 || pick ? [] : items.filter((i) => i.name.toLowerCase().includes(q)).slice(0, 5)),
    [items, q, pick],
  )

  useEffect(() => {
    if (pick || q.length < 2) {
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
  }, [q, pick])

  // Catalogue products already in this home show under "At home" instead.
  const homeProductIds = new Set(items.flatMap((i) => (i.productId ? [i.productId] : [])))
  const productHits = hits.filter((h) => !homeProductIds.has(h.id)).slice(0, 6)

  const choose = (p: Pick, defaultQty: number, u: string) => {
    setPick(p)
    setText(p.name)
    setQty(formatQuantity(defaultQty))
    setUnit(u)
    setError(null)
  }

  const reset = () => {
    setPick(null)
    setText("")
    setQty("1")
    setHits([])
  }

  const submit = async () => {
    setError(null)
    const n = Number(qty)
    if (!(n > 0)) return setError("Enter a quantity above zero.")
    const chosen: Pick | null = pick ?? (text.trim() ? { kind: "custom", name: text.trim() } : null)
    if (!chosen) return setError("Type what you want to buy.")
    try {
      setBusy(true)
      if (chosen.kind === "item") await addToCart({ itemId: chosen.id, quantity: n })
      else if (chosen.kind === "product") await addToCart({ productId: chosen.id, quantity: n })
      else await addToCart({ name: chosen.name, unit, quantity: n })
      reset()
    } catch (err) {
      setError(friendlyError(err, "Could not add to cart."))
    } finally {
      setBusy(false)
    }
  }

  const showList = !pick && q.length > 0
  const unitLocked = pick !== null && pick.kind !== "custom"

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
      <Label htmlFor="cart-add" className="text-sm font-semibold">Add to cart</Label>
      <div className="relative mt-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="cart-add"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setPick(null)
          }}
          placeholder="Search items, e.g. toor dal, milk"
          className="h-10 pl-9 pr-9"
          autoComplete="off"
        />
        {text && (
          <button onClick={reset} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label="Clear">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {showList && (
        <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-border/70">
          {homeHits.length > 0 && (
            <p className="bg-muted/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">At home</p>
          )}
          {homeHits.map((i) => {
            const need = i.targetLevel != null && i.targetLevel > i.quantity ? round(i.targetLevel - i.quantity) : stepFor(i.unit)
            return (
              <button
                key={i.id}
                onClick={() => choose({ kind: "item", id: i.id, name: i.name, unit: i.unit }, need, i.unit)}
                className="flex w-full items-center justify-between gap-2 border-b border-border/50 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-accent"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ItemThumb productId={i.productId} name={i.name} category={i.category} className="h-8 w-8" />
                  <span className="min-w-0 truncate font-medium">{i.name}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {cartByItem.has(i.id) ? "In cart · " : ""}{formatQuantity(i.quantity)} {i.unit} left
                </span>
              </button>
            )
          })}
          {productHits.length > 0 && (
            <p className="bg-muted/60 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From OneCart picks</p>
          )}
          {productHits.map((p) => (
            <button
              key={p.id}
              onClick={() => choose({ kind: "product", id: p.id, name: p.item_name, unit: p.unit }, 1, p.unit)}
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
            onClick={() => choose({ kind: "custom", name: text.trim() }, 1, unit)}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-primary hover:bg-accent"
          >
            <Plus className="h-4 w-4" /> Add “{text.trim()}” as a new item
          </button>
        </div>
      )}

      {pick && (
        <div className="mt-3 flex items-end gap-2">
          <div className="w-24">
            <Label htmlFor="cart-qty" className="text-xs">Quantity</Label>
            <Input id="cart-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="mt-1 h-10" />
          </div>
          <div className="w-28">
            <Label className="text-xs">Unit</Label>
            {unitLocked ? (
              <div className="mt-1 flex h-10 items-center rounded-md border border-input bg-muted/40 px-3 text-sm">{unit}</div>
            ) : (
              <Select value={unit} onValueChange={setUnit}>
                <SelectTrigger className="mt-1 h-10 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <Button className="h-10 flex-1" onClick={submit} disabled={busy}>
            {busy ? "Adding…" : "Add"}
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  )
}

// ── One cart line ──────────────────────────────────────────────────────────
function CartRow({
  line, selected, onSelect,
}: {
  line: CartLine
  selected: boolean
  onSelect: (checked: boolean) => void
}) {
  const { updateCartQuantity, removeFromCart, items } = useItems()
  const [busy, setBusy] = useState(false)
  const step = stepFor(line.unit)
  const atHome = line.itemId ? items.find((i) => i.id === line.itemId) : undefined
  const status = atHome ? statusOf(atHome) : null
  // Lines put in by Low or Over show which one; anything else shows where it came from.
  const src =
    status === "out"
      ? { label: "Over", className: "bg-red-50 text-red-700 border-red-200", icon: TriangleAlert }
      : status === "low"
        ? SOURCE.low_stock
        : line.source === "low_stock"
          ? SOURCE.manual
          : SOURCE[line.source]

  const run = async (fn: () => Promise<void>) => {
    try {
      setBusy(true)
      await fn()
    } catch (err) {
      alert(friendlyError(err, "Something went wrong"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn(
      "flex items-center gap-3 rounded-xl border bg-card py-3 pl-3 pr-2 shadow-sm transition-colors",
      selected ? "border-primary/50 bg-primary/5" : "border-border/60",
    )}>
      <Checkbox checked={selected} onCheckedChange={(c) => onSelect(c === true)} aria-label={`Select ${line.name}`} className="h-5 w-5" />
      <ItemThumb productId={line.productId ?? atHome?.productId} name={line.name} category={atHome?.category} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{line.name}</p>
        <div className="mt-1 flex items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold", src.className)}>
            <src.icon className="h-2.5 w-2.5" />{src.label}
          </span>
          <span className="text-xs font-medium text-foreground/80">{formatQuantity(line.quantity)} {line.unit}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="outline" size="icon" className="h-8 w-8"
          disabled={busy || line.quantity - step <= 0}
          onClick={() => run(() => updateCartQuantity(line.id, round(line.quantity - step)))}
          aria-label={`Less ${line.name}`}
        ><Minus className="h-3.5 w-3.5" /></Button>
        <Button
          variant="outline" size="icon" className="h-8 w-8"
          disabled={busy}
          onClick={() => run(() => updateCartQuantity(line.id, round(line.quantity + step)))}
          aria-label={`More ${line.name}`}
        ><Plus className="h-3.5 w-3.5" /></Button>
        <Button
          variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
          disabled={busy}
          onClick={() => run(() => removeFromCart(line.id))}
          aria-label={status && status !== "have" ? `Remove ${line.name} from cart and mark it Have` : `Remove ${line.name} from cart`}
        ><X className="h-4 w-4" /></Button>
      </div>
    </div>
  )
}

// ── Mark bought ────────────────────────────────────────────────────────────
function BuyDialog({
  lines, open, onClose, onDone,
}: {
  lines: CartLine[]
  open: boolean
  onClose: () => void
  onDone: (count: number) => void
}) {
  const { buyCartItems } = useItems()
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [total, setTotal] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAmounts(Object.fromEntries(lines.map((l) => [l.id, formatQuantity(l.quantity)])))
    setTotal("")
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const confirm = async () => {
    setError(null)
    const payload: { cartItemId: string; quantity: number }[] = []
    for (const l of lines) {
      const n = Number(amounts[l.id])
      if (!(n > 0)) return setError(`Enter how much ${l.name} you bought.`)
      payload.push({ cartItemId: l.id, quantity: n })
    }
    let t: number | null = null
    if (total.trim()) {
      t = Number(total)
      if (!(t >= 0)) return setError("Enter the total as a number, or leave it empty.")
    }
    try {
      setBusy(true)
      await buyCartItems(payload, t)
      onDone(payload.length)
    } catch (err) {
      setError(friendlyError(err, "Could not save. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Mark as bought</DialogTitle>
          <DialogDescription>
            Stock goes up by what you bought. If you bought less than the cart asked for, the rest stays in the cart.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {lines.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-3">
              <Label htmlFor={`buy-${l.id}`} className="min-w-0 flex-1 truncate text-sm font-medium">{l.name}</Label>
              <div className="flex shrink-0 items-center gap-1.5">
                <Input
                  id={`buy-${l.id}`}
                  inputMode="decimal"
                  value={amounts[l.id] ?? ""}
                  onChange={(e) => setAmounts((a) => ({ ...a, [l.id]: e.target.value }))}
                  className="h-9 w-20 text-right"
                />
                <span className="w-10 text-xs text-muted-foreground">{l.unit}</span>
              </div>
            </div>
          ))}
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-3">
            <Label htmlFor="buy-total" className="text-sm">Total paid (optional)</Label>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">₹</span>
              <Input id="buy-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0" className="h-9 w-28 text-right" />
            </div>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={confirm} disabled={busy}>{busy ? "Saving…" : `Bought ${lines.length} item${lines.length === 1 ? "" : "s"}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}


// ── Browse and add (home items + OneCart picks) ─────────────────
interface CatalogueProduct {
  id: string
  name: string
  unit: string
  category: string
  imageUrl: string | null
}

// OneCart picks rarely change: load it once per visit.
let catalogueCache: Promise<CatalogueProduct[]> | null = null

function loadCatalogue(): Promise<CatalogueProduct[]> {
  if (!catalogueCache) {
    catalogueCache = (async () => {
      const supabase = createClient()
      const { data, error } = await supabase
        .from("products")
        .select("id, name, variant, unit, image_url, categories(name, sort_order)")
        .eq("is_active", true)
        .order("name")
      if (error) {
        catalogueCache = null
        throw error
      }
      type Row = {
        id: string
        name: string
        variant: string | null
        unit: string
        image_url: string | null
        categories: { name: string; sort_order: number | null } | { name: string; sort_order: number | null }[] | null
      }
      const rows = (data ?? []) as Row[]
      const withOrder = rows.map((r) => {
        const cat = Array.isArray(r.categories) ? r.categories[0] : r.categories
        return {
          id: r.id,
          name: displayName(r.name, r.variant),
          unit: r.unit,
          category: cat?.name ?? "Others",
          imageUrl: r.image_url,
          order: cat?.sort_order ?? 999,
        }
      })
      withOrder.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      return withOrder.map((p) => ({ id: p.id, name: p.name, unit: p.unit, category: p.category, imageUrl: p.imageUrl }))
    })()
  }
  return catalogueCache
}

/** A sensible amount to buy of something not yet at home. */
function defaultBuy(unit: string): number {
  if (unit === "g" || unit === "ml") return 500
  return 1
}

function QuickAdd() {
  const { items, cart, cartByItem, addToCart } = useItems()
  const cartProducts = useMemo(() => new Set(cart.flatMap((l) => (l.productId ? [l.productId] : []))), [cart])
  const [tab, setTab] = useState<"home" | "list">(items.length > 0 ? "home" : "list")
  const [catalogue, setCatalogue] = useState<CatalogueProduct[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [homeView, setHomeView] = useViewMode("browse-home", "list")
  const [picksView, setPicksView] = useViewMode("browse-picks", "grid")
  const view = tab === "home" ? homeView : picksView
  const setView = tab === "home" ? setHomeView : setPicksView
  const grid = view === "grid"
  const listCls = grid
    ? "mt-2 grid max-h-[34rem] grid-cols-2 gap-2 overflow-y-auto px-3 pb-3 sm:grid-cols-3"
    : "mt-2 max-h-[26rem] divide-y divide-border/60 overflow-y-auto"
  const rowCls = grid ? "flex flex-col gap-1.5 rounded-xl border border-border/60 p-2" : "flex items-center gap-3 px-3 py-2.5"
  const thumbCls = grid ? "aspect-square h-auto w-full rounded-lg" : undefined
  const textCls = grid ? "min-w-0" : "min-w-0 flex-1"

  useEffect(() => {
    if (tab !== "list" || catalogue) return
    loadCatalogue()
      .then((list) => {
        setCatalogue(list)
        setCategory((c) => c ?? list[0]?.category ?? null)
      })
      .catch(() => setLoadError("Could not load OneCart picks. Please try again."))
  }, [tab, catalogue])

  // Low items first, then the rest, A–Z.
  const homeItems = useMemo(
    () => [...items].sort((a, b) => Number(a.inStock) - Number(b.inStock) || a.name.localeCompare(b.name)),
    [items],
  )
  const homeByProduct = useMemo(
    () => new Map(items.flatMap((i) => (i.productId ? [[i.productId, i] as const] : []))),
    [items],
  )
  const categories = useMemo(
    () => (catalogue ? Array.from(new Set(catalogue.map((p) => p.category))) : []),
    [catalogue],
  )
  const products = catalogue?.filter((p) => p.category === category) ?? []

  const add = async (key: string, fn: () => Promise<void>) => {
    try {
      setBusyId(key)
      await fn()
    } catch (err) {
      alert(friendlyError(err, "Could not add to cart"))
    } finally {
      setBusyId(null)
    }
  }

  const AddButton = ({ inCart, busy, onClick, label }: { inCart: boolean; busy: boolean; onClick: () => void; label: string }) =>
    inCart ? (
      <span className={cn("inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-primary/10 px-2.5 text-xs font-semibold text-primary", grid && "mt-auto w-full justify-center")}>
        <Check className="h-3.5 w-3.5" /> In cart
      </span>
    ) : (
      <Button variant="outline" size="sm" className={cn("h-8 shrink-0 px-2.5 text-xs", grid && "mt-auto w-full")} onClick={onClick} disabled={busy} aria-label={label}>
        <Plus className="mr-1 h-3.5 w-3.5" /> Add
      </Button>
    )

  return (
    <section className="rounded-2xl border border-border/70 bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <h2 className="text-sm font-semibold">Browse and add</h2>
        <div className="flex items-center gap-2">
        <div className="flex rounded-lg bg-muted p-0.5 text-xs font-semibold">
          {([["home", "At home"], ["list", "OneCart picks"]] as const).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={cn("rounded-md px-2.5 py-1.5 transition-colors", tab === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        <ViewToggle value={view} onChange={setView} className="[&>button]:h-8 [&>button]:w-8" />
        </div>
      </div>

      {tab === "home" ? (
        homeItems.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No items at home yet. Add from OneCart picks instead.</p>
        ) : (
          <ul key={`home-${homeView}`} className={listCls}>
            {homeItems.map((i, idx) => {
              const need = i.targetLevel != null && i.targetLevel > i.quantity ? round(i.targetLevel - i.quantity) : stepFor(i.unit)
              return (
                <li key={i.id} className={rowCls}>
                  <ItemThumb productId={i.productId} name={i.name} category={i.category} className={thumbCls} eager={idx < 6} />
                  <div className={textCls}>
                    <p className={cn("text-sm font-medium", grid ? "line-clamp-2 leading-tight" : "truncate")}>{i.name}</p>
                    <p className={cn("text-xs", i.inStock ? "text-muted-foreground" : "font-medium text-yellow-700")}>
                      {formatQuantity(i.quantity)} {i.unit} left{!i.inStock ? " · running low" : ""}
                    </p>
                  </div>
                  <AddButton
                    inCart={cartByItem.has(i.id)}
                    busy={busyId === i.id}
                    label={`Add ${formatQuantity(need)} ${i.unit} of ${i.name} to cart`}
                    onClick={() => add(i.id, () => addToCart({ itemId: i.id, quantity: need }))}
                  />
                </li>
              )
            })}
          </ul>
        )
      ) : loadError ? (
        <p className="px-3 py-6 text-center text-sm text-destructive">{loadError}</p>
      ) : !catalogue ? (
        <div className="flex flex-col gap-2 p-3">
          {[1, 2, 3, 4].map((k) => <div key={k} className="h-10 animate-pulse rounded-lg bg-muted" />)}
        </div>
      ) : (
        <>
          <div className="mt-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  c === category ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          <ul key={`picks-${category}-${picksView}`} className={listCls}>
            {products.map((p, idx) => {
              const atHome = homeByProduct.get(p.id)
              const inCart = atHome ? cartByItem.has(atHome.id) : cartProducts.has(p.id)
              const qty = atHome
                ? atHome.targetLevel != null && atHome.targetLevel > atHome.quantity ? round(atHome.targetLevel - atHome.quantity) : stepFor(atHome.unit)
                : defaultBuy(p.unit)
              return (
                <li key={p.id} className={rowCls}>
                  <ItemThumb productId={p.id} imageUrl={p.imageUrl} name={p.name} category={p.category} className={thumbCls} eager={idx < 6} />
                  <div className={textCls}>
                    <p className={cn("text-sm font-medium", grid ? "line-clamp-2 leading-tight" : "truncate")}>{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {atHome ? `${formatQuantity(atHome.quantity)} ${atHome.unit} at home` : `Adds ${formatQuantity(qty)} ${p.unit}`}
                    </p>
                  </div>
                  <AddButton
                    inCart={inCart}
                    busy={busyId === p.id}
                    label={`Add ${p.name} to cart`}
                    onClick={() =>
                      add(p.id, () =>
                        atHome ? addToCart({ itemId: atHome.id, quantity: qty }) : addToCart({ productId: p.id, quantity: qty }),
                      )
                    }
                  />
                </li>
              )
            })}
          </ul>
        </>
      )}
      <p className="border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
        Change the amount in the cart with − and + after adding.
      </p>
    </section>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────
export default function CartPage() {
  const { cart, isLoading, error } = useItems()
  const { currentHome, canPlaceOrders } = useHome()
  const cartShare = useFeature("cart_share")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [buyOpen, setBuyOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "low" | "out">("all")
  const { items } = useItems()
  const statusById = useMemo(() => new Map(items.map((i) => [i.id, statusOf(i)])), [items])
  const lineStatus = (l: CartLine) => (l.itemId ? statusById.get(l.itemId) : undefined)
  const lowCount = cart.filter((l) => lineStatus(l) === "low").length
  const overCount = cart.filter((l) => lineStatus(l) === "out").length
  const shown = filter === "all" ? cart : cart.filter((l) => lineStatus(l) === filter)
  // Back to All when the chosen filter has nothing left.
  useEffect(() => {
    if (filter !== "all" && shown.length === 0) setFilter("all")
  }, [filter, shown.length])

  // Drop selections for lines that are no longer in the cart.
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(cart.map((l) => l.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [cart])

  const selectedLines = cart.filter((l) => selected.has(l.id))
  const allSelected = shown.length > 0 && shown.every((l) => selected.has(l.id))

  const listText = useMemo(() => {
    const lines = cart.map((l) => `• ${l.name} — ${formatQuantity(l.quantity)} ${l.unit}`)
    return `Shopping list${currentHome ? ` for ${currentHome.name}` : ""}:\n${lines.join("\n")}\n\nSent from OneCart360`
  }, [cart, currentHome])

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(listText)
      setNotice("List copied")
    } catch {
      setNotice("Could not copy — try the WhatsApp button")
    }
    setTimeout(() => setNotice(null), 2500)
  }

  return (
    <main className="min-h-screen pb-28">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight">Shopping cart</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
          {cartShare && cart.length > 0 && (
            <div className="flex shrink-0 gap-1">
              <Button variant="outline" size="icon" className="h-9 w-9" onClick={copyList} aria-label="Copy list">
                <Copy className="h-4 w-4" />
              </Button>
              <Button asChild variant="outline" size="icon" className="h-9 w-9" aria-label="Share list on WhatsApp">
                <a href={`https://wa.me/?text=${encodeURIComponent(listText)}`} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" />
                </a>
              </Button>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        <AddToCart />

        {notice && (
          <p className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
            <Check className="h-4 w-4" />{notice}
          </p>
        )}
        {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        {isLoading && cart.length === 0 ? (
          <div className="flex flex-col gap-2">
            {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}
          </div>
        ) : cart.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
              <ShoppingCart className="h-5 w-5 text-primary/70" />
            </div>
            <div>
              <p className="text-sm font-semibold">Your cart is empty</p>
              <p className="text-xs text-muted-foreground">
                Items that run low and your regular items appear here automatically. Or add things from the list below.
              </p>
            </div>
          </div>
        ) : (
          <>
            {(lowCount > 0 || overCount > 0) && (
              <div role="group" aria-label="Show items" className="flex gap-2">
                {([
                  { value: "all", label: `All (${cart.length})`, on: "bg-primary text-primary-foreground border-primary" },
                  { value: "low", label: `Low (${lowCount})`, on: "bg-amber-100 text-amber-800 border-amber-300" },
                  { value: "out", label: `Over (${overCount})`, on: "bg-red-100 text-red-700 border-red-300" },
                ] as const).map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={filter === f.value}
                    disabled={f.value === "low" ? lowCount === 0 : f.value === "out" ? overCount === 0 : false}
                    onClick={() => setFilter(f.value)}
                    className={cn(
                      "h-9 rounded-full border px-4 text-xs font-semibold transition-colors disabled:opacity-40",
                      filter === f.value ? f.on : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">
                {shown.length} item{shown.length === 1 ? "" : "s"} to buy{filter === "low" ? " · Low" : filter === "out" ? " · Over" : ""}
              </p>
              <button
                className="text-sm font-medium text-primary"
                onClick={() =>
                  setSelected((prev) => {
                    const next = new Set(prev)
                    for (const l of shown) {
                      if (allSelected) next.delete(l.id)
                      else next.add(l.id)
                    }
                    return next
                  })
                }
              >
                {allSelected ? "Clear selection" : "Select all"}
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {shown.map((line) => (
                <CartRow key={line.id} line={line} selected={selected.has(line.id)} onSelect={(on) => toggle(line.id, on)} />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Tick what you have bought, then tap “Mark bought”. Tap × if you don't need an item: a Low or Over item goes back to Have. Anyone in the home can do this.
            </p>
            {canPlaceOrders && (
              <Link
                href={selectedLines.length > 0 ? `/orders/send?lines=${selectedLines.map((l) => l.id).join(",")}` : "/orders/send"}
                className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 transition-colors hover:bg-primary/10"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Store className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {selectedLines.length > 0 ? `Send ${selectedLines.length} ticked item${selectedLines.length === 1 ? "" : "s"} to stores` : "Send this list to stores near you"}
                  </span>
                  <span className="block text-xs text-muted-foreground">Up to 3 stores reply with prices — you pick one.</span>
                </span>
              </Link>
            )}
          </>
        )}

        {!(isLoading && cart.length === 0) && <QuickAdd />}

        <p className="text-center text-xs text-muted-foreground">
          <Link href="/orders" className="font-semibold text-primary underline-offset-4 hover:underline">Store orders</Link>
          {" · "}Back from shopping?{" "}
          <Link href="/purchases/new" className="font-semibold text-primary underline-offset-4 hover:underline">Scan the bill</Link>
        </p>
      </div>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto max-w-lg">
            <Button className="h-12 w-full text-base font-semibold" disabled={selectedLines.length === 0} onClick={() => setBuyOpen(true)}>
              <Check className="mr-2 h-5 w-5" />
              {selectedLines.length === 0 ? "Tick items to mark bought" : `Mark bought (${selectedLines.length})`}
            </Button>
          </div>
        </div>
      )}

      <BuyDialog
        lines={selectedLines}
        open={buyOpen}
        onClose={() => setBuyOpen(false)}
        onDone={(n) => {
          setBuyOpen(false)
          setSelected(new Set())
          setNotice(`${n} item${n === 1 ? "" : "s"} marked bought — stock updated`)
          setTimeout(() => setNotice(null), 3000)
        }}
      />
    </main>
  )
}
