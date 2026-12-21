"use client"

import { useEffect, useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { getPendingInvite } from "@/lib/pending-invite"
import { createClient } from "@/lib/supabase/client"
import Link from "next/link"
import Image from "next/image"
import {
  Plus, ChevronDown, Package, PackageX,
  Search, X, ShoppingCart, CalendarClock, Repeat
} from "lucide-react"
import { useItems, statusOf, type CartLine } from "@/contexts/items-context"
import { StatusPicker } from "@/components/status-picker"
import { useIsMobile } from "@/hooks/use-mobile"
import { HomeSwitcher } from "@/components/home-switcher"
import { HomeAvatar } from "@/components/home-avatar"
import { ItemThumb } from "@/components/item-thumb"
import { ViewToggle } from "@/components/view-toggle"
import { useViewMode, type ViewMode } from "@/lib/view-mode"
import { useHome } from "@/contexts/home-context"
import { expiryLabel, expiryState, formatQuantity, statusLabel, type StockStatus } from "@/lib/catalogue"
import { DashboardMenu } from "@/components/dashboard-menu"
import { ItemSheet } from "@/components/item-sheet"
import { BrandPanel, BrandTag, type BrandTarget } from "@/components/brand-panel"
import { useBrands } from "@/contexts/brands-context"
import { ModeSwitch } from "@/components/mode-switch"
import { OrderRepliesBanner } from "@/components/order-replies-banner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"
import type { PantryItemData } from "@/components/pantry-item"
import { friendlyError } from "@/lib/offline"

type FilterType = "all" | "low" | "expiring" | "in-stock"

function isExpiring(item: PantryItemData): boolean {
  return expiryState(item.expiryDate, item.stockedAt).state !== null
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return "Good Morning"
  if (hour < 17) return "Good Afternoon"
  return "Good Evening"
}

// Item card — tap to open the item sheet; Have · Low · Over set what is at home.
function DashboardItemCard({
  item,
  cartLine,
  regular,
  onStatus,
  onOpen,
  onBrand,
  view = "list",
}: {
  item: PantryItemData
  cartLine: CartLine | undefined
  regular: boolean
  view?: ViewMode
  onStatus: (item: PantryItemData, status: StockStatus) => void
  onOpen: (item: PantryItemData) => void
  onBrand: (item: PantryItemData) => void
}) {
  const status = statusOf(item)
  const firstBrand = useBrands().choicesByItem.get(item.id)?.[0]?.brand.name
  const exp = expiryState(item.expiryDate, item.stockedAt)
  const expText = expiryLabel(exp.state, exp.daysLeft)
  const cartText = cartLine ? `In cart · ${formatQuantity(cartLine.quantity)} ${cartLine.unit}` : null

  if (view === "grid") {
    const badge = cartText
      ? { text: cartText, cls: "bg-primary/10 text-primary border-primary/20" }
      : expText
        ? { text: expText, cls: exp.state === "expired" ? "bg-red-50 text-red-700 border-red-200" : "bg-orange-50 text-orange-700 border-orange-200" }
        : regular
          ? { text: "Regular", cls: "bg-sky-50 text-sky-700 border-sky-200" }
          : null
    return (
      <div className="relative flex flex-col rounded-2xl border border-border/50 bg-card p-2 shadow-sm">
        <BrandTag itemId={item.id} itemName={item.name} onOpen={() => onBrand(item)} iconOnly className="absolute right-3 top-3 z-[1] h-8 w-8 bg-card/95 shadow-sm" />
        <button className="relative text-left" onClick={() => onOpen(item)} aria-label={`Open ${item.name}`}>
          <ItemThumb productId={item.productId} name={item.name} category={item.category} className="aspect-square h-auto w-full rounded-xl" />
          {badge && (
            <span className={cn("absolute left-1.5 top-1.5 max-w-[calc(100%-2.75rem)] truncate rounded-full border px-1.5 py-0.5 text-[10px] font-semibold", badge.cls)}>
              {badge.text}
            </span>
          )}
          <span className="mt-1.5 line-clamp-2 block text-[13px] font-semibold leading-tight">{item.name}</span>
          {/* Like the list view: the first brand choice, or the category when there is none. */}
          <span className={cn("mt-0.5 block truncate text-[11px]", firstBrand ? "font-medium text-primary" : "text-muted-foreground")}>
            {firstBrand ?? item.category}
          </span>
        </button>
        <StatusPicker
          value={status}
          onChange={(s) => onStatus(item, s)}
          itemName={item.name}
          className="mt-auto w-full justify-between pt-0.5 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1"
        />
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-card py-2.5 pl-3 pr-2 shadow-sm">
      <ItemThumb productId={item.productId} name={item.name} category={item.category} className="mr-0.5" />
      <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(item)} aria-label={`Open ${item.name}`}>
        <span className="block truncate text-sm font-semibold">{item.name}</span>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {cartText ? (
            <span className="font-medium text-primary">✓ {cartText}</span>
          ) : firstBrand ? (
            <span className="font-semibold text-primary">{firstBrand}</span>
          ) : (
            item.category
          )}
        </p>
        {(expText || regular) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {expText && (
              <span className={cn(
                "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                exp.state === "expired" ? "border-red-200 bg-red-50 text-red-700" : "border-orange-200 bg-orange-50 text-orange-700"
              )}>
                <CalendarClock className="h-2.5 w-2.5" />
                {expText}
              </span>
            )}
            {regular && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                <Repeat className="h-2.5 w-2.5" />
                Regular
              </span>
            )}
          </div>
        )}
      </button>
      <BrandTag itemId={item.id} itemName={item.name} onOpen={() => onBrand(item)} iconOnly />
      <StatusPicker value={status} onChange={(s) => onStatus(item, s)} itemName={item.name} />
    </div>
  )
}

// Loading skeleton
function SkeletonCard() {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-card border border-border/50 animate-pulse">
      <div className="flex-1 space-y-2">
        <div className="h-3.5 bg-muted rounded w-2/5" />
        <div className="h-2.5 bg-muted rounded w-1/4" />
      </div>
      <div className="h-7 w-20 bg-muted rounded-full" />
    </div>
  )
}

export default function Dashboard() {
  const { items, cart, cartByItem, recurringByItem, setStatus, isLoading: itemsLoading, error } = useItems()
  const { homes, currentHome, userId, accountDeletedAt, myStore, isLoading: homesLoading } = useHome()
  // Show the loading skeleton until both the home and its items are known.
  const isLoading = itemsLoading || homesLoading
  const router = useRouter()

  // Opened a family invite before having an account? Take them back to it.
  useEffect(() => {
    if (!userId) return
    const token = getPendingInvite()
    if (token) router.replace(`/invite/${token}`)
  }, [userId, router])

  // A shop owner without a home of their own goes straight to their store.
  // Signed up as a store (account_type in the sign-up data) but no shop
  // details yet: send them to the store form, not "create your home".
  const [storeAccount, setStoreAccount] = useState(false)
  useEffect(() => {
    if (homesLoading || homes.length > 0 || myStore) return
    createClient().auth.getUser().then(({ data }) => {
      if (data.user?.user_metadata?.account_type === "store") setStoreAccount(true)
    })
  }, [homesLoading, homes.length, myStore])
  const storeOnly = !homesLoading && homes.length === 0 && (Boolean(myStore) || storeAccount) && !accountDeletedAt
  useEffect(() => {
    if (storeOnly) router.replace("/store")
  }, [storeOnly, router])
  const isMobile = useIsMobile()
  const [stockInOpen, setStockInOpen] = useState(true)
  const [stockOutOpen, setStockOutOpen] = useState(true)
  const [openItemId, setOpenItemId] = useState<string | null>(null)
  const openItem = openItemId ? items.find(i => i.id === openItemId) ?? null : null
  const [brandTarget, setBrandTarget] = useState<BrandTarget | null>(null)
  const openBrands = (i: PantryItemData) => setBrandTarget({ itemId: i.id, itemName: i.name, productId: i.productId ?? null })
  const [search, setSearch] = useState("")
  const [view, setView] = useViewMode("home", "list")
  const [filter, setFilter] = useState<FilterType>("all")
  // Last status change, with Undo.
  const [toast, setToast] = useState<{ id: string; prev: StockStatus; text: string } | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const changeStatus = async (item: PantryItemData, status: StockStatus, undo = false) => {
    const prev = statusOf(item)
    if (!undo) {
      setToast({
        id: item.id,
        prev,
        text: status === "have" ? `${item.name}: back to Have` : `${item.name}: ${statusLabel(status)} · added to cart`,
      })
    } else {
      setToast(null)
    }
    try {
      await setStatus(item.id, status)
    } catch (err) {
      setToast(null)
      alert(friendlyError(err, "Could not update"))
    }
  }

  const filteredItems = useMemo(() => {
    let result = items
    if (filter === "in-stock") result = result.filter(i => i.inStock)
    if (filter === "low") result = result.filter(i => !i.inStock)
    if (filter === "expiring") result = result.filter(isExpiring)
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(i =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      )
    }
    return result
  }, [items, filter, search])

  const inStockItems = filteredItems.filter(i => i.inStock)
  const outOfStockItems = filteredItems.filter(i => !i.inStock)
  const totalItems = items.length
  const outOfStockCount = items.filter(i => !i.inStock).length
  const expiringCount = items.filter(isExpiring).length

  const filters: { label: string; value: FilterType }[] = [
    { label: "All", value: "all" },
    { label: `Needs buying${outOfStockCount ? ` (${outOfStockCount})` : ""}`, value: "low" },
    ...(expiringCount ? [{ label: `Expiring (${expiringCount})`, value: "expiring" as FilterType }] : []),
    { label: "At home", value: "in-stock" },
  ]

  if (!homesLoading && accountDeletedAt) {
    return <RestoreAccount deletedAt={accountDeletedAt} />
  }

  if (storeOnly) return null

  if (!homesLoading && homes.length === 0) {
    return <NoHomeYet />
  }

  return (
    <main className="min-h-screen pb-24">
      {/* ── Header ── */}
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border/60">
        <div className="max-w-lg mx-auto px-4 pt-4 pb-3">
          <div className="flex items-center justify-between gap-3">
            {/* Home photo (or the OneCart360 logo) + greeting */}
            <div className="flex items-center gap-3 min-w-0">
              {currentHome?.photoPath ? (
                <HomeAvatar name={currentHome.name} photoPath={currentHome.photoPath} className="h-10 w-10" />
              ) : (
                <Image
                  src="/icon-512.png"
                  alt="OneCart360"
                  width={38}
                  height={38}
                  className="h-9 w-9 shrink-0 rounded-xl"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground font-medium leading-none mb-0.5">
                  {getGreeting()} 👋
                </p>
                <h1 className="min-w-0">
                  <HomeSwitcher />
                </h1>
              </div>
            </div>

            {/* Summary badges */}
            {totalItems > 0 && (
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                  {totalItems} items
                </span>
                {outOfStockCount > 0 && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-yellow-100 text-yellow-700 border border-yellow-200">
                    {outOfStockCount} to buy
                  </span>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <Button asChild variant="outline" size="sm" className="relative h-9 w-9 p-0" aria-label={`Cart, ${cart.length} items`}>
                <Link href="/cart">
                  <ShoppingCart className="h-4 w-4" />
                  {cart.length > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                      {cart.length}
                    </span>
                  )}
                </Link>
              </Button>
              <Button asChild size="sm" className="hidden sm:inline-flex h-9 px-3 text-xs font-semibold">
                <Link href="/items">
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add Item
                </Link>
              </Button>
              <DashboardMenu />
            </div>
          </div>

          {/* Mobile summary row */}
          {totalItems > 0 && (
            <div className="flex sm:hidden items-center gap-2 mt-2">
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                {totalItems} items
              </span>
              {outOfStockCount > 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-yellow-100 text-yellow-700 border border-yellow-200">
                  {outOfStockCount} to buy
                </span>
              )}
              {cart.length > 0 && (
                <Link href="/cart" className="text-xs font-semibold px-2.5 py-1 rounded-full bg-card text-foreground border border-border">
                  {cart.length} in cart
                </Link>
              )}
            </div>
          )}
          <ModeSwitch active="home" className="mt-3" />
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-4 flex flex-col gap-4">

        <OrderRepliesBanner />

        {/* ── Search + Filter ── */}
        {!isLoading && items.length > 0 && (
          <div className="flex flex-col gap-3">
            {/* Search + list/grid */}
            <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search items..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9 pr-9 h-10 bg-card border-border/60 rounded-xl text-sm"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
              <ViewToggle value={view} onChange={setView} />
            </div>

            {/* Filter pills */}
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
              {filters.map(f => (
                <button
                  key={f.value}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    "shrink-0 whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full border transition-all duration-200",
                    filter === f.value
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-card text-muted-foreground border-border hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!isLoading && items.length > 0 && (
          <p className="-mt-1 text-xs text-muted-foreground">
            Tap <span className="font-semibold text-amber-700">Low</span> or <span className="font-semibold text-red-700">Over</span> and it goes into the cart.
          </p>
        )}

        {/* ── Loading skeletons ── */}
        {isLoading && (
          <div className="flex flex-col gap-3 mt-2">
            {[1, 2, 3, 4].map(i => <SkeletonCard key={i} />)}
          </div>
        )}

        {/* ── Error ── */}
        {error && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20">
            <p className="text-sm text-destructive font-medium">Error: {error}</p>
          </div>
        )}

        {/* ── Empty state ── */}
        {!isLoading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
            <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Package className="h-8 w-8 text-primary/60" />
            </div>
            <div>
              <p className="font-semibold text-foreground">No items yet</p>
              <p className="text-sm text-muted-foreground mt-1">
                Start adding your household essentials.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/items">
                <Plus className="h-4 w-4 mr-1" />
                Add your first item
              </Link>
            </Button>
          </div>
        )}

        {/* ── No search results ── */}
        {!isLoading && items.length > 0 && filteredItems.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center gap-2">
            <Search className="h-8 w-8 text-muted-foreground/50" />
            <p className="font-medium text-foreground">No results found</p>
            <p className="text-sm text-muted-foreground">
              Try a different search or filter.
            </p>
          </div>
        )}

        {/* ── Item sections ── */}
        {!isLoading && filteredItems.length > 0 && (
          <div className="flex flex-col gap-4">

            {/* Out of Stock */}
            {outOfStockItems.length > 0 && (
              <Collapsible open={stockOutOpen} onOpenChange={setStockOutOpen}>
                <CollapsibleTrigger asChild>
                  <button className="flex items-center justify-between w-full px-3 py-2.5 rounded-xl bg-yellow-50 border border-yellow-200 hover:bg-yellow-100 transition-colors">
                    <div className="flex items-center gap-2">
                      <PackageX className="h-4 w-4 text-yellow-600" />
                      <span className="font-semibold text-sm text-yellow-800">Needs buying</span>
                      <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-yellow-200 text-yellow-700">
                        {outOfStockItems.length}
                      </span>
                    </div>
                    <ChevronDown className={cn(
                      "h-4 w-4 text-yellow-600 transition-transform duration-200",
                      stockOutOpen && "rotate-180"
                    )} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className={cn("mt-2", view === "grid" ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "flex flex-col gap-2")}>
                    {outOfStockItems.map(item => (
                      <DashboardItemCard
                        key={item.id}
                        item={item}
                        cartLine={cartByItem.get(item.id)}
                        regular={recurringByItem.has(item.id)}
                        onStatus={changeStatus}
                        onOpen={(i) => setOpenItemId(i.id)}
                        onBrand={openBrands}
                        view={view}
                      />
                    ))}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* In Stock */}
            {inStockItems.length > 0 && (
              <Collapsible open={stockInOpen} onOpenChange={setStockInOpen}>
                <CollapsibleTrigger asChild>
                  <button className="flex items-center justify-between w-full px-3 py-2.5 rounded-xl bg-primary/8 border border-primary/15 hover:bg-primary/12 transition-colors">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-primary" />
                      <span className="font-semibold text-sm text-primary">At home</span>
                      <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary">
                        {inStockItems.length}
                      </span>
                    </div>
                    <ChevronDown className={cn(
                      "h-4 w-4 text-primary transition-transform duration-200",
                      stockInOpen && "rotate-180"
                    )} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className={cn("mt-2", view === "grid" ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "flex flex-col gap-2")}>
                    {inStockItems.map(item => (
                      <DashboardItemCard
                        key={item.id}
                        item={item}
                        cartLine={cartByItem.get(item.id)}
                        regular={recurringByItem.has(item.id)}
                        onStatus={changeStatus}
                        onOpen={(i) => setOpenItemId(i.id)}
                        onBrand={openBrands}
                        view={view}
                      />
                    ))}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        )}
      </div>

      {/* ── Floating Add Button (mobile) ── */}
      {isMobile && (
        <Link
          href="/items"
          className="fixed bottom-6 right-6 z-20 flex items-center gap-2 px-4 py-3 rounded-2xl bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 active:scale-95 transition-all duration-200 font-semibold text-sm"
          aria-label="Add item"
        >
          <Plus className="h-5 w-5" />
          Add Item
        </Link>
      )}

      {/* ── Last change, with Undo ── */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-foreground px-4 py-3 text-background shadow-lg"
        >
          <span className="min-w-0 truncate text-sm">{toast.text}</span>
          <button
            className="shrink-0 px-1 text-sm font-semibold text-emerald-300"
            onClick={() => {
              const it = items.find((i) => i.id === toast.id)
              if (it) void changeStatus(it, toast.prev, true)
            }}
          >
            Undo
          </button>
        </div>
      )}

      {/* ── Item details ── */}
      <ItemSheet item={openItem} onClose={() => setOpenItemId(null)} />
      <BrandPanel target={brandTarget} onClose={() => setBrandTarget(null)} />
    </main>
  )
}

function RestoreAccount({ deletedAt }: { deletedAt: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const removeOn = new Date(new Date(deletedAt).getTime() + 30 * 86_400_000)
    .toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })

  const restore = async () => {
    try {
      setBusy(true)
      setError(null)
      const { error } = await createClient().rpc("restore_my_account")
      if (error) throw error
      window.location.assign("/")
    } catch (err) {
      setError(friendlyError(err, "Could not restore the account"))
      setBusy(false)
    }
  }

  const logOut = async () => {
    await createClient().auth.signOut()
    window.location.assign("/")
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-sm w-full text-center flex flex-col items-center gap-4">
        <Image src="/icon-512.png" alt="OneCart360" width={64} height={64} className="h-16 w-16 rounded-xl" />
        <h1 className="text-2xl font-bold">Welcome back</h1>
        <p className="text-sm text-muted-foreground">
          You deleted your account. It will be removed for good on {removeOn}. Restore it to keep using OneCart360.
        </p>
        <Button className="w-full" onClick={restore} disabled={busy}>
          {busy ? "Restoring…" : "Restore my account"}
        </Button>
        <Button variant="ghost" className="w-full" onClick={logOut} disabled={busy}>Log out</Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </main>
  )
}

function NoHomeYet() {
  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-sm w-full text-center flex flex-col items-center gap-4">
        <Image src="/icon-512.png" alt="OneCart360" width={64} height={64} className="h-16 w-16 rounded-xl" />
        <h1 className="text-2xl font-bold">Set up your home</h1>
        <p className="text-sm text-muted-foreground">
          Create a home to start tracking what you have. You can invite your family once it is set up.
        </p>
        <Button asChild className="w-full">
          <Link href="/homes/new">
            <Plus className="h-4 w-4 mr-2" />
            Create a home
          </Link>
        </Button>
        <p className="text-xs text-muted-foreground">
          Invited by family? Open the invite link they sent you to join their home.
        </p>
      </div>
    </main>
  )
}
