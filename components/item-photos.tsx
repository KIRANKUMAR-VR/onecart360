"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ImagePlus, Loader2, Lock, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { friendlyError } from "@/lib/offline"
import { useAppSettings } from "@/lib/app-settings"

const BUCKET = "item-photos"
const MAX_SIDE = 1280

interface Photo {
  id: string
  path: string
  /** A local blob: URL. Photos are downloaded with the member's sign-in, so no shareable link exists. */
  src: string | null
}

/** Shrinks a photo to at most 1280px on its longest side, as WebP (JPEG if the browser can't make WebP). */
async function shrink(file: File): Promise<{ blob: Blob; type: string; ext: string }> {
  const src = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("That file isn't a picture we can use."))
      el.src = src
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height)
    const webp = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82))
    if (webp && webp.type === "image/webp") return { blob: webp, type: "image/webp", ext: "webp" }
    const jpg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))
    if (!jpg) throw new Error("That picture couldn't be used. Try another.")
    return { blob: jpg, type: "image/jpeg", ext: "jpg" }
  } finally {
    URL.revokeObjectURL(src)
  }
}

/** Removes an item's photo files. Best effort: used before an item is deleted. */
export async function removeItemPhotoFiles(itemId: string) {
  const supabase = createClient()
  const { data } = await supabase.from("item_photos").select("path").eq("item_id", itemId)
  const paths = (data ?? []).map((r) => r.path as string)
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
}

/** Item sheet › custom photos of this item, seen only by people in the home. */
export function ItemPhotos({ homeId, itemId, itemName }: { homeId: string; itemId: string; itemName: string }) {
  const MAX_ITEM_PHOTOS = useAppSettings().item_photos_max
  const input = useRef<HTMLInputElement>(null)
  const urls = useRef<string[]>([])
  const [photos, setPhotos] = useState<Photo[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Photo | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const toUrl = (blob: Blob) => {
    const u = URL.createObjectURL(blob)
    urls.current.push(u)
    return u
  }

  const load = useCallback(async () => {
    const supabase = createClient()
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("item_photos")
        .select("id, path")
        .eq("item_id", itemId)
        .order("created_at")
      if (error) throw error
      const rows = (data ?? []) as { id: string; path: string }[]
      setPhotos(rows.map((r) => ({ ...r, src: null })))
      const loaded = await Promise.all(
        rows.map(async (r) => {
          const { data: blob } = await supabase.storage.from(BUCKET).download(r.path)
          return { ...r, src: blob ? toUrl(blob) : null }
        }),
      )
      setPhotos(loaded)
    } catch (err) {
      setError(friendlyError(err, "Couldn't load the photos."))
    } finally {
      setLoading(false)
    }
  }, [itemId])

  useEffect(() => {
    setPhotos([])
    setError(null)
    setOpen(null)
    void load()
    return () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current = []
    }
  }, [load])

  const add = async (file: File | undefined) => {
    if (input.current) input.current.value = ""
    if (!file) return
    if (photos.length >= MAX_ITEM_PHOTOS) return setError(`An item can have up to ${MAX_ITEM_PHOTOS} photos.`)
    setError(null)
    setBusy(true)
    const supabase = createClient()
    const path = `${homeId}/${itemId}/${crypto.randomUUID()}`
    let uploaded = ""
    try {
      const { blob, type, ext } = await shrink(file)
      uploaded = `${path}.${ext}`
      const { error: upError } = await supabase.storage.from(BUCKET).upload(uploaded, blob, { contentType: type })
      if (upError) throw upError
      const { data, error: rowError } = await supabase
        .from("item_photos")
        .insert({ home_id: homeId, item_id: itemId, path: uploaded })
        .select("id, path")
        .single()
      if (rowError) throw rowError
      setPhotos((prev) => [...prev, { id: data.id, path: data.path, src: toUrl(blob) }])
    } catch (err) {
      if (uploaded) await supabase.storage.from(BUCKET).remove([uploaded]).then(() => undefined, () => undefined)
      const msg = err instanceof Error && /up to \d+ photos/.test(err.message) ? `An item can have up to ${MAX_ITEM_PHOTOS} photos.` : null
      setError(msg ?? friendlyError(err, "Couldn't add the photo. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (photo: Photo) => {
    setBusy(true)
    setError(null)
    try {
      const supabase = createClient()
      const { error } = await supabase.from("item_photos").delete().eq("id", photo.id)
      if (error) throw error
      await supabase.storage.from(BUCKET).remove([photo.path]).then(() => undefined, () => undefined)
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
      setOpen(null)
    } catch (err) {
      setError(friendlyError(err, "Couldn't remove the photo."))
    } finally {
      setBusy(false)
      setConfirmRemove(false)
    }
  }

  const full = photos.length >= MAX_ITEM_PHOTOS

  return (
    <section className="rounded-xl border border-border/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Custom photos</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3 shrink-0" /> Only people in this home can see these.
          </p>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">{photos.length}/{MAX_ITEM_PHOTOS}</span>
      </div>

      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => void add(e.target.files?.[0])} />

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => { setOpen(p); setConfirmRemove(false) }}
            className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-muted"
            aria-label={`Open photo of ${itemName}`}
          >
            {p.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.src} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="block h-full w-full animate-pulse bg-muted" />
            )}
          </button>
        ))}
        {!full && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy || loading}
            className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:bg-muted disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            {busy ? "Adding…" : "Add photo"}
          </button>
        )}
      </div>
      {photos.length === 0 && !loading && (
        <p className="mt-1 text-xs text-muted-foreground">Add a photo of the exact brand or pack you buy.</p>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

      {open && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-black/95" role="dialog" aria-label={`Photo of ${itemName}`}>
          <div className="flex items-center justify-between gap-2 p-3 text-white">
            <p className="truncate text-sm font-medium">{itemName}</p>
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setOpen(null)} aria-label="Close">
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-3" onContextMenu={(e) => e.preventDefault()}>
            {open.src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={open.src} alt={`Photo of ${itemName}`} className="max-h-full max-w-full object-contain" draggable={false} />
            )}
          </div>
          <div className="flex justify-center gap-2 p-4">
            {confirmRemove ? (
              <>
                <Button variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setConfirmRemove(false)}>Keep</Button>
                <Button variant="destructive" onClick={() => void remove(open)} disabled={busy}>Remove photo</Button>
              </>
            ) : (
              <Button variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setConfirmRemove(true)}>
                <Trash2 className="mr-1.5 h-4 w-4" /> Remove
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
