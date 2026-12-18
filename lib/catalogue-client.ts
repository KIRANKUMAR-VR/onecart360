"use client"

import { createClient } from "@/lib/supabase/client"
import { displayName } from "@/lib/catalogue"

/** One OneCart pick, as the browse screens show it. */
export interface CatalogueProduct {
  id: string
  name: string
  unit: string
  category: string
  imageUrl: string | null
  /** Usual amount to buy: the gap between the pick's low and full levels (null if unknown) */
  usualBuy: number | null
}

// OneCart picks rarely change: load them once per visit.
let catalogueCache: Promise<CatalogueProduct[]> | null = null

export function loadCatalogue(): Promise<CatalogueProduct[]> {
  if (!catalogueCache) {
    catalogueCache = (async () => {
      const supabase = createClient()
      const { data, error } = await supabase
        .from("products")
        .select("id, name, variant, unit, image_url, default_low, default_target, categories(name, sort_order)")
        .eq("is_active", true)
        .order("name")
      if (error) {
        catalogueCache = null
        throw error
      }
      type Cat = { name: string; sort_order: number | null }
      type Row = {
        id: string
        name: string
        variant: string | null
        unit: string
        image_url: string | null
        default_low: number | string | null
        default_target: number | string | null
        categories: Cat | Cat[] | null
      }
      const rows = (data ?? []) as Row[]
      const withOrder = rows.map((r) => {
        const cat = Array.isArray(r.categories) ? r.categories[0] : r.categories
        const low = Number(r.default_low ?? 0)
        const target = Number(r.default_target ?? 0)
        return {
          id: r.id,
          name: displayName(r.name, r.variant),
          unit: r.unit,
          category: cat?.name ?? "Others",
          imageUrl: r.image_url,
          usualBuy: target > low ? Number((target - low).toFixed(3)) : null,
          order: cat?.sort_order ?? 999,
        }
      })
      withOrder.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      return withOrder.map(({ order: _order, ...p }) => p)
    })()
  }
  return catalogueCache
}
