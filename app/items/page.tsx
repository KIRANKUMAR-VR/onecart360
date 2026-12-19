"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ClipboardList, PenLine, Plus, Search, X } from "lucide-react"
import { useItems } from "@/contexts/items-context"
import { ItemThumb } from "@/components/item-thumb"
import { BrandPanel, BrandTag, type BrandTarget } from "@/components/brand-panel"
import { AddItemForm } from "@/components/add-item-form"
import { ImportItems } from "@/components/import-items"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatQuantity } from "@/lib/catalogue"
import { loadCatalogue, type CatalogueProduct } from "@/lib/catalogue-client"
import { friendlyError } from "@/lib/offline"
import { cn } from "@/lib/utils"

/** Every word typed must appear in the product's name or category. */
function matches(p: CatalogueProduct, words: string[]) {
  const hay = `${p.name} ${p.category}`.toLowerCase()
  return words.every((w) => hay.includes(w))
}

function defaultBuy(p: CatalogueProduct): number {
  if (p.usualBuy) return p.usualBuy
  return p.unit === "g" || p.unit === "ml" ? 500 : 1
}

export default function AddItemsPage() {
  const { items, addItem, addItems, deleteItem } = useItems()
  const [catalogue, setCatalogue] = useState<CatalogueProduct[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [addedNow, setAddedNow] = useState(0)
  // Products added on this visit can be taken back with one tap.
  const [justAdded, setJustAdded] = useState<Set<string>>(new Set())
  const [own, setOwn] = useState<"none" | "single" | "paste">("none")
  const [error, setError] = useState<string | null>(null)
  const [brandTarget, setBrandTarget] = useState<BrandTarget | null>(null)

  useEffect(() => {
    loadCatalogue()
      .then((list) => {
        setCatalogue(list)
        setCategory((c) => c ?? list[0]?.category ?? null)
      })
      .catch(() => setLoadError("Could not load OneCart products. Check your connection and try again."))
  }, [])

  const atHome = useMemo(
    () => new Set(items.flatMap((i) => (i.productId ? [i.productId] : []))),
    [items],
  )
  const itemByProduct = useMemo(
    () => new Map(items.flatMap((i) => (i.productId ? [[i.productId, i] as const] : []))),
    [items],
  )
  const categories = useMemo(
    () => (catalogue ? Array.from(new Set(catalogue.map((p) => p.category))) : []),
    [catalogue],
  )
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const searching = words.length > 0
  const shown = !catalogue
    ? []
    : searching
      ? catalogue.filter((p) => matches(p, words)).slice(0, 60)
      : catalogue.filter((p) => p.category === category)

  const add = async (p: CatalogueProduct) => {
    setError(null)
    try {
      setBusyId(p.id)
      await addItem(p.name, 0, p.unit, p.category, p.id)
      setAddedNow((n) => n + 1)
      setJustAdded((prev) => new Set(prev).add(p.id))
    } catch (err) {
      setError(friendlyError(err, `Could not add ${p.name}`))
    } finally {
      setBusyId(null)
    }
  }

  const undoAdd = async (p: CatalogueProduct) => {
    const item = items.find((i) => i.productId === p.id)
    if (!item) return
    setError(null)
    try {
      setBusyId(p.id)
      await deleteItem(item.id)
      setAddedNow((n) => Math.max(0, n - 1))
      setJustAdded((prev) => {
        const next = new Set(prev)
        next.delete(p.id)
        return next
      })
    } catch (err) {
      setError(friendlyError(err, `Could not remove ${p.name}`))
    } finally {
      setBusyId(null)
    }
  }

  const ownAdd = async (
    name: string,
    quantity: number,
    unit: string,
    category: string,
    productId?: string,
    levels?: { lowLevel?: number | null; targetLevel?: number | null; buyQuantity?: number | null },
  ) => {
    setError(null)
    try {
      await addItem(name, quantity, unit, category, productId, levels)
      setAddedNow((n) => n + 1)
      setOwn("none")
    } catch (err) {
      setError(friendlyError(err, "Could not add the item"))
    }
  }

  return (
    <main className="min-h-screen pb-28">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex max-w-lg items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
          <Button variant="ghost" size="icon" className="shrink-0" asChild>
            <Link href="/" aria-label="Back to home">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="whitespace-nowrap text-lg font-semibold sm:text-xl">Add items</h1>
            {/* On a phone the buttons leave room for the title only; the hint shows on wider screens. */}
            <p className="hidden truncate text-sm text-muted-foreground sm:block">
              Pick from OneCart products
              {addedNow > 0 && <span className="font-semibold text-primary"> · {addedNow} added</span>}
            </p>
            {addedNow > 0 && <p className="text-xs font-semibold text-primary sm:hidden">{addedNow} added</p>}
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={own === "single" ? "default" : "outline"}
              className="h-9 px-2 text-xs sm:px-2.5"
              aria-expanded={own === "single"}
              onClick={() => setOwn(own === "single" ? "none" : "single")}
            >
              <PenLine className="mr-1 h-3.5 w-3.5" /> Own item
            </Button>
            <Button
              type="button"
              size="sm"
              variant={own === "paste" ? "default" : "outline"}
              className="h-9 px-2 text-xs sm:px-2.5"
              aria-expanded={own === "paste"}
              onClick={() => setOwn(own === "paste" ? "none" : "paste")}
            >
              <ClipboardList className="mr-1 h-3.5 w-3.5" /> Paste list
            </Button>
          </div>
        </div>
        <div className="mx-auto max-w-lg px-4 pb-3">
          <label className="relative block">
            <span className="sr-only">Search OneCart products</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search atta, milk, soap…"
              className="h-11 pl-9 pr-9"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          {!searching && categories.length > 0 && (
            <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={c === category}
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
          )}
        </div>
      </header>

      <div className="mx-auto max-w-lg px-4 pt-4">
        {error && <p className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {/* The family's own items, when the product isn't in OneCart */}
        {own !== "none" && (
          <section className="mb-5 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{own === "single" ? "Add your own item" : "Paste a list"}</h2>
              <button type="button" onClick={() => setOwn("none")} className="p-1 text-muted-foreground hover:text-foreground" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {own === "single" ? (
              <AddItemForm onAdd={ownAdd} onCancel={() => setOwn("none")} />
            ) : (
              <ImportItems
                onImport={async (list) => {
                  setError(null)
                  try {
                    await addItems(list.map((i) => ({ ...i, buyQuantity: i.quantity > 0 ? i.quantity : null })))
                    setAddedNow((n) => n + list.length)
                    setOwn("none")
                  } catch (err) {
                    setError(friendlyError(err, "Could not add the list"))
                  }
                }}
              />
            )}
          </section>
        )}

        {loadError ? (
          <p className="py-10 text-center text-sm text-destructive">{loadError}</p>
        ) : !catalogue ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((k) => <div key={k} className="h-52 animate-pulse rounded-2xl bg-muted" />)}
          </div>
        ) : (
          <>
            {searching && (
              <p className="mb-2 text-xs text-muted-foreground">
                {shown.length === 0
                  ? `No OneCart product matches “${query.trim()}”. Tap “Own item” at the top to add it yourself.`
                  : `Results for “${query.trim()}”`}
              </p>
            )}
            <ul key={searching ? "search" : `cat-${category}`} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {shown.map((p, idx) => {
                const have = atHome.has(p.id)
                const homeItem = itemByProduct.get(p.id)
                const brandTag = homeItem && (
                  <BrandTag
                    itemId={homeItem.id}
                    itemName={p.name}
                    iconOnly
                    className="h-9 w-9"
                    onOpen={() => setBrandTarget({ itemId: homeItem.id, itemName: p.name, productId: p.id })}
                  />
                )
                return (
                  <li key={p.id} className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-card p-2 shadow-sm">
                    <ItemThumb
                      productId={p.id}
                      imageUrl={p.imageUrl}
                      name={p.name}
                      category={p.category}
                      className="aspect-square h-auto w-full rounded-xl"
                      eager={idx < 6}
                    />
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-semibold leading-tight">{p.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {searching ? `${p.category} · ` : ""}Buy {formatQuantity(defaultBuy(p))} {p.unit}
                      </p>
                    </div>
                    {have && justAdded.has(p.id) ? (
                      <div className="mt-auto flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => undoAdd(p)}
                        disabled={busyId === p.id}
                        aria-label={`Remove ${p.name} (added by mistake)`}
                        className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border border-primary bg-primary text-xs font-semibold text-primary-foreground disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" /> Added
                        <span className="ml-0.5 inline-flex items-center rounded bg-primary-foreground/20 px-1 py-0.5 text-[11px]">
                          <X className="h-3 w-3" />
                        </span>
                      </button>
                      {brandTag}
                      </div>
                    ) : have ? (
                      <div className="mt-auto flex gap-1.5">
                        <span className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                          <Check className="h-3.5 w-3.5" /> At home
                        </span>
                        {brandTag}
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-auto h-9 border-primary/60 text-primary hover:bg-primary/5"
                        disabled={busyId === p.id}
                        onClick={() => add(p)}
                        aria-label={`Add ${p.name}`}
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" /> Add
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}

      </div>

      <BrandPanel target={brandTarget} onClose={() => setBrandTarget(null)} />

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg gap-2">
          <Button variant="outline" className="h-12" asChild>
            <Link href="/my-items">Your items</Link>
          </Button>
          <Button className="h-12 flex-1" asChild>
            <Link href="/">Done</Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
