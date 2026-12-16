"use client"

import { useRef, useState } from "react"
import { ImagePlus } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { ItemThumb } from "@/components/item-thumb"
import { friendlyError } from "@/lib/offline"
import { refreshImageIndex } from "@/lib/product-images"

const BUCKET = "product-images"

/** Square-crops a photo and shrinks it to 256px WebP (PNG if the browser can't make WebP). */
async function shrink(file: File): Promise<{ blob: Blob; type: string; ext: string }> {
  const src = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("That file isn't a picture we can use."))
      el.src = src
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const out = Math.min(256, side)
    const canvas = document.createElement("canvas")
    canvas.width = out
    canvas.height = out
    canvas.getContext("2d")?.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
    const webp = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.88))
    if (webp && webp.type === "image/webp") return { blob: webp, type: "image/webp", ext: "webp" }
    const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
    if (!png) throw new Error("That picture couldn't be used. Try another.")
    return { blob: png, type: "image/png", ext: "png" }
  } finally {
    URL.revokeObjectURL(src)
  }
}

/** Admin › Products: show the product's picture with Change and Remove. */
export function AdminProductImage({
  productId,
  name,
  category,
  imageUrl,
  onChange,
}: {
  productId: string
  /** Product name, used for the button labels. */
  name: string
  category: string
  imageUrl: string | null
  onChange: (url: string | null) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (url: string | null) => {
    const { error } = await createClient().from("products").update({ image_url: url }).eq("id", productId)
    if (error) throw error
    onChange(url)
    refreshImageIndex()
  }

  const upload = async (file: File | undefined) => {
    if (input.current) input.current.value = ""
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const { blob, type, ext } = await shrink(file)
      const path = `${productId}/${crypto.randomUUID()}.${ext}`
      const supabase = createClient()
      const { error: upError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: type })
      if (upError) throw upError
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
      await save(url)
      // Tidy up an earlier uploaded picture of this product (the free 3D ones are app files and stay).
      const marker = `/storage/v1/object/public/${BUCKET}/`
      if (imageUrl?.includes(marker)) {
        await supabase.storage.from(BUCKET).remove([imageUrl.split(marker)[1]]).catch(() => undefined)
      }
    } catch (err) {
      setError(friendlyError(err, "Couldn't save the picture."))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setError(null)
    setBusy(true)
    try {
      await save(null)
    } catch (err) {
      setError(friendlyError(err, "Couldn't remove the picture."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      {/* With no picture of its own the product shows its category's picture. */}
      <ItemThumb imageUrl={imageUrl} category={category} className="h-12 w-12" />
      <div className="flex flex-col gap-1">
        <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
        <div className="flex items-center gap-1">
          <button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={`${imageUrl ? "Change" : "Add"} picture for ${name}`} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50">
            <ImagePlus className="h-3.5 w-3.5" /> {busy ? "Saving…" : imageUrl ? "Change picture" : "Add picture"}
          </button>
          {imageUrl && !busy && (
            <button type="button" onClick={() => void remove()} className="ml-2 text-xs text-muted-foreground hover:underline">
              Remove
            </button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">{imageUrl ? "Own picture" : "Using the category picture"}</p>
        {error && <p className="text-[11px] text-destructive">{error}</p>}
      </div>
    </div>
  )
}
