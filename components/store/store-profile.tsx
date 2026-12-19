"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, CheckCircle2, Clock, MapPin, Store as StoreIcon, XCircle } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { friendlyError, isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"
import { useAppSettings } from "@/lib/app-settings"

interface StoreRow {
  id: string
  name: string
  owner_name: string | null
  phone: string | null
  address: string | null
  pincode: string | null
  lat: number | string | null
  lng: number | string | null
  delivery_km: number | string
  open_hours: string | null
  upi_id: string | null
  status: "pending" | "approved" | "rejected" | "suspended"
  review_note: string | null
}

interface Form {
  name: string
  ownerName: string
  phone: string
  address: string
  pincode: string
  lat: number | null
  lng: number | null
  deliveryKm: string
  openHours: string
  upiId: string
}

const EMPTY: Form = {
  name: "", ownerName: "", phone: "", address: "", pincode: "", lat: null, lng: null, deliveryKm: "3", openHours: "", upiId: "",
}

function messageOf(err: unknown, fallback: string) {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  const m = friendlyError(err, "")
  if (m.includes("stores_upi_fmt")) return "The UPI ID doesn't look right. It should look like shopname@okaxis."
  if (m.includes("stores_pincode_fmt")) return "Pincode should be 6 digits."
  if (m.includes("stores_owner_id_key")) return "This account already has a store."
  return m || fallback
}

const STATUS = {
  pending: { icon: Clock, title: "Waiting for approval", tone: "border-amber-200 bg-amber-50 text-amber-900",
    text: "OneCart360 checks every store before families can see it. You can still update your details below." },
  approved: { icon: CheckCircle2, title: "Approved — families near you can find your store", tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
    text: "Families within your delivery distance can find your store and send you their shopping list." },
  rejected: { icon: XCircle, title: "Not approved yet", tone: "border-red-200 bg-red-50 text-red-900",
    text: "Fix the details below and save — your store goes back for review." },
  suspended: { icon: XCircle, title: "Suspended", tone: "border-red-200 bg-red-50 text-red-900",
    text: "Families can't see your store right now. Contact support@onecart360.com." },
} as const

export function StoreProfile({ backHref = "/" }: { backHref?: string }) {
  const maxKm = useAppSettings().store_max_delivery_km
  const { userId, reloadHomes } = useHome()
  const [store, setStore] = useState<StoreRow | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fill = (s: StoreRow) =>
    setForm({
      name: s.name, ownerName: s.owner_name ?? "", phone: s.phone ?? "", address: s.address ?? "", pincode: s.pincode ?? "",
      lat: s.lat == null ? null : Number(s.lat), lng: s.lng == null ? null : Number(s.lng),
      deliveryKm: String(Number(s.delivery_km)), openHours: s.open_hours ?? "", upiId: s.upi_id ?? "",
    })

  const load = useCallback(async () => {
    if (!userId) return
    const { data, error } = await createClient()
      .from("stores")
      .select("id, name, owner_name, phone, address, pincode, lat, lng, delivery_km, open_hours, upi_id, status, review_note")
      .eq("owner_id", userId)
      .maybeSingle()
    if (error) setError(messageOf(error, "Could not load your store"))
    setStore((data as StoreRow | null) ?? null)
    if (data) fill(data as StoreRow)
    setLoading(false)
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  const useMyLocation = () => {
    setError(null)
    if (!("geolocation" in navigator)) return setError("This browser can't share your location.")
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) })
        setLocating(false)
      },
      (err) => {
        setLocating(false)
        setError(err.code === err.PERMISSION_DENIED
          ? "Location permission was refused. Allow location for this site and try again."
          : "Could not get your location. Please try again.")
      },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const save = async () => {
    setError(null)
    setNotice(null)
    if (!userId) return
    if (form.name.trim().length < 2) return setError("Enter your shop's name.")
    if (!form.ownerName.trim()) return setError("Enter the owner's name.")
    if (form.phone.replace(/\D/g, "").length < 10) return setError("Enter the shop's 10-digit phone number.")
    if (!form.address.trim()) return setError("Enter the shop's address.")
    if (!/^\d{6}$/.test(form.pincode.trim())) return setError("Pincode should be 6 digits.")
    if (form.lat == null || form.lng == null) return setError("Tap “Use my location” while you are at the shop, so nearby families can find you.")
    const km = Number(form.deliveryKm)
    if (!(km > 0 && km <= maxKm)) return setError(`Delivery distance should be between 1 and ${maxKm} km.`)
    const row = {
      name: form.name.trim(),
      owner_name: form.ownerName.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      pincode: form.pincode.trim(),
      lat: form.lat,
      lng: form.lng,
      delivery_km: km,
      open_hours: form.openHours.trim() || null,
      upi_id: form.upiId.trim() || null,
    }
    try {
      setSaving(true)
      const supabase = createClient()
      const res = store
        ? await supabase.from("stores").update(row).eq("id", store.id)
        : await supabase.from("stores").insert({ ...row, owner_id: userId })
      if (res.error) throw res.error
      await load()
      void reloadHomes()
      setNotice(store ? "Store details saved" : "Thanks! Your store has been sent to OneCart360 for approval.")
    } catch (err) {
      setError(messageOf(err, "Could not save. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  const status = store ? STATUS[store.status] : null

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back">
            <Link href={backHref}><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">{store ? "Store details" : "Join as a store"}</h1>
            <p className="truncate text-xs text-muted-foreground">{store ? store.name : "For kirana and local shops"}</p>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        {loading ? (
          <div className="h-64 animate-pulse rounded-xl bg-muted" />
        ) : (
          <>
            {!store && (
              <Card className="gap-2 p-4">
                <h2 className="flex items-center gap-2 font-semibold"><StoreIcon className="h-4 w-4 text-primary" /> Get orders from families near you</h2>
                <ul className="list-disc pl-5 text-sm text-muted-foreground">
                  <li>Families nearby send you their shopping list from OneCart360.</li>
                  <li>You tick what you have, add prices, and they approve.</li>
                  <li>OneCart360 checks every store before families can see it.</li>
                </ul>
              </Card>
            )}

            {status && store && (
              <div className={cn("flex gap-3 rounded-xl border p-3", status.tone)}>
                <status.icon className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="text-sm">
                  <p className="font-semibold">{status.title}</p>
                  <p className="mt-0.5">{status.text}</p>
                  {store.review_note && (store.status === "rejected" || store.status === "suspended") && (
                    <p className="mt-1"><span className="font-medium">Reason:</span> {store.review_note}</p>
                  )}
                </div>
              </div>
            )}

            {notice && <p className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{notice}</p>}

            <Card className="gap-0 p-4">
              <h2 className="font-semibold">Shop details</h2>
              <div className="mt-4 flex flex-col gap-3">
                <div>
                  <Label htmlFor="s-name" className="text-xs">Shop name</Label>
                  <Input id="s-name" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Sri Ganesh Kirana" className="mt-1" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="s-owner" className="text-xs">Owner&apos;s name</Label>
                    <Input id="s-owner" maxLength={60} value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="s-phone" className="text-xs">Shop phone</Label>
                    <Input id="s-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="98765 43210" className="mt-1" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="s-address" className="text-xs">Shop address</Label>
                  <Input id="s-address" maxLength={200} value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="Shop no., street, area, city" className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="s-pin" className="text-xs">Pincode</Label>
                  <Input id="s-pin" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => set({ pincode: e.target.value })} className="mt-1 w-32" />
                </div>
                <div className="rounded-lg border border-border/70 p-3">
                  <p className="flex items-center gap-1.5 text-sm font-medium"><MapPin className="h-4 w-4 text-primary" /> Shop location</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {form.lat != null && form.lng != null
                      ? `Saved: ${form.lat.toFixed(5)}, ${form.lng.toFixed(5)}`
                      : "Needed so families nearby can find you. Tap the button while you are at the shop."}
                  </p>
                  <Button type="button" variant="outline" size="sm" className="mt-2" onClick={useMyLocation} disabled={locating}>
                    {locating ? "Finding…" : form.lat != null ? "Update to my location" : "Use my location"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="s-km" className="text-xs">Delivers up to (km)</Label>
                    <Input id="s-km" inputMode="decimal" value={form.deliveryKm} onChange={(e) => set({ deliveryKm: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="s-hours" className="text-xs">Open hours (optional)</Label>
                    <Input id="s-hours" maxLength={60} value={form.openHours} onChange={(e) => set({ openHours: e.target.value })} placeholder="7 am – 10 pm" className="mt-1" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="s-upi" className="text-xs">UPI ID for payments (optional)</Label>
                  <Input id="s-upi" maxLength={120} value={form.upiId} onChange={(e) => set({ upiId: e.target.value })} placeholder="shopname@okaxis" className="mt-1" />
                  <p className="mt-1 text-xs text-muted-foreground">Families pay you directly — OneCart360 never holds the money.</p>
                </div>
                {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
                <Button onClick={save} disabled={saving}>
                  {saving ? "Saving…" : store ? "Save" : "Send for approval"}
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
    </main>
  )
}
