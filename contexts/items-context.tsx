"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { createClient } from "@/lib/supabase/client"
import { useHome } from "@/contexts/home-context"
import { displayName, normaliseUnit } from "@/lib/catalogue"
import type { PantryItemData } from "@/components/pantry-item"

export interface NewItem {
  name: string
  quantity: number
  unit: string
  category?: string
  productId?: string
  /** Levels typed by the person; when absent, the grocery list's defaults are used. */
  lowLevel?: number | null
  targetLevel?: number | null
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
  lowLevel: number | null
  targetLevel: number | null
  expiryDate: string | null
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
  adjustQuantity: (id: string, delta: number) => Promise<void>
  setQuantity: (id: string, quantity: number) => Promise<void>
  saveItemSettings: (id: string, settings: ItemSettings) => Promise<void>
  saveRecurring: (itemId: string, input: RecurringInput | null) => Promise<void>
  addToCart: (input: { quantity: number; itemId?: string; productId?: string; name?: string; unit?: string }) => Promise<void>
  updateCartQuantity: (lineId: string, quantity: number) => Promise<void>
  removeFromCart: (lineId: string) => Promise<void>
  buyCartItems: (lines: { cartItemId: string; quantity: number }[], total: number | null) => Promise<void>
  categories: string[]
  addItem: (
    name: string,
    quantity: number,
    unit: string,
    category: string,
    productId?: string,
    levels?: { lowLevel: number | null; targetLevel: number | null },
  ) => Promise<void>
  addItems: (items: NewItem[]) => Promise<void>
  updateItem: (id: string, name: string, quantity: number, unit: string, category: string) => Promise<void>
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
const UNCATEGORISED = "Uncategorized"

function num(v: number | string | null): number | null {
  if (v === null || v === undefined) return null
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function toItem(row: ItemRow, categoryNames: Map<string, string>): PantryItemData {
  const quantity = num(row.quantity) ?? 0
  const lowLevel = num(row.low_level)
  const isLow = quantity <= 0 || (lowLevel !== null && quantity <= lowLevel)
  return {
    id: row.id,
    name: displayName(row.name, row.variant),
    baseName: row.name,
    variant: row.variant,
    productId: row.product_id,
    category: (row.category_id && categoryNames.get(row.category_id)) || UNCATEGORISED,
    quantity,
    unit: row.unit,
    inStock: !isLow,
    lowLevel,
    targetLevel: num(row.target_level),
    expiryDate: row.expiry_date,
    stockedAt: row.stocked_at,
  }
}

const ITEM_COLUMNS = "id, name, variant, product_id, category_id, quantity, unit, low_level, target_level, expiry_date, stocked_at"
const CART_COLUMNS = "id, item_id, product_id, name, quantity, unit, source, edited_by_hand, created_at"
const RECURRING_COLUMNS = "id, item_id, frequency, every_n_days, quantity, next_run, paused_until"

function messageOf(err: unknown, fallback: string): string {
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
    try {
      setIsLoading(true)
      setError(null)
      const supabase = createClient()
      const [catRes, itemRes, cartRes, recRes] = await Promise.all([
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
      if (catRes.error) throw catRes.error
      if (itemRes.error) throw itemRes.error
      if (cartRes.error) throw cartRes.error
      if (recRes.error) throw recRes.error
      if (homeRef.current !== homeId) return // home switched meanwhile
      const cats = (catRes.data ?? []) as CategoryRow[]
      const names = new Map(cats.map((c) => [c.id, c.name]))
      catRef.current = cats
      setCategoryRows(cats)
      setItems(((itemRes.data ?? []) as ItemRow[]).map((r) => toItem(r, names)))
      setCartRows((cartRes.data ?? []) as CartRow[])
      setRecurringRows((recRes.data ?? []) as unknown as RecurringRow[])
    } catch (err) {
      setError(messageOf(err, "Failed to load items"))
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
    levels?: { lowLevel: number | null; targetLevel: number | null },
  ) => {
    const hid = requireHome()
    const products = await fetchProducts(productId ? [productId] : [])
    const row = await buildRow({ name, quantity, unit, category, productId, ...levels }, hid, products)
    const supabase = createClient()
    const { data, error } = await supabase.from("inventory_items").insert(row).select(ITEM_COLUMNS).single()
    if (error || !data) throw new Error(messageOf(error, "Failed to add item"))
    setItems((prev) => [toItem(data as ItemRow, categoryNames), ...prev])
  }

  const addItems = async (newItems: NewItem[]) => {
    const hid = requireHome()
    if (newItems.length === 0) return
    const products = await fetchProducts(newItems.flatMap((it) => (it.productId ? [it.productId] : [])))
    const rows = []
    for (const it of newItems) rows.push(await buildRow(it, hid, products))
    const supabase = createClient()
    const { error } = await supabase.from("inventory_items").insert(rows)
    if (error) throw new Error(messageOf(error, "Failed to add items"))
    await fetchAll()
  }

  const updateItem = async (id: string, name: string, quantity: number, unit: string, category: string) => {
    const current = items.find((i) => i.id === id)
    if (!current) throw new Error("Item not found")
    const supabase = createClient()
    const changes: Record<string, unknown> = { unit: normaliseUnit(unit), updated_by: userId }
    if (name.trim() !== current.name) {
      // Renamed by hand: keep the new name as typed, without a product variant.
      changes.name = name.trim()
      changes.variant = null
    }
    if (category !== current.category) changes.category_id = await resolveCategory(category)
    const { error } = await supabase.from("inventory_items").update(changes).eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to update item"))
    if (quantity !== current.quantity) {
      const { error: qErr } = await supabase.rpc("set_item_quantity", { p_item_id: id, p_quantity: quantity })
      if (qErr) throw new Error(messageOf(qErr, "Failed to update quantity"))
    }
    await fetchAll()
  }

  const adjust = async (id: string, delta: number) => {
    const supabase = createClient()
    const { error } = await supabase.rpc("adjust_item_quantity", { p_item_id: id, p_delta: delta })
    if (error) throw new Error(messageOf(error, "Failed to change quantity"))
    await fetchAll()
  }

  const increaseQuantity = (id: string) => adjust(id, 1)
  const decreaseQuantity = (id: string) => adjust(id, -1)

  const setQuantity = async (id: string, quantity: number) => {
    const supabase = createClient()
    const { error } = await supabase.rpc("set_item_quantity", { p_item_id: id, p_quantity: Math.max(0, quantity) })
    if (error) throw new Error(messageOf(error, "Failed to update quantity"))
    await fetchAll()
  }

  const saveItemSettings = async (id: string, settings: ItemSettings) => {
    const { lowLevel, targetLevel } = settings
    if (lowLevel !== null && targetLevel !== null && targetLevel < lowLevel) {
      throw new Error("The full level should be at least the low level")
    }
    const supabase = createClient()
    const { error } = await supabase
      .from("inventory_items")
      .update({
        low_level: lowLevel,
        target_level: targetLevel,
        expiry_date: settings.expiryDate || null,
        updated_by: userId,
      })
      .eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to save settings"))
    await fetchAll()
  }

  const saveRecurring = async (itemId: string, input: RecurringInput | null) => {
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
    const supabase = createClient()
    const { error } = await supabase.rpc("add_to_cart", {
      p_home_id: hid,
      p_quantity: input.quantity,
      p_item_id: input.itemId ?? null,
      p_product_id: input.productId ?? null,
      p_name: input.name ?? null,
      p_unit: input.unit ? normaliseUnit(input.unit) : null,
    })
    if (error) throw new Error(messageOf(error, "Failed to add to cart"))
    await fetchAll()
  }

  const updateCartQuantity = async (lineId: string, quantity: number) => {
    if (!(quantity > 0)) throw new Error("Enter a quantity above zero")
    const supabase = createClient()
    const { error } = await supabase.from("cart_items").update({ quantity }).eq("id", lineId)
    if (error) throw new Error(messageOf(error, "Failed to update the cart"))
    setCartRows((prev) => prev.map((r) => (r.id === lineId ? { ...r, quantity, edited_by_hand: true } : r)))
  }

  const removeFromCart = async (lineId: string) => {
    const supabase = createClient()
    const { error } = await supabase.rpc("remove_from_cart", { p_cart_item_id: lineId })
    if (error) throw new Error(messageOf(error, "Failed to remove from cart"))
    setCartRows((prev) => prev.filter((r) => r.id !== lineId))
  }

  const buyCartItems = async (lines: { cartItemId: string; quantity: number }[], total: number | null) => {
    const hid = requireHome()
    if (lines.length === 0) throw new Error("Choose at least one item")
    const supabase = createClient()
    const { error } = await supabase.rpc("buy_cart_items", {
      p_home_id: hid,
      p_lines: lines.map((l) => ({ cart_item_id: l.cartItemId, quantity: l.quantity })),
      p_total: total,
    })
    if (error) throw new Error(messageOf(error, "Failed to mark items bought"))
    await fetchAll()
  }

  const deleteItem = async (id: string) => {
    const supabase = createClient()
    const { error } = await supabase.from("inventory_items").delete().eq("id", id)
    if (error) throw new Error(messageOf(error, "Failed to delete item"))
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  const getItem = (id: string) => items.find((item) => item.id === id)

  // Marking out of stock sets the quantity to 0; back in stock refills to the target level.
  const toggleStock = async (id: string, inStock: boolean): Promise<void> => {
    const current = items.find((i) => i.id === id)
    if (!current) return
    const quantity = inStock
      ? current.targetLevel ?? Math.max(1, (current.lowLevel ?? 0) + 1)
      : 0
    const supabase = createClient()
    const { error } = await supabase.rpc("set_item_quantity", { p_item_id: id, p_quantity: quantity })
    if (error) throw new Error(messageOf(error, "Failed to update stock status"))
    await fetchAll()
  }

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
        adjustQuantity: adjust,
        setQuantity,
        saveItemSettings,
        saveRecurring,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        buyCartItems,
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
