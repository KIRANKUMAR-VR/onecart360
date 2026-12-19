"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Clock, Loader2, Plus, Search, Tag, X } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SHOPS, useBrands, type Brand } from "@/contexts/brands-context"
import { friendlyError } from "@/lib/offline"
import { cn } from "@/lib/utils"

const MAX = 3

interface Pick {
  brand: Brand
  shop: string | null
}

export interface BrandTarget {
  itemId: string
  itemName: string
  productId: string | null
}

/**
 * Pick up to 3 brands for an item, in order: the first tap is choice 1.
 * Each choice can have a shop ("Any shop" fits everywhere).
 */
export function BrandPanel({ target, onClose }: { target: BrandTarget | null; onClose: () => void }) {
  const { choicesByItem, productBrands, relatedBrands, allBrands, saveChoices, addOwnBrand } = useBrands()
  const [list, setList] = useState<Brand[] | null>(null)
  const [related, setRelated] = useState<Brand[]>([])
  const [everyBrand, setEveryBrand] = useState<Brand[]>([])
  const [picks, setPicks] = useState<Pick[]>([])
  const [query, setQuery] = useState("")
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const itemId = target?.itemId ?? null
  useEffect(() => {
    if (!target) return
    setPicks((choicesByItem.get(target.itemId) ?? []).map((c) => ({ brand: c.brand, shop: c.shop })))
    setQuery("")
    setShowAll(false)
    setError(null)
    setList(null)
    setRelated([])
    if (target.productId) {
      productBrands(target.productId)
        .then(setList)
        .catch(() => setList([]))
      relatedBrands(target.productId)
        .then(setRelated)
        .catch(() => setRelated([]))
    } else {
      // The family's own item has no list of its own: show every brand to pick from.
      setList([])
      setShowAll(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId])

  // Searching, or "All brands A–Z", needs the full list.
  useEffect(() => {
    if (!target || (!query.trim() && !showAll) || everyBrand.length) return
    allBrands().then(setEveryBrand).catch(() => undefined)
  }, [query, showAll, target, everyBrand.length, allBrands])

  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [typeHint, setTypeHint] = useState(false)
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 })
  }, [query])

  const q = query.trim().toLowerCase()
  // Brands to scroll and tap, no typing needed: this product's, then the rest of its
  // category, then (on request) every brand A–Z. Typing only narrows the list.
  const sections = useMemo(() => {
    const own = list ?? []
    const seen = new Set(own.map((b) => b.id))
    const more = related.filter((b) => !seen.has(b.id))
    more.forEach((b) => seen.add(b.id))
    const rest = showAll ? everyBrand.filter((b) => !seen.has(b.id)) : []
    const match = (b: Brand) => !q || b.name.toLowerCase().includes(q)
    const restMatches = q ? everyBrand.filter((b) => !seen.has(b.id) && match(b)) : rest
    return [
      { key: "own", title: target?.productId ? `For ${target.itemName}` : "", brands: own.filter(match) },
      { key: "related", title: "More in this category", brands: more.filter(match) },
      { key: "all", title: q ? "Other brands" : "All brands A–Z", brands: restMatches },
    ].filter((sec) => sec.brands.length > 0)
  }, [list, related, everyBrand, q, showAll, target?.productId, target?.itemName])
  const shown = sections.flatMap((sec) => sec.brands)
  const exact = shown.some((b) => b.name.toLowerCase() === q) || picks.some((p) => p.brand.name.toLowerCase() === q)

  if (!target) return null

  const rankOf = (b: Brand) => picks.findIndex((p) => p.brand.id === b.id)
  const toggle = (b: Brand) => {
    setError(null)
    const i = rankOf(b)
    if (i >= 0) return setPicks(picks.filter((_, j) => j !== i))
    if (picks.length >= MAX) return setError(`Up to ${MAX} brands. Tap one to remove it first.`)
    setPicks([...picks, { brand: b, shop: b.shopOnly }])
  }
  const cycleShop = (i: number) => {
    const options: (string | null)[] = [null, ...SHOPS]
    setPicks(picks.map((p, j) => (j === i ? { ...p, shop: options[(options.indexOf(p.shop) + 1) % options.length] } : p)))
  }
  const addTyped = async () => {
    if (picks.length >= MAX) return setError(`Up to ${MAX} brands. Tap one to remove it first.`)
    setError(null)
    setBusy(true)
    try {
      const b = await addOwnBrand(query)
      if (!picks.some((p) => p.brand.id === b.id)) setPicks([...picks, { brand: b, shop: b.shopOnly }])
      setQuery("")
    } catch (err) {
      setError(friendlyError(err, "Couldn't add that brand."))
    } finally {
      setBusy(false)
    }
  }

  const before = choicesByItem.get(target.itemId) ?? []
  const changed =
    before.length !== picks.length || before.some((c, i) => c.brand.id !== picks[i]?.brand.id || c.shop !== picks[i]?.shop)

  const save = async () => {
    if (!changed) return onClose()
    setBusy(true)
    setError(null)
    try {
      await saveChoices(target.itemId, picks.map((p) => ({ brandId: p.brand.id, shop: p.shop })))
      onClose()
    } catch (err) {
      setError(friendlyError(err, "Couldn't save the brands. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" onOpenAutoFocus={(e) => e.preventDefault()} className="flex h-[88dvh] max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-t-2xl px-0 pb-0">
        <div className="mx-auto w-full max-w-lg shrink-0 px-4">
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="pr-8">Brands for {target.itemName}</SheetTitle>
            <SheetDescription>Tap in the order you prefer · up to {MAX}. Optional.</SheetDescription>
          </SheetHeader>
          {/* Search stays in place while the brands scroll under it */}
          <label className="relative mb-3 block">
            <span className="sr-only">Search brands</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input ref={searchRef} value={query} onChange={(e) => { setQuery(e.target.value); setTypeHint(false) }} placeholder="Search or type a brand" className="h-11 pl-9 pr-9" autoComplete="off" maxLength={80} />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
        </div>

        {/* The list scrolls on its own, between the title and the Save bar */}
        <div ref={listRef} className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain border-t border-border/60 pt-3 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/40" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="mx-auto w-full max-w-lg px-4">
          <div className="flex flex-col gap-4 pb-4">
            {picks.length > 0 && (
              <section className="rounded-xl border border-border/70 px-3 py-1">
                {picks.map((p, i) => (
                  <div key={p.brand.id} className="flex items-center gap-2.5 border-b border-border/50 py-2.5 last:border-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.brand.name}</span>
                      {p.brand.status !== "approved" && (
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Clock className="h-3 w-3" /> Your brand · waiting for review</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => cycleShop(i)}
                      aria-label={`Shop for ${p.brand.name}: ${p.shop ?? "Any shop"}. Tap to change.`}
                      className={cn(
                        "h-8 shrink-0 rounded-lg border px-2.5 text-xs font-semibold",
                        p.shop ? "border-amber-300 bg-amber-50 text-amber-800" : "border-border bg-muted text-muted-foreground",
                      )}
                    >
                      {p.shop ?? "Any shop"} ▾
                    </button>
                    <button type="button" onClick={() => toggle(p.brand)} aria-label={`Remove ${p.brand.name}`} className="p-1 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <p className="py-2 text-[11px] text-muted-foreground">Tap the shop to change where each brand is bought. “Any shop” fits everywhere.</p>
              </section>
            )}

            <section>
              {list === null ? (
                <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {sections.map((sec, i) => (
                  <div key={sec.key} className="flex flex-col gap-1.5">
                  {sec.title && <p className={cn("mb-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground", i > 0 && "mt-3")}>{sec.title}</p>}
                  {sec.brands.map((b) => {
                    const r = rankOf(b)
                    const on = r >= 0
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(b)}
                        className={cn(
                          "flex min-h-12 items-center gap-3 rounded-xl border px-3 py-1.5 text-left",
                          on ? "border-primary bg-primary/10" : "border-border/70 bg-card",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{b.name}</span>
                          {b.shopOnly && <span className="block text-[11px] text-muted-foreground">{b.shopOnly} only</span>}
                        </span>
                        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30")}>
                          {on ? r + 1 : ""}
                        </span>
                      </button>
                    )
                  })}
                  </div>
                  ))}
                  {!q && !showAll && (
                    <Button variant="outline" onClick={() => setShowAll(true)} className="mt-1 h-11 text-primary">See all brands A–Z</Button>
                  )}
                  {showAll && !q && everyBrand.length === 0 && (
                    <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                  )}
                  {!q && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setTypeHint(true)
                          searchRef.current?.focus()
                        }}
                        className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/50 text-sm font-semibold text-primary"
                      >
                        <Plus className="h-4 w-4" /> Add your own brand
                      </button>
                      {typeHint && <p className="text-center text-xs text-muted-foreground">Type the brand name in the box above, then tap “Add”.</p>}
                    </>
                  )}
                  {q && !exact && (
                    <button
                      type="button"
                      onClick={addTyped}
                      disabled={busy}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/50 text-sm font-semibold text-primary disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" /> Add “{query.trim()}”
                    </button>
                  )}
                </div>
              )}
            </section>

            {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          </div>
        </div>
        </div>

        <div className="shrink-0 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-lg gap-2">
            <Button variant="outline" className="h-11 flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button className="h-11 flex-1" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save brands"}</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** The small tag on a card: "Brand" when none, else the first choice only. */
export function BrandTag({
  itemId,
  itemName,
  onOpen,
  compact = false,
  iconOnly = false,
  className,
}: {
  itemId: string
  itemName: string
  onOpen: () => void
  compact?: boolean
  /** Just the tag icon (filled when a brand is set); the name shows elsewhere on the card. */
  iconOnly?: boolean
  className?: string
}) {
  const { choicesByItem } = useBrands()
  const first = choicesByItem.get(itemId)?.[0]
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      aria-label={first ? `Brand for ${itemName}: ${first.brand.name}. Change brands` : `Choose brands for ${itemName}`}
      className={cn(
        "inline-flex h-8 max-w-[9rem] shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold",
        first ? "border-primary/40 bg-primary/10 text-primary" : "border-dashed border-border text-muted-foreground hover:text-foreground",
        ((compact && !first) || iconOnly) && "w-8 justify-center px-0",
        className,
      )}
    >
      <Tag className={cn("h-3.5 w-3.5 shrink-0", iconOnly && first && "fill-primary/20")} />
      {iconOnly ? null : first ? <span className="truncate">{first.brand.name}</span> : !compact && <span>Brand</span>}
    </button>
  )
}
