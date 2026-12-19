"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CalendarClock, ChevronRight, Minus, Plus, Repeat, ShoppingCart, Tag, Trash2 } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useItems, statusOf, type RecurringInput } from "@/contexts/items-context"
import { StatusPicker } from "@/components/status-picker"
import { FREQUENCIES, UNITS, expiryLabel, expiryState, formatQuantity, normaliseUnit, stepFor, todayIST, type StockStatus } from "@/lib/catalogue"
import type { PantryItemData } from "@/components/pantry-item"
import { cn } from "@/lib/utils"
import { friendlyError } from "@/lib/offline"
import { useHome } from "@/contexts/home-context"
import { ItemPhotos, removeItemPhotoFiles } from "@/components/item-photos"
import { BrandPanel } from "@/components/brand-panel"
import { useBrands } from "@/contexts/brands-context"

function parseNum(v: string): number | null {
  if (v.trim() === "") return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

function round(n: number): number {
  return Number(n.toFixed(3))
}

function formatDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}

export function ItemSheet({ item, onClose }: { item: PantryItemData | null; onClose: () => void }) {
  const { cartByItem, recurringByItem, categories, setStatus, updateItem, saveItemSettings, saveRecurring, addToCart, deleteItem } = useItems()
  const { currentHome } = useHome()
  const { choicesByItem } = useBrands()
  const [brandsOpen, setBrandsOpen] = useState(false)
  const rule = item ? recurringByItem.get(item.id) : undefined
  const cartLine = item ? cartByItem.get(item.id) : undefined

  const [name, setName] = useState("")
  const [category, setCategory] = useState("")
  const [unitValue, setUnitValue] = useState("pcs")
  const [buy, setBuy] = useState("")
  const [statusBusy, setStatusBusy] = useState(false)
  const [expiry, setExpiry] = useState("")
  const [regular, setRegular] = useState(false)
  const [frequency, setFrequency] = useState<RecurringInput["frequency"]>("daily")
  const [everyN, setEveryN] = useState("2")
  const [regQty, setRegQty] = useState("1")
  const [nextRun, setNextRun] = useState(todayIST(1))
  const [pausedUntil, setPausedUntil] = useState("")
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Load the item's values each time a different item is opened.
  useEffect(() => {
    if (!item) return
    setName(item.name)
    setCategory(item.category)
    setUnitValue(normaliseUnit(item.unit))
    setBuy(formatQuantity(item.buyQuantity ?? 1))
    setExpiry(item.expiryDate ?? "")
    setRegular(Boolean(rule))
    setFrequency(rule?.frequency ?? "daily")
    setEveryN(String(rule?.everyNDays ?? 2))
    setRegQty(formatQuantity(rule?.quantity ?? 1))
    setNextRun(rule?.nextRun ?? todayIST(1))
    setPausedUntil(rule?.pausedUntil ?? "")
    setError(null)
    setConfirmDelete(false)
    setBrandsOpen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id])

  if (!item) return null
  const step = stepFor(unitValue)
  const exp = expiryState(expiry || null, item.stockedAt)
  const expText = expiryLabel(exp.state, exp.daysLeft)

  const status = statusOf(item)
  const fromOneCart = Boolean(item.productId)
  const bump = (dir: 1 | -1) => {
    const current = parseNum(buy)
    const base = current === null || Number.isNaN(current) ? 0 : current
    setBuy(formatQuantity(Math.max(step, round(base + dir * step))))
  }
  const packs = [step, step * 2, step * 4].map((n) => round(n))

  // Have · Low · Over take effect straight away, as on the home screen.
  const changeStatus = async (next: StockStatus) => {
    setError(null)
    try {
      setStatusBusy(true)
      await setStatus(item.id, next)
    } catch (err) {
      setError(friendlyError(err, "Could not update the item."))
    } finally {
      setStatusBusy(false)
    }
  }

  const handleSave = async () => {
    setError(null)
    const b = parseNum(buy)
    if (!fromOneCart && !name.trim()) return setError("Enter the item name.")
    if (!fromOneCart && !category.trim()) return setError("Enter a category.")
    if (b === null || Number.isNaN(b) || b <= 0) return setError("Enter how much you buy (more than 0).")

    let recurring: RecurringInput | null = null
    if (regular) {
      const rq = Number(regQty)
      if (!(rq > 0)) return setError("Enter how much to buy each time.")
      const n = Number(everyN)
      if (frequency === "every_n_days" && !(Number.isInteger(n) && n > 0)) return setError("Enter how many days apart.")
      if (!nextRun) return setError("Choose when to start.")
      recurring = {
        frequency,
        everyNDays: frequency === "every_n_days" ? n : null,
        quantity: rq,
        nextRun,
        pausedUntil: pausedUntil || null,
      }
    }

    try {
      setSaving(true)
      const settingsChanged = b !== (item.buyQuantity ?? null) || (expiry || null) !== (item.expiryDate ?? null)
      if (settingsChanged) await saveItemSettings(item.id, { buyQuantity: b, expiryDate: expiry || null })
      const detailsChanged =
        !fromOneCart && (name.trim() !== item.name || category.trim() !== item.category || unitValue !== normaliseUnit(item.unit))
      if (detailsChanged) await updateItem(item.id, name.trim(), b, unitValue, category.trim())
      const ruleChanged =
        Boolean(rule) !== regular ||
        (recurring !== null &&
          (rule?.frequency !== recurring.frequency ||
            (rule?.everyNDays ?? null) !== recurring.everyNDays ||
            rule?.quantity !== recurring.quantity ||
            rule?.nextRun !== recurring.nextRun ||
            (rule?.pausedUntil ?? null) !== recurring.pausedUntil))
      if (ruleChanged) await saveRecurring(item.id, recurring)
      onClose()
    } catch (err) {
      setError(friendlyError(err, "Could not save. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  const handleAddToCart = async () => {
    setError(null)
    const need = item.buyQuantity ?? step
    try {
      setBusy(true)
      await addToCart({ itemId: item.id, quantity: need })
    } catch (err) {
      setError(friendlyError(err, "Could not add to cart."))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    try {
      setBusy(true)
      // The family's photos of this item go with it (best effort).
      await removeItemPhotoFiles(item.id).catch(() => undefined)
      await deleteItem(item.id)
      onClose()
    } catch (err) {
      setError(friendlyError(err, "Could not delete the item."))
    } finally {
      setBusy(false)
    }
  }

  const unit = unitValue

  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl px-0 pb-0">
        <div className="mx-auto w-full max-w-lg px-4">
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="pr-8">{item.name}</SheetTitle>
            <SheetDescription>
              {item.category} · {UNITS.find((u) => u.value === normaliseUnit(item.unit))?.label ?? item.unit}
              {fromOneCart && " · from OneCart picks"}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-5 pb-4">
            {/* Details: only the family's own items can be renamed; OneCart picks stay as they are */}
            {!fromOneCart && (
            <section className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label htmlFor="item-name" className="text-xs">Name</Label>
                <Input id="item-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="mt-1 h-10" />
              </div>
              <div>
                <Label htmlFor="item-category" className="text-xs">Category</Label>
                <Input id="item-category" list="item-category-list" value={category} maxLength={40} onChange={(e) => setCategory(e.target.value)} className="mt-1 h-10" />
                <datalist id="item-category-list">
                  {categories.map((c) => <option key={c} value={c} />)}
                </datalist>
              </div>
              <div>
                <Label className="text-xs">Unit</Label>
                <Select value={unitValue} onValueChange={setUnitValue}>
                  <SelectTrigger className="mt-1 h-10 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </section>
            )}

            {/* Brand: only the first choice shows here; all three are in the panel */}
            {(() => {
              const choices = choicesByItem.get(item.id) ?? []
              const first = choices[0]
              return (
                <button
                  type="button"
                  onClick={() => setBrandsOpen(true)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3 text-left hover:bg-muted/40"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Tag className="h-4 w-4 shrink-0 text-primary" />
                    <span className="text-sm font-semibold">Brand</span>
                  </span>
                  <span className="flex min-w-0 items-center gap-1 text-sm">
                    {first ? (
                      <span className="truncate font-semibold text-primary">
                        {first.brand.name}
                        {first.shop && <span className="font-normal text-muted-foreground"> · {first.shop}</span>}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Choose</span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </span>
                </button>
              )
            })()}
            {brandsOpen && (
              <BrandPanel
                target={{ itemId: item.id, itemName: item.name, productId: item.productId ?? null }}
                onClose={() => setBrandsOpen(false)}
              />
            )}

            {/* Custom photos (private to this home) */}
            {currentHome && <ItemPhotos homeId={currentHome.id} itemId={item.id} itemName={item.name} />}

            {/* What is at home */}
            <section>
              <p className="text-sm font-semibold">At home</p>
              <StatusPicker value={status} onChange={changeStatus} itemName={item.name} size="lg" disabled={statusBusy} className="mt-2" />
            </section>

            {/* When you buy */}
            <section className="rounded-xl border border-border/70 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Label htmlFor="item-buy" className="text-sm font-semibold">When you buy</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">Goes into the cart at this amount when it is Low or Over.</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button type="button" variant="outline" size="icon" className="h-10 w-10" onClick={() => bump(-1)} aria-label={`Buy ${step} ${unit} less`}>
                    <Minus className="h-4 w-4" />
                  </Button>
                  <Input id="item-buy" inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value)} className="h-10 w-16 text-center font-semibold" />
                  <Button type="button" variant="outline" size="icon" className="h-10 w-10" onClick={() => bump(1)} aria-label={`Buy ${step} ${unit} more`}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                {packs.map((n) => (
                  <Button
                    key={n}
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn("h-8 flex-1 text-xs", parseNum(buy) === n && "border-primary bg-primary/10 text-primary")}
                    onClick={() => setBuy(formatQuantity(n))}
                  >
                    {formatQuantity(n)} {unit}
                  </Button>
                ))}
              </div>
            </section>

            {/* Expiry */}
            <section className="rounded-xl border border-border/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="item-expiry" className="flex items-center gap-1.5 text-sm font-semibold">
                  <CalendarClock className="h-4 w-4 text-primary" /> Expiry date
                </Label>
                {expText && (
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", exp.state === "expired" ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700")}>
                    {expText}
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Input id="item-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="h-10" />
                {expiry && (
                  <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0" onClick={() => setExpiry("")}>Clear</Button>
                )}
              </div>
            </section>

            {/* Regular item */}
            <section className="rounded-xl border border-border/70 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label htmlFor="item-regular" className="flex items-center gap-1.5 text-sm font-semibold">
                    <Repeat className="h-4 w-4 text-primary" /> Buy regularly
                  </Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">For milk, bread, eggs and other regulars. Added to the cart on schedule.</p>
                </div>
                <Switch id="item-regular" checked={regular} onCheckedChange={setRegular} />
              </div>

              {regular && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <Label className="text-xs">How often</Label>
                    <Select value={frequency} onValueChange={(v) => setFrequency(v as RecurringInput["frequency"])}>
                      <SelectTrigger className="mt-1 h-10 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {FREQUENCIES.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {frequency === "every_n_days" && (
                    <div className="col-span-2 sm:col-span-1">
                      <Label htmlFor="item-every" className="text-xs">Every how many days</Label>
                      <Input id="item-every" inputMode="numeric" value={everyN} onChange={(e) => setEveryN(e.target.value)} className="mt-1 h-10" />
                    </div>
                  )}
                  <div>
                    <Label htmlFor="item-regqty" className="text-xs">Quantity each time ({unit})</Label>
                    <Input id="item-regqty" inputMode="decimal" value={regQty} onChange={(e) => setRegQty(e.target.value)} className="mt-1 h-10" />
                  </div>
                  <div>
                    <Label htmlFor="item-next" className="text-xs">Next added on</Label>
                    <Input id="item-next" type="date" min={todayIST()} value={nextRun} onChange={(e) => setNextRun(e.target.value)} className="mt-1 h-10" />
                  </div>
                  <div className="col-span-2">
                    <Label htmlFor="item-pause" className="text-xs">Pause until (going away?)</Label>
                    <div className="mt-1 flex items-center gap-2">
                      <Input id="item-pause" type="date" min={todayIST()} value={pausedUntil} onChange={(e) => setPausedUntil(e.target.value)} className="h-10" />
                      {pausedUntil && (
                        <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0" onClick={() => setPausedUntil("")}>Resume</Button>
                      )}
                    </div>
                    {pausedUntil && <p className="mt-1 text-xs text-muted-foreground">Paused — nothing is added until after {formatDate(pausedUntil)}.</p>}
                  </div>
                </div>
              )}
            </section>

            {/* Cart */}
            <section className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 p-3">
              <div className="min-w-0 text-sm">
                {cartLine ? (
                  <p><span className="font-semibold">In the cart:</span> {formatQuantity(cartLine.quantity)} {cartLine.unit}</p>
                ) : (
                  <p className="text-muted-foreground">Not in the cart</p>
                )}
              </div>
              {cartLine ? (
                <Button asChild variant="outline" size="sm" className="h-9 shrink-0">
                  <Link href="/cart"><ShoppingCart className="mr-1.5 h-4 w-4" />View cart</Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="h-9 shrink-0" onClick={handleAddToCart} disabled={busy}>
                  <ShoppingCart className="mr-1.5 h-4 w-4" />Add to cart
                </Button>
              )}
            </section>

            {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

            <div>
              {confirmDelete ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 p-3">
                  <p className="text-sm">Delete {item.name} for everyone in this home?</p>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>Keep</Button>
                    <Button variant="destructive" size="sm" onClick={handleDelete} disabled={busy}>Delete</Button>
                  </div>
                </div>
              ) : (
                <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="mr-1.5 h-4 w-4" />Delete item
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-lg gap-2">
            <Button variant="outline" className="h-11 flex-1" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button className="h-11 flex-1" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
