"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"

// Home photos live in the private "home-photos" bucket; members get a
// short-lived link. Links are cached for the session so screens don't
// ask again on every render.

const BUCKET = "home-photos"
const LINK_SECONDS = 60 * 60 * 12
const cache = new Map<string, { url: string; expires: number }>()

function cached(path: string): string | null {
  const hit = cache.get(path)
  if (hit && hit.expires > Date.now()) return hit.url
  try {
    const raw = window.sessionStorage.getItem(`home-photo:${path}`)
    if (raw) {
      const saved = JSON.parse(raw) as { url: string; expires: number }
      if (saved.expires > Date.now()) {
        cache.set(path, saved)
        return saved.url
      }
    }
  } catch {
    // sessionStorage can be unavailable (private mode); the link is fetched again.
  }
  return null
}

export function useHomePhotoUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (path && typeof window !== "undefined" ? cached(path) : null))

  useEffect(() => {
    if (!path) {
      setUrl(null)
      return
    }
    const hit = cached(path)
    if (hit) {
      setUrl(hit)
      return
    }
    let live = true
    createClient()
      .storage.from(BUCKET)
      .createSignedUrl(path, LINK_SECONDS)
      .then(({ data }) => {
        if (!live || !data?.signedUrl) return
        // Refresh a little before the link stops working.
        const entry = { url: data.signedUrl, expires: Date.now() + (LINK_SECONDS - 600) * 1000 }
        cache.set(path, entry)
        try {
          window.sessionStorage.setItem(`home-photo:${path}`, JSON.stringify(entry))
        } catch {
          // ignore
        }
        setUrl(data.signedUrl)
      })
      .catch(() => {
        // Offline or no access: the avatar shows the home's first letter.
      })
    return () => {
      live = false
    }
  }, [path])

  return url
}

/** Centre-crops a photo to a square and shrinks it to 512px JPEG. */
export async function squarePhoto(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("That file isn't a photo we can use."))
      el.src = src
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const out = Math.min(512, side)
    const canvas = document.createElement("canvas")
    canvas.width = out
    canvas.height = out
    canvas
      .getContext("2d")
      ?.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    if (!blob) throw new Error("That photo couldn't be used. Try another.")
    return blob
  } finally {
    URL.revokeObjectURL(src)
  }
}

export async function uploadHomePhoto(homeId: string, file: File, oldPath: string | null): Promise<string> {
  const supabase = createClient()
  const blob = await squarePhoto(file)
  const path = `${homeId}/${crypto.randomUUID()}.jpg`
  const { error: upError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false })
  if (upError) throw upError
  const { error } = await supabase.from("homes").update({ photo_path: path }).eq("id", homeId)
  if (error) {
    await supabase.storage.from(BUCKET).remove([path])
    throw error
  }
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]).catch(() => undefined)
  return path
}

export async function removeHomePhoto(homeId: string, path: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase.from("homes").update({ photo_path: null }).eq("id", homeId)
  if (error) throw error
  await supabase.storage.from(BUCKET).remove([path]).catch(() => undefined)
}
