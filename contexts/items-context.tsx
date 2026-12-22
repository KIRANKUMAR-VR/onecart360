"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { createClient } from "@/lib/supabase/client"
import {
  enqueue, isLockError, isNetworkError, isOffline, isTempId, LOCK_MESSAGE, retryOnLock, readCache, readOutbox, tempId, writeCache, writeOutbox,
  type QueuedEntry, type QueuedOp,
} from "@/lib/offline"
import { useHome } from "@/contexts/home-context"
import { displayName, normaliseUnit, type StockStatus } from "@/lib/catalogue"
import type { PantryItemData } from "@/components/pantry-item"
import { noteOwnItemAdded } from "@/lib/suggest"

export interface NewItem {
  name: string
  quantity: number
  unit: string
  category?: string
  productId?: string
  /** Levels typed by the person; when absent, OneCart picks' defaults are used. */
  lowLevel?: number | null
  targetLevel?: number | null
  /** "When you buy" amount; when absent, the OneCart pick's usual amount. */
  buyQuantity?: number | null
}

export interface CartLine {
  id: string
  itemId: string | null
  productId: string | null
  /** Display name (the stock item's name when linked to one) */
  name: string
  quantity: number
  unit: string
  source: "low_stock" | "recurring" | "manual"
  editedByHand: boolean
  createdAt: string
}

export interface RecurringRule {
  id: string
  itemId: string
  frequency: "daily" | "weekly" | "monthly" | "every_n_days"
  everyNDays: number | null
  quantity: number
  nextRun: string
  pausedUntil: string | null
}

export interface ItemSettings {
  lowLevel?: number | null
  targetLevel?: number | null
  expiryDate: string | null
  /** "When you buy" amount */
  buyQuantity?: number | null
}

export interface RecurringInput {
  frequency: RecurringRule["frequency"]
  everyNDays: number | null
  quantity: number
  nextRun: string
  pausedUntil: string | null
}

interface ItemsContextType {
  items: PantryItemData[]
  cart: CartLine[]
  cartByItem: Map<string, CartLine>
  recurringByItem: Map<string, RecurringRule>
  /** Have, Low or Over. Low or Over puts the item in the cart; Have takes it out. */
  setStatus: (id: string, status: StockStatus) => Promise<void>
  adjustQuantity: (id: string, delta: number) => Promise<void>
  setQuantity: (id: string, quantity: number) => Promise<void>
  saveItemSettings: (id: string, settings: ItemSettings) => Promise<void>
  saveRecurring: (itemId: string, input: RecurringInput | null) => Promise<void>
  addToCart: (input: { quantity: number; itemId?: string; productId?: string; name?: string; unit?: string }) => Promise<void>
  updateCartQuantity: (lineId: string, quantity: number) => Promise<void>
  removeFromCart: (lineId: string) => Promise<void>
  buyCartItems: (lines: { cartItemId: string; quantity: number }[], total: number | null) => Promise<void>
  /** False while the phone has no connection. */
  isOnline: boolean
  /** Changes made offline that are waiting to be sent. */
  pendingCount: number
  /** Short note after offline changes were sent (or could not be). */
  syncNote: string | null
  clearSyncNote: () => void
  categories: string[]
  addItem: (
    name: string,
    quantity: number,
    unit: string,
    category: string,
    productId?: string,
    levels?: { lowLevel?: number | null; targetLevel?: number | null; buyQuantity?: number | null },
  ) => Promise<void>
  addItems: (items: NewItem[]) => Promise<void>
  /** Rename, recategorise or change the unit of the family's own item; `buyQuantity` is the "When you buy" amount. */
  updateItem: (id: string, name: string, buyQuantity: number, unit: string, category: string) => Promise<void>
  increaseQuantity: (id: string) => Promise<void>
  decreaseQuantity: (id: string) => Promise<void>
  deleteItem: (id: string) => Promise<void>
  getItem: (id: string) => PantryItemData | undefined
  toggleStock: (id: string, inStock: boolean) => Promise<void>
  refresh: () => Promise<void>
  isLoading: boolean
  error: string | null
}

interface CategoryRow {
  id: string
  name: string
  home_id: string | null
}

interface ItemRow {
  id: string
  name: string
  variant: string | null
  product_id: string | null
  category_id: string | null
  quantity: number | string
  unit: string
  low_level: number | string | null
  target_level: number | string | null
  expiry_date: string | null
  stocked_at: string | null
  stock_status: StockStatus | null
  buy_quantity: number | string | null
}

interface CartRow {
  id: string
  item_id: string | null
  product_id: string | null
  name: string
  quantity: number | string
  unit: string
  source: CartLine["source"]
  edited_by_hand: boolean
  created_at: string
}

interface RecurringRow {
  id: string
  item_id: string
  frequency: RecurringRule["frequency"]
  every_n_days: number | null
  quantity: number | string
  next_run: string
  paused_until: string | null
}

interface ProductRow {
  id: string
  name: string
  variant: string | null
  unit: string
  category_id: string
  default_low: number | string | null
  default_target: number | string | null
}

const ItemsContext = createContext<ItemsContextType | undefined>(undefined)

/** A OneCart pick's usual "When you buy" amount: the gap between its low and full levels. */
function usualBuy(product: ProductRow | null): number | null {
  if (!product) return null
  const low = num(product.default_low) ?? 0
  const target = num(product.default_target)
  return target !== null && target > low ? Number((target - low).toFixed(3)) : null
}
const UNCATEGORISED = "Uncategorized"

function num(v: number | string | null): number | null {
  if (v === null || v === undefined) return null
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** An item's status, for offline copies saved before statuses existed too. */
export function statusOf(item: PantryItemData): StockStatus {
  return item.status ?? (item.inStock ? "have" : "out")
}

/** The same item with a new quantity (sent by older screens); its status follows. */
function withQuantity(item: PantryItemData, quantity: number): PantryItemData {
  const q = Math.max(0, Number(quantity.toFixed(3)))
  const status: StockStatus = q <= 0 ? "out" : item.lowLevel != null && q <= item.lowLevel ? "low" : "have"
  return { ...item, quantity: q, status, inStock: status === "have" }
}

function withStatus(item: PantryItemData, status: StockStatus): PantryItemData {
  return { ...item, status, inStock: status === "have" }
}

/** Show a queued change on the stock list (the server repeats it when it is sent). */
function applyItems(op: QueuedOp, items: PantryItemData[]): PantryItemData[] {
  switch (op.kind) {
    case "status":
      return items.map((i) => (i.id === op.itemId ? withStatus(i, op.status) : i))
    case "adjust":
      return items.map((i) => (i.id === op.itemId ? withQuantity(i, i.quantity + op.delta) : i))
    case "set":
      return items.map((i) => (i.id === op.itemId ? withQuantity(i, op.quantity) : i))
    case "buy":
      return items.map((i) => {
        const bought = op.lines
          .filter((l) => l.itemId === i.id && l.unit === i.unit)
          .reduce((sum, l) => sum + l.quantity, 0)
        // Bought means Have, whatever the amount.
        return op.lines.some((l) => l.itemId === i.id) ? withStatus({ ...i, quantity: i.quantity + bought }, "have") : i
      })
    default:
      return items
  }
}

/** Show a queued change on the cart. Lines added offline have temporary ids, so lines are also matched by item. */
function applyCart(op: QueuedOp, cart: CartRow[], items: PantryItemData[]): CartRow[] {
  const same = (r: CartRow, lineId: string, itemId: string | null) => r.id === lineId || (itemId !== null && r.item_id === itemId)
  switch (op.kind) {
    case "status": {
      const line = cart.find((r) => r.item_id === op.itemId)
      if (op.status === "have") {
        return line && line.source === "low_stock" && !line.edited_by_hand ? cart.filter((r) => r !== line) : cart
      }
      if (line) return cart
      const item = items.find((i) => i.id === op.itemId)
      if (!item) return cart
      return [
        ...cart,
        {
          id: tempId(),
          item_id: item.id,
          product_id: item.productId ?? null,
          name: item.name,
          quantity: item.buyQuantity ?? 1,
          unit: item.unit,
          source: "low_stock",
          edited_by_hand: false,
          created_at: new Date().toISOString(),
        },
      ]
    }
    case "cartQty":
      return cart.map((r) => (same(r, op.lineId, op.itemId) ? { ...r, quantity: op.quantity, edited_by_hand: true } : r))
    case "cartRemove":
      return cart.filter((r) => !same(r, op.lineId, op.itemId))
    case "cartAdd": {
      const existing = cart.find((r) => r.item_id === op.itemId)
      if (existing) {
        return cart.map((r) => (r === existing ? { ...r, quantity: Number(num(r.quantity) ?? 0) + op.quantity, edited_by_hand: true } : r))
      }
      const item = items.find((i) => i.id === op.itemId)
      if (!item) return cart
      return [
        ...cart,
        {
          id: tempId(),
          item_id: item.id,
          product_id: item.productId ?? null,
          name: item.name,
          quantity: op.quantity,
          unit: item.unit,
          source: "manual",
          edited_by_hand: true,
          created_at: new Date().toISOString(),
        },
      ]
    }
    case "buy": {
      let next = [...cart]
      for (const l of op.lines) {
        next = next.flatMap((r) => {
          if (!same(r, l.lineId, l.itemId)) return [r]
          const left = Number(((num(r.quantity) ?? 0) - l.quantity).toFixed(3))
          return left > 0 ? [{ ...r, quantity: left }] : []
        })
      }
      return next
    }
    default:
      return cart
  }
}

function applyLocal(op: QueuedOp, items: PantryItemData[], cart: CartRow[]): [PantryItemData[], CartRow[]] {
  return [applyItems(op, items), applyCart(op, cart, items)]
}

type Supa = ReturnType<typeof createClient>

/** Find the cart line now standing for a line seen offline (its id, or the same item). */
async function findLine(supabase: Supa, homeId: string, lineId: string, itemId: string | null): Promise<string | null> {
  if (!isTempId(lineId)) {
    const { data, error } = await supabase.from("cart_items").select("id").eq("id", lineId).eq("home_id", homeId).maybeSingle()
    if (error) throw error
    if (data) return data.id as string
  }
  if (!itemId) return null
  const { data, error } = await supabase.from("cart_items").select("id").eq("home_id", homeId).eq("item_id", itemId).maybeSingle()
  if (error) throw error
  return data ? (data.id as string) : null
}

/**
 * Send one change made offline. Family members may have changed things
 * meanwhile, so each change is applied to the home as it is now:
 * - used / added stock is applied as a difference, so nobody's change is lost;
 * - a cart line someone else already removed is simply skipped;
 * - items bought offline whose cart line is gone still raise the stock.
 */
async function sendOp(supabase: Supa, entry: QueuedEntry): Promise<void> {
  const { op, homeId } = entry
  const check = (error: unknown) => {
    if (error) throw error
  }
  switch (op.kind) {
    case "status": {
      const { error } = await supabase.rpc("set_item_status", { p_item_id: op.itemId, p_status: op.status })
      return check(error)
    }
    case "adjust": {
      const { error } = await supabase.rpc("adjust_item_quantity", { p_item_id: op.itemId, p_delta: op.delta })
      return check(error)
    }
    case "set": {
      const { error } = await supabase.rpc("set_item_quantity", { p_item_id: op.itemId, p_quantity: op.quantity })
      return check(error)
    }
    case "cartAdd": {
      const { error } = await supabase.rpc("add_to_cart", { p_home_id: homeId, p_quantity: op.quantity, p_item_id: op.itemId })
      return check(error)
    }
    case "cartQty": {
      const id = await findLine(supabase, homeId, op.lineId, op.itemId)
      if (!id) return
      const { error } = await supabase.from("cart_items").update({ quantity: op.quantity }).eq("id", id)
      return check(error)
    }
    case "cartRemove": {
      const id = await findLine(supabase, homeId, op.lineId, op.itemId)
      if (!id) return
      const { error } = await supabase.rpc("remove_from_cart", { p_cart_item_id: id })
      return check(error)
    }
    case "buy": {
      const found: { cart_item_id: string; quantity: number }[] = []
      for (const l of op.lines) {
        const id = await findLine(supabase, homeId, l.lineId, l.itemId)
        if (id) {
          found.push({ cart_item_id: id, quantity: l.quantity })
        } else if (l.itemId) {
          // Its cart line is gone, but it was still bought: back to Have.
          const { error } = await supabase.rpc("set_item_status", { p_item_id: l.itemId, p_status: "have" })
          check(error)
        }
      }
      if (found.length === 0) return
      const { error } = await supabase.rpc("buy_cart_items", { p_home_id: homeId, p_lines: found, p_total: op.total })
      return check(error)
    }
  }
}

/** Offline copy of one home's data. */
interface SavedHome {
  categories: CategoryRow[]
  items: PantryItemData[]
  cart: CartRow[]
  recurring: RecurringRow[]
}

function toItem(row: ItemRow, categoryNames: Map<string, string>): PantryItemData {
  const quantity = num(row.quantity) ?? 0
  const lowLevel = num(row.low_level)
  const status: StockStatus =
    row.stock_status ?? (quantity <= 0 ? "out" : lowLevel !== null && quantity <= lowLevel ? "low" : "have")
  return {
    id: row.id,
    name: displayName(row.name, row.variant),
    baseName: row.name,
    variant: row.variant,
    productId: row.product_id,
    category: (row.category_id && categoryNames.get(row.category_id)) || UNCATEGORISED,
    quantity,
    unit: row.unit,
    inStock: status === "have",
    status,
    buyQuantity: num(row.buy_quantity),
    lowLevel,
    targetLevel: num(row.target_level),
    expiryDate: row.expiry_date,
    stockedAt: row.stocked_at,
  }
}

const ITEM_COLUMNS =
  "id, name, variant, product_id, category_id, quantity, unit, low_level, target_level, expiry_date, stocked_at, stock_status, buy_quantity"
const CART_COLUMNS = "id, item_id, product_id, name, quantity, unit, source, edited_by_hand, created_at"
const RECURRING_COLUMNS = "id, item_id, frequency, every_n_days, quantity, next_run, paused_until"

function messageOf(err: unknown, fallback: string): string {
  if (isLockError(err)) return LOCK_MESSAGE
  if (err && typeof err === "object" && "message" in err) {
    const m = String((err as { message: unknown }).message)
    if (m.includes("inventory_items_name_uq")) return "This item is already in your home. Edit it instead."
    return m
  }
  return fallback
}

export function ItemsProvider({ children }: { children: ReactNode }) {
  const { currentHome, userId } = useHome()
  const homeId = currentHome?.id ?? null
  const [items, setItems] = useState<PantryItemData[]>([])
  const [cartRows, setCartRows] = useState<CartRow[]>([])
  const [recurringRows, setRecurringRows] = useState<RecurringRow[]>([])
  const [categoryRows, setCategoryRows] = useState<CategoryRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [pendingCount, setPendingCount] = useState(0)
  const [syncNote, setSyncNote] = useState<string | null>(null)
  // Which home the data on screen belongs to (so the offline copy is never saved under the wrong home).
  const loadedHomeRef = useRef<string | null>(null)
  const syncingRef = useRef(false)
  const homeRef = useRef<string | null>(null)
  homeRef.current = homeId
  // Same list as categoryRows, updated synchronously so a bulk import creates each new category once.
  const catRef = useRef<CategoryRow[]>([])

  const categoryNames = new Map(categoryRows.map((c) => [c.id, c.name]))

  const fetchAll = useCallback(async () => {
    if (!homeId) {
      setItems([])
      setCartRows([])
      setRecurringRows([])
      setIsLoading(false)
      return
    }
    const loadSaved = (): boolean => {
      const saved = readCache<SavedHome>(`home.${homeId}`)
      if (!saved || homeRef.current !== homeId) return false
      catRef.current = saved.categories
      setCategoryRows(saved.categories)
      setItems(saved.items)
      setCartRows(saved.cart)
      setRecurringRows(saved.recurring)
      loadedHomeRef.current = homeId
      setError(null)
      return true
    }
    // No signal: show the saved copy straight away instead of waiting for requests to fail.
    if (isOffline()) {
      if (!loadSaved()) setError("You're offline and this home hasn't been opened on this phone yet.")
      setIsLoading(false)
      return
    }
    // First load of this home on this visit: show the saved copy straight away and
    // refresh it quietly, so a weak connection doesn't leave an empty screen.
    const showedSaved = loadedHomeRef.current !== homeId && loadSaved()
    if (showedSaved) setIsLoading(false)
    try {
      if (!showedSaved) setIsLoading(true)
      setError(null)
      const supabase = createClient()
      // A request can fail only because the sign-in lock was taken over (see isLockError): try again quietly.
      const [catRes, itemRes, cartRes, recRes] = await retryOnLock(async () => {
        const res = await Promise.all([
        supabase.from("categories").select("id, name, home_id").order("sort_order"),
        supabase
          .from("inventory_items")
          .select(ITEM_COLUMNS)
          .eq("home_id", homeId)
          .order("created_at", { ascending: false }),
        supabase.from("cart_items").select(CART_COLUMNS).eq("home_id", homeId).order("created_at"),
        supabase
          .from("recurring_rules")
          .select(`${RECURRING_COLUMNS}, inventory_items!inner(home_id)`)
          .eq("inventory_items.home_id", homeId),
        ])
        const lockErr = res.find((r) => r.error && isLockError(r.error))
        if (lockErr) throw lockErr.error
        return res
      })
      if (catRes.error) throw catRes.error
      if (itemRes.error) throw itemRes.error
      if (cartRes.error) throw cartRes.error
      if (recRes.error) throw recRes.error
      if (homeRef.current !== homeId) return // home switched meanwhile
      const cats = (catRes.data ?? []) as CategoryRow[]
      const names = new Map(cats.map((c) => [c.id, c.name]))
      catRef.current = cats
      setCategoryRows(cats)
      let loadedItems = ((itemRes.data ?? []) as ItemRow[]).map((r) => toItem(r, names))
      let loadedCart = (cartRes.data ?? []) as CartRow[]
      // Changes still waiting to be sent stay visible on top of the fresh data.
      for (const e of readOutbox().filter((x) => x.homeId === homeId)) {
        ;[loadedItems, loadedCart] = applyLocal(e.op, loadedItems, loadedCart)
      }
      setItems(loadedItems)
      setCartRows(loadedCart)
      setRecurringRows((recRes.data ?? []) as unknown as RecurringRow[])
      loadedHomeRef.current = homeId
    } catch (err) {
      if (isNetworkError(err)) {
        // Signal dropped during loading: show the saved copy.
        if (!loadSaved()) setError("You're offline and this home hasn't been opened on this phone yet.")
      } else {
        setError(messageOf(err, "Failed to load items"))
      }
    } finally {
      setIsLoading(false)
    }
  }, [homeId])

  useEffect(() => {
    void fetchAll()
  }, [fetchAll])

  // Family members change stock too: refresh when the app comes back into view.
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") void fetchAll()
    }
    document.addEventListener("visibilitychange", onFocus)
    return () => document.removeEventListener("visibilitychange", onFocus)
  }, [fetchAll])

  // Keep an offline copy of what is on screen, including changes made offline.
  useEffect(() => {
    if (!homeId || loadedHomeRef.current !== homeId) return
    writeCache(`home.${homeId}`, { categories: categoryRows, items, cart: cartRows, recurring: recurringRows })
  }, [homeId, categoryRows, items, cartRows, recurringRows])

  // Online / offline.
  useEffect(() => {
    const update = () => setIsOnline(!isOffline())
    update()
    setPendingCount(readOutbox().length)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])

  // Live updates: when anyone in the home changes stock, the cart or regular
  // items, reload (debounced so a burst of changes means one reload).
  useEffect(() => {
    if (!homeId || !isOnline) return
    const supabase = createClient()
    let timer: ReturnType<typeof setTimeout> | null = null
    const refresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (!syncingRef.current) void fetchAll()
      }, 400)
    }
    const channel = supabase
      .channel(`home-${homeId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "inventory_items", filter: `home_id=eq.${homeId}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "inventory_items", filter: `home_id=eq.${homeId}` }, refresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "inventory_items" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cart_items", filter: `home_id=eq.${homeId}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cart_items", filter: `home_id=eq.${homeId}` }, refresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "cart_items" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "recurring_rules" }, refresh)
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [homeId, isOnline, fetchAll])

  // Send changes made offline, in the order they were made.
  const syncOutbox = useCallback(async () => {
    if (syncingRef.current || isOffline()) return
    const queue = readOutbox()
    if (queue.length === 0) return
    syncingRef.current = true
    const supabase = createClient()
    let sent = 0
    const problems: string[] = []
    let remaining = [...queue]
    try {
      for (const entry of queue) {
        try {
          await sendOp(supabase, entry)
          sent += 1
        } catch (err) {
          if (isNetworkError(err)) break // signal dropped again: keep the rest for later
          problems.push(messageOf(err, "a change could not be saved"))
        }
        remaining = remaining.filter((e) => e.id !== entry.id)
        writeOutbox(remaining)
      }
    } finally {
      syncingRef.current = false
      setPendingCount(readOutbox().length)
    }
    if (sent || problems.length) {
      setSyncNote(
        problems.length
          ? `${sent} offline change${sent === 1 ? "" : "s"} saved; ${problems.length} could not be saved (${problems[0]}).`
          : `${sent} offline change${sent === 1 ? "" : "s"} saved.`,
      )
      await fetchAll()
    }
  }, [fetchAll])

  // Back online: send what was changed offline, then load the latest.
  const wasOnline = useRef(true)
  useEffect(() => {
    if (!isOnline) {
      wasOnline.current = false
      return
    }
    const reconnected = !wasOnline.current
    wasOnline.current = true
    void syncOutbox().then(() => {
      if (reconnected) void fetchAll()
    })
  }, [isOnline, syncOutbox, fetchAll])

  /** Queue a change made offline and show it straight away. */
  const queueOffline = (op: QueuedOp) => {
    const hid = requireHome()
    enqueue(hid, op)
    setPendingCount(readOutbox().length)
    const itemsNow = items
    setItems((prev) => applyItems(op, prev))
    setCartRows((prev) => applyCart(op, prev, itemsNow))
  }

  /** Run online, or queue when offline / the connection drops mid-call. */
  const runOrQueue = async (op: QueuedOp, online: () => Promise<void>) => {
    if (isOffline()) {
      queueOffline(op)
      return
    }
    try {
      // A change that failed only because the sign-in lock was taken over is tried again,
      // and if it still can't go through it waits in the outbox like an offline change.
      await retryOnLock(online)
    } catch (err) {
      if (isNetworkError(err) || isLockError(err)) queueOffline(op)
      else throw err
    }
  }

  const needsConnection = () => {
    if (isOffline()) throw new Error("You're offline. This needs a connection — try again when you're back online.")
  }

  const requireHome = (): string => {
    if (!homeId) throw new Error("Create or choose a home first")
    return homeId
  }

  // Find a category by name (template or this home's own); create a home category if new.
  const resolveCategory = async (name: string | undefined): Promise<string | null> => {
    const wanted = (name ?? "").trim()
    if (!wanted || wanted === UNCATEGORISED || wanted === "Others") return null
    const hid = requireHome()
    const found = catRef.current.find(
      (c) => c.name.toLowerCase() === wanted.toLowerCase() && (c.home_id === null || c.home_id === hid),
    )
    if (found) return found.id
    const supabase = createClient()
    const { data, error } = await supabase
      .from("categories")
      .insert({ home_id: hid, name: wanted })
      .select("id, name, home_id")
      .single()
    if (error || !data) return null
    catRef.current = [...catRef.current, data as CategoryRow]
    setCategoryRows(catRef.current)
    return (data as CategoryRow).id
  }

  const fetchProducts = async (ids: string[]): Promise<Map<string, ProductRow>> => {
    const unique = Array.from(new Set(ids))
    if (unique.length === 0) return new Map()
    const supabase = createClient()
    const { data } = await supabase
      .from("products")
      .select("id, name, variant, unit, category_id, default_low, default_target")
      .in("id", unique)
    return new Map(((data ?? []) as ProductRow[]).map((p) => [p.id, p]))
  }

  const buildRow = async (input: NewItem, hid: string, products: Map<string, ProductRow>) => {
    const product = input.productId ? products.get(input.productId) ?? null : null
    const categoryId = product ? product.category_id : await resolveCategory(input.category)
    return {
      home_id: hid,
      product_id: product?.id ?? null,
      name: product ? product.name : input.name.trim(),
      variant: product?.variant ?? null,
      category_id: categoryId,
      quantity: Math.max(0, input.quantity),
      unit: normaliseUnit(product ? product.unit : input.unit),
      low_level: input.lowLevel !== undefined ? input.lowLevel : product ? num(product.default_low) : null,
      target_level: input.targetLevel !== undefined ? input.targetLevel : product ? num(product.default_target) : null,
      buy_quantity: input.buyQuantity ?? usualBuy(product),
      created_by: userId,
      updated_by: userId,
    }
  }

  const addItem = async (
    name: string,
    quantity: number,
    unit: string,
    category: string,
    productId?: string,
    levels?: { lowLevel?: number | null; targetLevel?: number | null; buyQuantity?: number | null },
  ) => {
    needsConnection()
    const hid = requireHome()
    const products = await fetchProducts(productId ? [productId] : [])
    const row = await buildRow({ name, quantity, unit, category, productId, ...levels }, hid, products)
    const supabase = createClient()
    const { data, error } = await supabase.from("inventory_items").insert(row).select(ITEM_COLUMNS).single()
    if (error || !data) throw new Error(messageOf(error, "Failed to add item"))
    setItems((prev) => [toItem(data as ItemRow, categoryNames), ...prev])
    if (!productId) noteOwnItemAdded()
  }

  const addItems = async (newItems: NewItem[]) => {
    needsConnection()
    const hid = requireHome()
    if (newItems.length === 0) return
    const products = await fetchProducts(newItems.flatMap((it) => (it.productId ? [it.productId] : [])))
    const rows = []
    for (const it of newItems) rows.push(await buildRow(it, hid, products))
    const supabase = createClient()
    const { error } = await supabase.from("inventory_items").insert(rows)
    if (error) throw new Error(messageOf(error, "Failed to add items"))
    await fetchAll()
    if (newItems.some((it) => !it.productId)) noteOwnItemAdded()
  }

  const updateItem = async (id: string, name: string, buyQuantity: number, unit: string, category: string) => {
    needsConnection()
    const current = items.find((i) => i.id === id)
    if (!current) throw new Error("Item not found")
    // OneCart picks keep their name, category and unit.
    if (current.productId) throw new Error("Items from OneCart picks can't be renamed or changed.")
    const supabase = createClient()
    const changes: Record<string, unknown> = { unit: normaliseUnit(unit), updated_by: userId }
    if (name.trim() !== current.name) {
      // Renamed by hand: keep the new name as typed, without a product variant.
      changes.name = name.trim()
      changes.variant = null
    }
    if (category !== current.category) changes.category_id = await resolveCategory(category)
    if (buyQuantity > 0 && buyQuantity !== current.buyQuantity) changes.buy_quantity = buyQuantity
    const { error } = await supabase.from("inventory_items").update(changes).eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to update item"))
    await fetchAll()
  }

  const adjust = (id: string, delta: number) =>
    runOrQueue({ kind: "adjust", itemId: id, delta }, async () => {
      const supabase = createClient()
      const { error } = await supabase.rpc("adjust_item_quantity", { p_item_id: id, p_delta: delta })
      if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to change quantity"))
      await fetchAll()
    })

  const increaseQuantity = (id: string) => adjust(id, 1)
  const decreaseQuantity = (id: string) => adjust(id, -1)

  const setQuantity = (id: string, quantity: number) =>
    runOrQueue({ kind: "set", itemId: id, quantity: Math.max(0, quantity) }, async () => {
      const supabase = createClient()
      const { error } = await supabase.rpc("set_item_quantity", { p_item_id: id, p_quantity: Math.max(0, quantity) })
      if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to update quantity"))
      await fetchAll()
    })

  const saveItemSettings = async (id: string, settings: ItemSettings) => {
    needsConnection()
    const { lowLevel, targetLevel, buyQuantity } = settings
    if (lowLevel != null && targetLevel != null && targetLevel < lowLevel) {
      throw new Error("The full level should be at least the low level")
    }
    if (buyQuantity !== undefined && buyQuantity !== null && !(buyQuantity > 0)) {
      throw new Error("Enter how much you buy (more than 0)")
    }
    const changes: Record<string, unknown> = { expiry_date: settings.expiryDate || null, updated_by: userId }
    if (lowLevel !== undefined) changes.low_level = lowLevel
    if (targetLevel !== undefined) changes.target_level = targetLevel
    if (buyQuantity !== undefined) changes.buy_quantity = buyQuantity
    const supabase = createClient()
    const { error } = await supabase.from("inventory_items").update(changes).eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to save settings"))
    await fetchAll()
  }

  const saveRecurring = async (itemId: string, input: RecurringInput | null) => {
    needsConnection()
    const supabase = createClient()
    if (!input) {
      const { error } = await supabase.from("recurring_rules").delete().eq("item_id", itemId)
      if (error) throw new Error(messageOf(error, "Failed to stop the regular item"))
    } else {
      if (!(input.quantity > 0)) throw new Error("Enter a quantity above zero")
      if (input.frequency === "every_n_days" && !(input.everyNDays && input.everyNDays > 0)) {
        throw new Error("Enter how many days apart")
      }
      const { error } = await supabase.from("recurring_rules").upsert(
        {
          item_id: itemId,
          frequency: input.frequency,
          every_n_days: input.frequency === "every_n_days" ? input.everyNDays : null,
          quantity: input.quantity,
          next_run: input.nextRun,
          paused_until: input.pausedUntil,
          created_by: userId,
        },
        { onConflict: "item_id" },
      )
      if (error) throw new Error(messageOf(error, "Failed to save the regular item"))
    }
    await fetchAll()
  }

  const addToCart = async (input: { quantity: number; itemId?: string; productId?: string; name?: string; unit?: string }) => {
    const hid = requireHome()
    const online = async () => {
      const supabase = createClient()
      const { error } = await supabase.rpc("add_to_cart", {
        p_home_id: hid,
        p_quantity: input.quantity,
        p_item_id: input.itemId ?? null,
        p_product_id: input.productId ?? null,
        p_name: input.name ?? null,
        p_unit: input.unit ? normaliseUnit(input.unit) : null,
      })
      if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to add to cart"))
      await fetchAll()
    }
    // Items already at home can be added offline; new things need a connection.
    if (input.itemId) return runOrQueue({ kind: "cartAdd", itemId: input.itemId, quantity: input.quantity }, online)
    needsConnection()
    return online()
  }

  const lineItem = (lineId: string) => cartRows.find((r) => r.id === lineId)?.item_id ?? null

  const updateCartQuantity = async (lineId: string, quantity: number) => {
    if (!(quantity > 0)) throw new Error("Enter a quantity above zero")
    const op: QueuedOp = { kind: "cartQty", lineId, itemId: lineItem(lineId), quantity }
    if (isTempId(lineId)) return queueOffline(op)
    return runOrQueue(op, async () => {
      const supabase = createClient()
      const { error } = await supabase.from("cart_items").update({ quantity }).eq("id", lineId)
      if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to update the cart"))
      setCartRows((prev) => prev.map((r) => (r.id === lineId ? { ...r, quantity, edited_by_hand: true } : r)))
    })
  }

  // Taking a Low or Over item out of the cart means it isn't needed: it goes
  // back to Have, so it also leaves "Needs buying" on the home screen.
  const removeFromCart = async (lineId: string) => {
    const itemId = lineItem(lineId)
    const item = itemId ? items.find((i) => i.id === itemId) : undefined
    const backToHave = item !== undefined && statusOf(item) !== "have"
    const op: QueuedOp = { kind: "cartRemove", lineId, itemId }
    if (isTempId(lineId)) {
      queueOffline(op)
    } else {
      await runOrQueue(op, async () => {
        const supabase = createClient()
        const { error } = await supabase.rpc("remove_from_cart", { p_cart_item_id: lineId })
        if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to remove from cart"))
        setCartRows((prev) => prev.filter((r) => r.id !== lineId))
      })
    }
    if (backToHave && itemId) await setStatus(itemId, "have")
  }

  const buyCartItems = async (lines: { cartItemId: string; quantity: number }[], total: number | null) => {
    const hid = requireHome()
    if (lines.length === 0) throw new Error("Choose at least one item")
    const op: QueuedOp = {
      kind: "buy",
      total,
      lines: lines.map((l) => {
        const row = cartRows.find((r) => r.id === l.cartItemId)
        return { lineId: l.cartItemId, itemId: row?.item_id ?? null, quantity: l.quantity, unit: row?.unit ?? "", name: row?.name ?? "" }
      }),
    }
    if (lines.some((l) => isTempId(l.cartItemId))) return queueOffline(op)
    return runOrQueue(op, async () => {
      const supabase = createClient()
      const { error } = await supabase.rpc("buy_cart_items", {
        p_home_id: hid,
        p_lines: lines.map((l) => ({ cart_item_id: l.cartItemId, quantity: l.quantity })),
        p_total: total,
      })
      if (error) throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to mark items bought"))
      await fetchAll()
    })
  }

  const deleteItem = async (id: string) => {
    needsConnection()
    const supabase = createClient()
    const { error } = await supabase.from("inventory_items").delete().eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to delete item"))
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  const getItem = (id: string) => items.find((item) => item.id === id)

  const setStatus = (id: string, status: StockStatus) =>
    runOrQueue({ kind: "status", itemId: id, status }, async () => {
      // Show it straight away; the server sends the same result back.
      const itemsNow = items
      setItems((prev) => applyItems({ kind: "status", itemId: id, status }, prev))
      setCartRows((prev) => applyCart({ kind: "status", itemId: id, status }, prev, itemsNow))
      const supabase = createClient()
      const { error } = await supabase.rpc("set_item_status", { p_item_id: id, p_status: status })
      if (error) {
        if (!isNetworkError(error) && !isLockError(error)) await fetchAll()
        throw isNetworkError(error) || isLockError(error) ? error : new Error(messageOf(error, "Failed to update the item"))
      }
      await fetchAll()
    })

  // In stock = Have; out of stock = Over.
  const toggleStock = (id: string, inStock: boolean): Promise<void> => setStatus(id, inStock ? "have" : "out")

  const itemNames = new Map(items.map((i) => [i.id, i.name]))
  const cart: CartLine[] = cartRows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    productId: r.product_id,
    name: (r.item_id && itemNames.get(r.item_id)) || r.name,
    quantity: num(r.quantity) ?? 0,
    unit: r.unit,
    source: r.source,
    editedByHand: r.edited_by_hand,
    createdAt: r.created_at,
  }))
  const cartByItem = new Map(cart.flatMap((l) => (l.itemId ? [[l.itemId, l] as const] : [])))
  const recurringByItem = new Map(
    recurringRows.map((r) => [
      r.item_id,
      {
        id: r.id,
        itemId: r.item_id,
        frequency: r.frequency,
        everyNDays: r.every_n_days,
        quantity: num(r.quantity) ?? 0,
        nextRun: r.next_run,
        pausedUntil: r.paused_until,
      } satisfies RecurringRule,
    ]),
  )

  const categories = Array.from(
    new Set(categoryRows.filter((c) => c.home_id === null || c.home_id === homeId).map((c) => c.name)),
  )

  return (
    <ItemsContext.Provider
      value={{
        items,
        cart,
        cartByItem,
        recurringByItem,
        setStatus,
        adjustQuantity: adjust,
        setQuantity,
        saveItemSettings,
        saveRecurring,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        buyCartItems,
        isOnline,
        pendingCount,
        syncNote,
        clearSyncNote: () => setSyncNote(null),
        categories,
        addItem,
        addItems,
        updateItem,
        increaseQuantity,
        decreaseQuantity,
        deleteItem,
        getItem,
        toggleStock,
        refresh: fetchAll,
        isLoading,
        error,
      }}
    >
      {children}
    </ItemsContext.Provider>
  )
}

export function useItems() {
  const context = useContext(ItemsContext)
  if (context === undefined) {
    throw new Error("useItems must be used within an ItemsProvider")
  }
  return context
}
