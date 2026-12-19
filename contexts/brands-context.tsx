"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createClient } from "@/lib/supabase/client"
import { useHome } from "@/contexts/home-context"

/** Where a brand choice is bought. null = any shop. */
export const SHOPS = ["BigBasket", "Zepto", "Blinkit", "Amazon", "Local store"] as const

export interface Brand {
  id: string
  name: string
  /** Sold by one shop only, e.g. BB Royal → BigBasket. */
  shopOnly: string | null
  status: "approved" | "pending" | "rejected"
}

export interface BrandChoice {
  choice: number
  brand: Brand
  shop: string | null
}

interface BrandsContextValue {
  /** The home's choices per item, ranked 1–3. */
  choicesByItem: Map<string, BrandChoice[]>
  /** Brands for a OneCart product, most picked first. Cached per product. */
  productBrands: (productId: string) => Promise<Brand[]>
  /** Brands of other products in the same category, most common first (not the product's own). */
  relatedBrands: (productId: string) => Promise<Brand[]>
  /** All approved brands (for searching beyond the product's list). Loaded once. */
  allBrands: () => Promise<Brand[]>
  /** Replaces an item's choices (up to 3, in order). */
  saveChoices: (itemId: string, picks: { brandId: string; shop: string | null }[]) => Promise<void>
  /** Finds a brand by name, or adds it as waiting for approval. */
  addOwnBrand: (name: string) => Promise<Brand>
}

const BrandsContext = createContext<BrandsContextValue | null>(null)

type BrandRow = { id: string; name: string; shop_only: string | null; status: Brand["status"] }
const toBrand = (r: BrandRow): Brand => ({ id: r.id, name: r.name, shopOnly: r.shop_only, status: r.status })

export function BrandsProvider({ children }: { children: ReactNode }) {
  const { currentHome } = useHome()
  const homeId = currentHome?.id ?? null
  const [choicesByItem, setChoicesByItem] = useState<Map<string, BrandChoice[]>>(new Map())
  const productCache = useRef(new Map<string, Promise<Brand[]>>())
  const allCache = useRef<Promise<Brand[]> | null>(null)

  const load = useCallback(async () => {
    if (!homeId) return setChoicesByItem(new Map())
    const supabase = createClient()
    const { data, error } = await supabase
      .from("item_brand_choices")
      .select("item_id, choice, shop, brands(id, name, shop_only, status), inventory_items!inner(home_id)")
      .eq("inventory_items.home_id", homeId)
      .order("choice")
    if (error) return // brands are extra; the rest of the app works without them
    const map = new Map<string, BrandChoice[]>()
    for (const row of (data ?? []) as unknown as { item_id: string; choice: number; shop: string | null; brands: BrandRow | null }[]) {
      if (!row.brands) continue
      const list = map.get(row.item_id) ?? []
      list.push({ choice: row.choice, shop: row.shop, brand: toBrand(row.brands) })
      map.set(row.item_id, list)
    }
    setChoicesByItem(map)
  }, [homeId])

  useEffect(() => {
    void load()
    // Pick up other family members' changes when the app comes back to the front.
    const onShow = () => {
      if (document.visibilityState === "visible") void load()
    }
    document.addEventListener("visibilitychange", onShow)
    return () => document.removeEventListener("visibilitychange", onShow)
  }, [load])

  const productBrands = useCallback((productId: string) => {
    const cached = productCache.current.get(productId)
    if (cached) return cached
    const p = (async () => {
      const { data, error } = await createClient()
        .from("product_brands")
        .select("rank, pick_count, brands(id, name, shop_only, status)")
        .eq("product_id", productId)
        .order("pick_count", { ascending: false })
        .order("rank")
      if (error) throw error
      return ((data ?? []) as unknown as { brands: BrandRow | null }[]).flatMap((r) => (r.brands ? [toBrand(r.brands)] : []))
    })()
    p.catch(() => productCache.current.delete(productId))
    productCache.current.set(productId, p)
    return p
  }, [])

  const relatedCache = useRef(new Map<string, Promise<Brand[]>>())
  const relatedBrands = useCallback((productId: string) => {
    const cached = relatedCache.current.get(productId)
    if (cached) return cached
    const p = (async () => {
      const supabase = createClient()
      const { data: prod, error: prodError } = await supabase.from("products").select("category_id").eq("id", productId).single()
      if (prodError || !prod?.category_id) return []
      const { data, error } = await supabase
        .from("product_brands")
        .select("product_id, brands(id, name, shop_only, status), products!inner(category_id)")
        .eq("products.category_id", prod.category_id)
        .limit(5000)
      if (error) throw error
      const count = new Map<string, { brand: Brand; n: number }>()
      for (const r of (data ?? []) as unknown as { product_id: string; brands: BrandRow | null }[]) {
        if (!r.brands || r.product_id === productId) continue
        const hit = count.get(r.brands.id)
        if (hit) hit.n += 1
        else count.set(r.brands.id, { brand: toBrand(r.brands), n: 1 })
      }
      return Array.from(count.values())
        .sort((a, b) => b.n - a.n || a.brand.name.localeCompare(b.brand.name))
        .map((x) => x.brand)
    })()
    p.catch(() => relatedCache.current.delete(productId))
    relatedCache.current.set(productId, p)
    return p
  }, [])

  const allBrands = useCallback(() => {
    if (allCache.current) return allCache.current
    const p = (async () => {
      const { data, error } = await createClient()
        .from("brands")
        .select("id, name, shop_only, status")
        .eq("status", "approved")
        .order("name")
        .limit(5000)
      if (error) throw error
      return ((data ?? []) as BrandRow[]).map(toBrand)
    })()
    p.catch(() => (allCache.current = null))
    allCache.current = p
    return p
  }, [])

  const saveChoices = useCallback(
    async (itemId: string, picks: { brandId: string; shop: string | null }[]) => {
      const supabase = createClient()
      const next = picks.slice(0, 3).map((p, i) => ({ item_id: itemId, choice: i + 1, brand_id: p.brandId, shop: p.shop }))
      const before = choicesByItem.get(itemId) ?? []
      const sameBrands = before.length === next.length && before.every((c, i) => c.brand.id === next[i].brand_id)
      if (sameBrands) {
        // Only the shops changed: update in place, so the brands aren't counted as picked again.
        for (const row of next) {
          if (before[row.choice - 1].shop === row.shop) continue
          const { error } = await supabase
            .from("item_brand_choices")
            .update({ shop: row.shop })
            .eq("item_id", itemId)
            .eq("choice", row.choice)
          if (error) throw error
        }
      } else {
        const { error: delError } = await supabase.from("item_brand_choices").delete().eq("item_id", itemId)
        if (delError) throw delError
        if (next.length) {
          const { error } = await supabase.from("item_brand_choices").insert(next)
          if (error) {
            // Put the old choices back so the item isn't left with none.
            if (before.length) {
              await supabase
                .from("item_brand_choices")
                .insert(before.map((c) => ({ item_id: itemId, choice: c.choice, brand_id: c.brand.id, shop: c.shop })))
            }
            await load()
            throw error
          }
        }
      }
      await load()
    },
    [load, choicesByItem],
  )

  const addOwnBrand = useCallback(async (raw: string) => {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 80)
    if (!name) throw new Error("Type the brand name.")
    const supabase = createClient()
    // Already there (approved, or one this person added before)?
    const { data: found } = await supabase
      .from("brands")
      .select("id, name, shop_only, status")
      .ilike("name", name.replace(/[%_\\]/g, (c) => `\\${c}`))
      .limit(1)
    if (found && found.length) return toBrand(found[0] as BrandRow)
    const { data, error } = await supabase
      .from("brands")
      .insert({ name, status: "pending" })
      .select("id, name, shop_only, status")
      .single()
    if (error) {
      if (error.code === "23505") throw new Error(`“${name}” is already waiting for approval from someone else. Pick another for now.`)
      throw error
    }
    return toBrand(data as BrandRow)
  }, [])

  const value = useMemo(
    () => ({ choicesByItem, productBrands, relatedBrands, allBrands, saveChoices, addOwnBrand }),
    [choicesByItem, productBrands, relatedBrands, allBrands, saveChoices, addOwnBrand],
  )
  return <BrandsContext.Provider value={value}>{children}</BrandsContext.Provider>
}

export function useBrands() {
  const ctx = useContext(BrandsContext)
  if (!ctx) throw new Error("useBrands must be used within a BrandsProvider")
  return ctx
}
