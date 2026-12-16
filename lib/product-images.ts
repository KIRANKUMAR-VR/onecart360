"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { CATEGORY_IMAGES, DEFAULT_ITEM_IMAGE } from "@/lib/category-images"

// Pictures for items: the product's own picture (OneCart picks), else its
// category's, else a generic one. The product list of pictures is small and
// rarely changes, so it's loaded once and kept on the phone for offline use.

interface ImageIndex {
  byId: Record<string, string>
  byName: Record<string, string>
}

const STORE_KEY = "oc360.product-images.v2"
const MAX_AGE = 1000 * 60 * 60 * 24 // refresh daily
let index: ImageIndex | null = null
let pending: Promise<ImageIndex> | null = null
const listeners = new Set<(i: ImageIndex) => void>()

/** "Capsicum (Green)", "capsicum · green" and "Capsicum Green" all become "capsicum green". */
export const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

function readSaved(): ImageIndex | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return null
    return (JSON.parse(raw) as { at: number; index: ImageIndex }).index
  } catch {
    return null
  }
}

function savedIsFresh(): boolean {
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    return Boolean(raw && Date.now() - (JSON.parse(raw) as { at: number }).at < MAX_AGE)
  } catch {
    return false
  }
}

async function fetchIndex(): Promise<ImageIndex> {
  const { data, error } = await createClient()
    .from("products")
    .select("id, name, variant, image_url")
    .not("image_url", "is", null)
    .limit(2000)
  if (error) throw error
  const next: ImageIndex = { byId: {}, byName: {} }
  for (const p of data ?? []) {
    const url = p.image_url as string
    next.byId[p.id as string] = url
    const base = nameKey(p.name as string)
    if (p.variant) next.byName[`${base} ${nameKey(p.variant as string)}`] = url
    // The plain name points at the first variant's picture unless already set.
    if (!next.byName[base]) next.byName[base] = url
  }
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ at: Date.now(), index: next }))
  } catch {
    // Storage full or blocked: pictures are fetched again next time.
  }
  return next
}

function load(): Promise<ImageIndex> {
  if (!pending) {
    pending = fetchIndex()
      .then((i) => {
        index = i
        listeners.forEach((l) => l(i))
        return i
      })
      .catch((err) => {
        pending = null // try again later (e.g. back online)
        throw err
      })
  }
  return pending
}

/** After an admin changes a picture: forget the saved list so it's loaded again. */
export function refreshImageIndex() {
  try {
    window.localStorage.removeItem(STORE_KEY)
  } catch {
    // ignore
  }
  pending = null
  void load().catch(() => undefined)
}

export function useImageIndex(): ImageIndex | null {
  const [state, setState] = useState<ImageIndex | null>(() => (typeof window === "undefined" ? null : index ?? readSaved()))
  useEffect(() => {
    if (!index) index = readSaved()
    if (index) setState(index)
    listeners.add(setState)
    if (!index || !savedIsFresh()) void load().catch(() => undefined)
    return () => {
      listeners.delete(setState)
    }
  }, [])
  return state
}

export interface ImageFor {
  productId?: string | null
  name?: string | null
  category?: string | null
  /** A picture already known, e.g. from a product search result. */
  imageUrl?: string | null
}

export function pickImage(index: ImageIndex | null, item: ImageFor): string {
  if (item.imageUrl) return item.imageUrl
  if (index) {
    if (item.productId) {
      // A linked product with no picture of its own uses its category's picture,
      // not a look-alike by name ("Brinjal (Green)" is not the purple one).
      if (index.byId[item.productId]) return index.byId[item.productId]
    } else if (item.name) {
      const key = nameKey(item.name)
      if (index.byName[key]) return index.byName[key]
      // "Toor Dal (Regular)" → try the part before the variant.
      const base = nameKey(item.name.split(/[(·]/)[0])
      if (base && index.byName[base]) return index.byName[base]
    }
  }
  return (item.category && CATEGORY_IMAGES[item.category]) || DEFAULT_ITEM_IMAGE
}
