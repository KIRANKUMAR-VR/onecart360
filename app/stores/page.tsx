"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Clock, MapPin, MessageCircle, Phone, Star, Store as StoreIcon } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useFeature } from "@/lib/features"
import { SuggestStore } from "@/components/suggest-store"
import { useItems } from "@/contexts/items-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

interface NearStore {
  id: string
  name: string
  address: string | null
  pincode: string | null
  phone: string | null
  open_hours: string | null
  delivery_km: number | string
  distance_km: number | string | null
  saved: boolean
  accepting_orders: boolean
}

const INVITE_TEXT =
  "Hi! Our family uses OneCart360 for our shopping list. Join as a store and get orders from homes near you: https://www.onecart360.com/auth/sign-up?next=%2Fstore"

export default function StoresNearPage() {
  const { currentHome, canPlaceOrders, userId } = useHome()
  const storeInvite = useFeature("store_invite")
  const { isOnline } = useItems()
  const homeId = currentHome?.id ?? null
  const [stores, setStores] = useState<NearStore[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const hasLocation = Boolean(currentHome && (currentHome.lat != null || currentHome.pincode))

  const load = useCallback(async () => {
    if (!homeId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error } = await createClient().rpc("stores_near", { p_home_id: homeId })
    if (error) setError(error.message)
    setStores((data ?? []) as NearStore[])
    setLoading(false)
  }, [homeId])

  useEffect(() => {
    void load()
  }, [load])

  const toggleSaved = async (s: NearStore) => {
    if (!homeId) return
    setError(null)
    try {
      setBusy(s.id)
      const supabase = createClient()
      const res = s.saved
        ? await supabase.from("home_stores").delete().eq("home_id", homeId).eq("store_id", s.id)
        : await supabase.from("home_stores").insert({ home_id: homeId, store_id: s.id })
      if (res.error) throw res.error
      setStores((prev) => prev.map((x) => (x.id === s.id ? { ...x, saved: !s.saved } : x)))
    } catch (err) {
      setError(err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Could not save")
    } finally {
      setBusy(null)
    }
  }

  const saved = stores.filter((s) => s.saved)
  const others = stores.filter((s) => !s.saved)

  const StoreCard = ({ s }: { s: NearStore }) => (
    <li className="rounded-xl border border-border/60 bg-card p-3 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <StoreIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{s.name}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {s.distance_km != null ? `${Number(s.distance_km)} km away` : `Pincode ${s.pincode ?? "—"}`}
              {s.address ? ` · ${s.address}` : ""}
            </span>
          </p>
          {s.open_hours && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" /> {s.open_hours}</p>
          )}
          <p className="mt-0.5 text-xs text-muted-foreground">
            Delivers up to {Number(s.delivery_km)} km
            {!s.accepting_orders && <span className="ml-1 font-medium text-amber-700">· Closed today</span>}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {canPlaceOrders && (
          <Button size="sm" variant={s.saved ? "outline" : "default"} className="h-9" onClick={() => toggleSaved(s)} disabled={busy === s.id || !isOnline}>
            <Star className={s.saved ? "mr-1.5 h-4 w-4 fill-current" : "mr-1.5 h-4 w-4"} />
            {s.saved ? "Remove from usual" : "Save as usual store"}
          </Button>
        )}
        {s.phone && (
          <Button asChild size="sm" variant="ghost" className="h-9">
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}><Phone className="mr-1.5 h-4 w-4" /> Call</a>
          </Button>
        )}
      </div>
    </li>
  )

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Stores near you</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        <p className="text-sm text-muted-foreground">
          Stores approved by OneCart360 that deliver to your home. Send your cart to up to 3 of them from the cart page and compare their prices.
        </p>
        {!canPlaceOrders && currentHome && (
          <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">Only the home owner and members who can place orders can save stores.</p>
        )}
        {!isOnline && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">You&apos;re offline — stores load when you&apos;re back online.</p>}
        {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

        {!hasLocation && currentHome ? (
          <Card className="gap-2 p-4">
            <p className="font-semibold">Add your home&apos;s location first</p>
            <p className="text-sm text-muted-foreground">We use your home&apos;s map location (or pincode) to find stores that deliver to you.</p>
            <Button asChild className="mt-1 w-fit"><Link href="/homes/settings">Open Home settings</Link></Button>
          </Card>
        ) : loading ? (
          <div className="flex flex-col gap-2">{[1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />)}</div>
        ) : stores.length === 0 ? (
          <Card className="items-center gap-3 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><StoreIcon className="h-7 w-7" /></span>
            <p className="font-semibold">No approved stores near you yet</p>
            {storeInvite ? (
              <>
                <p className="max-w-xs text-sm text-muted-foreground">Know a good kirana nearby? Invite them to join OneCart360 as a store.</p>
                <Button asChild variant="outline">
                  <a href={`https://wa.me/?text=${encodeURIComponent(INVITE_TEXT)}`} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="mr-2 h-4 w-4" /> Invite a store on WhatsApp
                  </a>
                </Button>
              </>
            ) : (
              <p className="max-w-xs text-sm text-muted-foreground">We&apos;re adding trusted stores area by area. Tell us about the shops you use and we&apos;ll bring them in.</p>
            )}
          </Card>
        ) : (
          <>
            {saved.length > 0 && (
              <section>
                <h2 className="mb-2 text-sm font-semibold">Your usual stores</h2>
                <ul className="flex flex-col gap-2">{saved.map((s) => <StoreCard key={s.id} s={s} />)}</ul>
              </section>
            )}
            {others.length > 0 && (
              <section>
                <h2 className="mb-2 text-sm font-semibold">{saved.length > 0 ? "More stores nearby" : "Stores nearby"}</h2>
                <ul className="flex flex-col gap-2">{others.map((s) => <StoreCard key={s.id} s={s} />)}</ul>
              </section>
            )}
            {storeInvite && (
            <p className="text-center text-xs text-muted-foreground">
              Missing your kirana?{" "}
              <a href={`https://wa.me/?text=${encodeURIComponent(INVITE_TEXT)}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline-offset-4 hover:underline">
                Invite them on WhatsApp
              </a>
            </p>
            )}
          </>
        )}
        {currentHome && !loading && (hasLocation || stores.length > 0) && (
          <SuggestStore homeId={currentHome.id} userId={userId} pincode={currentHome.pincode} />
        )}
      </div>
    </main>
  )
}
