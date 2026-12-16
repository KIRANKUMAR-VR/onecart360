"use client"

import { useEffect, useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { getPendingInvite } from "@/lib/pending-invite"
import { createClient } from "@/lib/supabase/client"
import Link from "next/link"
import Image from "next/image"
import {
  Plus, Minus, ChevronDown, Package, PackageX,
  Search, X, AlertTriangle, ShoppingCart, CalendarClock, Repeat
} from "lucide-react"
import { useItems } from "@/contexts/items-context"
import { useIsMobile } from "@/hooks/use-mobile"
import { HomeSwitcher } from "@/components/home-switcher"
import { HomeAvatar } from "@/components/home-avatar"
import { ItemThumb } from "@/components/item-thumb"
import { ViewToggle } from "@/components/view-toggle"
import { useViewMode, type ViewMode } from "@/lib/view-mode"
import { useHome } from "@/contexts/home-context"
import { expiryLabel, expiryState, formatQuantity, stepFor } from "@/lib/catalogue"
import { DashboardMenu } from "@/components/dashboard-menu"
import { ItemSheet } from "@/components/item-sheet"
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

// Item card — tap to open the item sheet; − / + change stock straight away.
function DashboardItemCard({
  item,
  inCart,
  regular,
  onAdjust,
  onOpen,
  view = "list",
}: {
  item: PantryItemData
  inCart: boolean
  regular: boolean
  view?: ViewMode
  onAdjust: (id: string, delta: number) => Promise<void>
  onOpen: (item: PantryItemData) => void
}) {
  const [busy, setBusy] = useState(false)
  const step = stepFor(item.unit)
  const exp = expiryState(item.expiryDate, item.stockedAt)
  const expText = expiryLabel(exp.state, exp.daysLeft)

  const change = async (delta: number) => {
    try {
      setBusy(true)
      await onAdjust(item.id, delta)
    } catch (err) {
      alert(friendlyError(err, "Could not update"))
    } finally {
      setBusy(false)
    }
  }

  if (view === "grid") {
    const badge = !item.inStock
      ? { text: item.quantity <= 0 ? "Finished" : "Low", cls: "bg-yellow-100 text-yellow-800 border-yellow-200" }
      : expText
        ? { text: expText, cls: exp.state === "expired" ? "bg-red-50 text-red-700 border-red-200" : "bg-orange-50 text-orange-700 border-orange-200" }
        : inCart
          ? { text: "In cart", cls: "bg-primary/10 text-primary border-primary/20" }
          : regular
            ? { text: "Regular", cls: "bg-sky-50 text-sky-700 border-sky-200" }
            : null
    return (
      <div className={cn(
        "flex flex-col rounded-2xl border bg-card p-2 shadow-sm transition-all duration-200",
        !item.inStock ? "bg-low-stock-bg border-yellow-200" : "border-border/50",
      )}>
        <button className="relative text-left" onClick={() => onOpen(item)} aria-label={`Open ${item.name}`}>
          <ItemThumb productId={item.productId} name={item.name} category={item.category} className="aspect-square h-auto w-full rounded-xl" />
          {badge && (
            <span className={cn("absolute left-1.5 top-1.5 max-w-[85%] truncate rounded-full border px-1.5 py-0.5 text-[10px] font-semibold", badge.cls)}>
              {badge.text}
            </span>
          )}
          <span className={cn("mt-1.5 line-clamp-2 block text-[13px] font-semibold leading-tight", !item.inStock && "text-low-stock")}>{item.name}</span>
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{item.category}</span>
        </button>
        <div className="mt-auto flex items-center justify-between gap-1 pt-2">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-lg"
            onClick={() => change(-step)}
            disabled={busy || item.quantity <= 0}
            aria-label={`Used ${step} ${item.unit} of ${item.name}`}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <span className="min-w-0 truncate text-xs font-semibold">{formatQuantity(item.quantity)} {item.unit}</span>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-lg"
            onClick={() => change(step)}
            disabled={busy}
            aria-label={`Added ${step} ${item.unit} of ${item.name}`}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 pl-4 pr-2 py-3 rounded-xl bg-card shadow-sm border border-border/50 transition-all duration-200",
        !item.inStock && "bg-low-stock-bg border-yellow-200"
      )}
    >
      <ItemThumb productId={item.productId} name={item.name} category={item.category} className="-ml-1 mr-1" />
      <button
        className="flex-1 min-w-0 text-left"
        onClick={() => onOpen(item)}
        aria-label={`Open ${item.name}`}
      >
        <span className={cn("block font-semibold text-sm truncate", !item.inStock && "text-low-stock")}>
          {item.name}
        </span>
        <p className="text-xs text-muted-foreground mt-0.5 truncate">
          <span className="font-medium text-foreground/80">{formatQuantity(item.quantity)} {item.unit}</span> &middot; {item.category}
        </p>
        {(!item.inStock || expText || inCart || regular) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {!item.inStock && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200">
                <AlertTriangle className="h-2.5 w-2.5" />
                {item.quantity <= 0 ? "Finished" : "Running low"}
              </span>
            )}
            {expText && (
              <span className={cn(
                "inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border",
                exp.state === "expired" ? "bg-red-50 text-red-700 border-red-200" : "bg-orange-50 text-orange-700 border-orange-200"
              )}>
                <CalendarClock className="h-2.5 w-2.5" />
                {expText}
              </span>
            )}
            {inCart && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                <ShoppingCart className="h-2.5 w-2.5" />
                In cart
              </span>
            )}
            {regular && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                <Repeat className="h-2.5 w-2.5" />
                Regular
              </span>
            )}
          </div>
        )}
      </button>

      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 rounded-lg"
          onClick={() => change(-step)}
          disabled={busy || item.quantity <= 0}
          aria-label={`Used ${step} ${item.unit} of ${item.name}`}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 rounded-lg"
          onClick={() => change(step)}
          disabled={busy}
          aria-label={`Added ${step} ${item.unit} of ${item.name}`}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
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
  const { items, cart, cartByItem, recurringByItem, adjustQuantity, isLoading: itemsLoading, error } = useItems()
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
  const [search, setSearch] = useState("")
  const [view, setView] = useViewMode("home", "list")
  const [filter, setFilter] = useState<FilterType>("all")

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
    { label: `Running low${outOfStockCount ? ` (${outOfStockCount})` : ""}`, value: "low" },
    ...(expiringCount ? [{ label: `Expiring (${expiringCount})`, value: "expiring" as FilterType }] : []),
    { label: "In stock", value: "in-stock" },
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
                  src="/logo.png"
                  alt="OneCart360"
                  width={38}
                  height={38}
                  className="h-9 w-9 shrink-0"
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
                    {outOfStockCount} low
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
                  {outOfStockCount} running low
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
                      <span className="font-semibold text-sm text-yellow-800">Running low</span>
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
                        inCart={cartByItem.has(item.id)}
                        regular={recurringByItem.has(item.id)}
                        onAdjust={adjustQuantity}
                        onOpen={(i) => setOpenItemId(i.id)}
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
                      <span className="font-semibold text-sm text-primary">In stock</span>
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
                        inCart={cartByItem.has(item.id)}
                        regular={recurringByItem.has(item.id)}
                        onAdjust={adjustQuantity}
                        onOpen={(i) => setOpenItemId(i.id)}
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

      {/* ── Item details ── */}
      <ItemSheet item={openItem} onClose={() => setOpenItemId(null)} />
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
        <Image src="/logo.png" alt="OneCart360" width={64} height={64} className="h-16 w-16" />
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
        <Image src="/logo.png" alt="OneCart360" width={64} height={64} className="h-16 w-16" />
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
